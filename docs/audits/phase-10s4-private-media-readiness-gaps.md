# Phase 10S.4 — Close private-media readiness gaps

**Evidence chain:** [10S.1](./phase-10s1-private-bucket-readiness.md) · [10S.2](./phase-10s2-staging-private-media-validation.md) · [10S.3](./phase-10s3-staging-m1-entitlement-test.md)  
**Staging:** `jzlegcbotqfzevtczwhx` · **Production:** unchanged (buckets still **`public: true`**)  
**Executed:** 2026-12-17  
**Method:** Read-only staging Storage/REST repro, localhost `@3010` app probes (staging env), migration/policy static trace. **No** DB/Storage/policy mutations, migrations applied, deploy, or commit.

**Legend:** **PASS** | **FAIL** | **DEFECT** | **INTENTIONAL (legacy)** | **NOT_VERIFIED**

---

## 1. ST-1 reproduction (staging, anon)

Buckets (service-role list): **`songs.public = false`**, **`videos.public = false`**.

| Probe | songs | videos |
|-------|-------|--------|
| `HEAD/GET …/object/public/{bucket}/{path}` | **400** JSON | **400** JSON |
| `GET …/object/{bucket}/{path}` (anon key) | **200** `audio/wav` (byte stream) | **400** (`Object not found` / hidden) |

**ST-1 verdict (songs):** **FAIL** relative to post-flip acceptance **B2** intent (anon must not fetch catalog bytes without app gates).  
**ST-2 / B1 (videos):** **PASS** on direct Storage HTTP for anon object route; public URL path denied.

---

## 2. Policy and grant analysis

### 2.1 Role grants (unchanged baseline)

Migrations (e.g. `202606100002_fix_videos_storage_cors_upload_policy.sql`) grant:

```sql
grant select on storage.objects to anon, authenticated;
```

RLS policies decide **which rows** those roles may read; grants alone do not explain anon song bytes.

### 2.2 Permissive + restrictive stack (current design)

| Policy | Type | Effect on `songs` |
|--------|------|-------------------|
| `app_public_bucket_read_v2` | PERMISSIVE | **`bucket_id IN ('songs', 'covers', 'albums', 'producer-beats', 'ringtone-previews')`** → anon **SELECT** allowed on **all objects** in `songs` |
| `app_bucket_select_boundary_v2` | RESTRICTIVE | Whitelists **`songs`** for anon/authenticated SELECT (among other buckets) — does **not** deny anon |
| Owner / admin policies | PERMISSIVE | Insert/update/delete own prefix; platform admin |

**Videos (after `202612141200_video_catalog_rls_and_storage_guard.sql`):**

| Policy | Effect |
|--------|--------|
| `videos_bucket_select_guard` | RESTRICTIVE — denies anon (and non-owner authenticated) **SELECT** on `videos` |
| `app_public_bucket_read_v2` | **`videos` removed** from anon whitelist |
| `app_bucket_select_boundary_v2` | **`videos`** only for authenticated owner-folder or admin |
| `app_authenticated_videos_bucket_read_v2` | Owner/admin reads on `videos` |

Staging behavior matches applied migration set: **videos hardened**, **songs still on pre-8G public-read model** at the Storage layer.

### 2.3 Intentional vs defect

| Lens | Conclusion |
|------|------------|
| **Historical intent** | **INTENTIONAL (legacy)** — `app_public_bucket_read_v2` was written when catalog buckets were **`public: true`**; anon direct reads were consistent with “public bucket + CDN” semantics ([`202607140004_harden_owned_public_rls.sql`](../../supabase/migrations/202607140004_harden_owned_public_rls.sql)). |
| **Private-bucket + moderation product intent** | **DEFECT** — With `public: false`, app delivery is **`GET /api/audio`** (`evaluateSongAudioPlaybackAccess`). Anon **`/object/songs/{path}`** bypasses moderation and entitlement. Bucket flag alone does **not** close this hole. |
| **Parity with videos** | **GAP** — Phase **8G** video guard explicitly documents that **guard + narrowed `app_public_bucket_read_v2`** were required because “Storage HTTP /object/videos/* honors permissive read” ([`202612141200_video_catalog_rls_and_storage_guard.sql`](../../supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql) lines 76–100). **No equivalent `songs_bucket_select_guard` migration exists.** |

**10S.4 classification:** Treat anon **`/object/songs/*`** **200** as an **access-control defect** for Production **`songs.public = false`** sign-off, not as acceptable “private bucket” behavior.

---

## 3. Narrow remediation proposal (authorization required — not executed)

**Goal:** Align **songs** Storage HTTP with **videos** pattern **without** broad policy replacement or weakening video rules.

### 3.1 Proposed migration shape (single additive file)

Mirror **`202612141200`** only where bucket = **`songs`**:

1. **`songs_bucket_select_guard`** (RESTRICTIVE, `FOR SELECT`, `TO anon, authenticated`):

   ```sql
   using (
     bucket_id is distinct from 'songs'
     or (
       auth.role() = 'authenticated'
       and (
         (storage.foldername(name))[1] = auth.uid()::text
         or storage_policy_is_platform_admin()
       )
     )
   );
   ```

2. **`app_authenticated_songs_bucket_read_v2`** (PERMISSIVE) — same predicate as (1) for authenticated owner/admin paths (explicit owner read after removing songs from public read list).

3. **Replace** `app_public_bucket_read_v2` — copy current definition from **`202612141200`** (already excludes `videos`); **remove `'songs'`** from the `IN (...)` list only.

4. **Replace** `app_bucket_select_boundary_v2` — copy **`202612141200`** version; remove **`songs`** from the anon whitelist branch (lines 138–140 in that file); add **`songs`** authenticated owner/admin branch analogous to **`videos`** (lines 142–148).

**Do not** change: `producer-beats`, ringtone, podcast, licenses, downloads, video policies, or `public.songs` metadata policies.

### 3.2 Expected post-remediation ST-1 / B2

| Probe | Expected |
|-------|----------|
| Anon `/object/public/songs/…` | **400/404** (unchanged; private bucket) |
| Anon `/object/songs/…` | **400/403** or not found (no byte stream) |
| Anon `GET /api/audio` clear song | **200** (service-role download **bypasses** RLS) |
| Creator read own prefix | **200** authenticated |
| `npm run verify:private-media-delivery` | **PASS** (no reliance on anon Storage) |

### 3.3 Authorization boundaries

| Step | Environment | Who |
|------|-------------|-----|
| Author PR with migration + staging verifier note | Repo | Engineering |
| Apply migration | **Staging** `jzlegcbotqfzevtczwhx` | Owner |
| Re-run ST-1, ST-3, ST-7 on staging | Staging | Agent/CI |
| Apply migration + bucket flip | **Production** | Owner — **only** after staging ST matrix + video flip strategy per 10Q |
| **`songs.public = false`** | Production | Owner — **after** remediation **and** M2/sales confidence (below) |

**Explicitly out of scope for this proposal:** weakening `videos_bucket_select_guard`, opening anon catalog Storage reads, or changing ringtone buckets.

---

## 4. Video acceptance evidence (B1 / B5 / B8) — staging

Matrix source: [10Q §4](./phase-10q-production-bucket-privacy-final-preflight.md). Production video rows still sparse; **staging** supplies acceptance bytes.

| ID | Case | Staging result (10S.2–10S.4) | Production |
|----|------|------------------------------|------------|
| **B1** | Anon `/object/public/videos/…` | **PASS** — **400** JSON (private bucket) | **NOT_VERIFIED** (bucket still public) |
| **B5** | Anon `POST /api/videos/{clearId}/playback` | **PASS** — **200** `ok: true`, signed object HEAD **200** `video/mp4` (URL **not** logged); video `d04872f4-…` *MDB Staging Video Test* | **NOT_VERIFIED** (no clear catalog video) |
| **B6** | Anon playback non-catalog id | **PASS** — **404** `NOT_FOUND` (10S.4 localhost) | — |
| **B3** | Anon PostgREST `videos` clear metadata | **PASS** — row visible, `moderation_state=clear` | — |
| **B8** | Owner upload + play | **NOT_VERIFIED** — requires owner-authenticated upload/play in browser; existing staging row proves **playback** path only | **NOT_VERIFIED** |

**Videos readiness (Storage + app):** Staging demonstrates **B1 + B5 + B6 + B3** on private bucket flag + 8G policies. **B8** remains owner UI proof.

---

## 5. M1 staging entitlement (ST-4 / ST-5) — recorded PASS

From [10S.3](./phase-10s3-staging-m1-entitlement-test.md) (disposable `mdb-m1-entitlement-*@probe.local`, fixture removed):

| Test | Expected | **Actual** |
|------|----------|------------|
| **ST-4** | **403** `PURCHASE_REQUIRED` | **403**, `code: PURCHASE_REQUIRED` |
| **ST-5** | **200** audio | **200** `audio/wav`, **1,764,044** bytes, RIFF OK |

**Cleanup:** `purchase_history` **0** for fixture id `ef664b3b-…`; auth user **404**. Scoped deletes only.

**Note:** Minimal listener `profiles` row required for API founding gate — documented in 10S.3; not a Stripe purchase.

---

## 6. M2 vs bucket privacy (separate track)

| Topic | Bucket privacy | M2 / `purchase_history` |
|-------|----------------|-------------------------|
| Symptom | Anon Storage URL vs `/api/audio` | **503** `SALES_STORAGE_UNAVAILABLE` on Production download deny probe |
| Layer | `storage.objects` RLS + `public` flag | `authorizeSalesCatalogDownload` Supabase **SELECT** error classification |
| Staging | Songs anon object **200** (§2) | **ST-4/ST-5 PASS** with healthy table (10S.3) |
| Production fix | §3 migration + **B2** proof | Align `isMissingSalesTable`-style classifier in download path ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md), [10S.2 §6](./phase-10s2-staging-private-media-validation.md)) — **separate PR** |

**Do not** conflate M2 **503** with private bucket readiness; entitlement runs **before** `resolveSongAudioStorageDownload`.

---

## 7. Updated readiness verdicts (songs vs videos)

| Bucket | App / code (locked refs) | Staging Storage HTTP | Staging app matrix | Production flip |
|--------|--------------------------|----------------------|--------------------|-----------------|
| **`videos`** | **READY** | **READY** — anon public URL denied; anon object denied; signed playback **PASS** (B5) | **ST-6 PASS**, B1/B5/B6/B3 **PASS**; B8 **NOT_VERIFIED** | **CONDITIONALLY READY** — flip `videos.public = false` after owner **B8** (optional) + Production clear catalog row for B5 |
| **`songs`** | **CONDITIONALLY READY** (`/api/audio`, sales path) | **NOT READY** — ST-1 **FAIL** (anon `/object/songs` **200**) | **ST-3/7 PASS**, **ST-4/5 PASS** (10S.3); ST-1 **FAIL** | **NOT READY** — requires §3 **songs storage guard** on staging proof, **B2** pass, legacy/producer URL hygiene, **M2** classifier fix independent of bucket |

---

## 8. Phase 10S.4 stop line

| Deliverable | Status |
|-------------|--------|
| ST-1 root cause | **Documented** — `app_public_bucket_read_v2` + boundary whitelist for **`songs`** |
| Defect vs legacy | **Classified** — defect for private-bucket sign-off |
| Remediation plan | **§3** — narrow, video-parity migration; **not applied** |
| Video B1/B5/B8 | **B1/B5/B6/B3 PASS** staging; **B8 NOT_VERIFIED** |
| M1 ST-4/ST-5 | **PASS** (10S.3) |
| M2 separation | **§6** |
| Production / policy mutations | **None** |

**Next authorized work:** Apply prepared migration [10S.5](./phase-10s5-songs-bucket-policy-remediation-preflight.md) on **staging** → `npm run verify:staging-songs-rls-storage`; parallel **M2** PR; optional owner **B8** on staging; then 10Q Production **videos** bucket flip.

---

*End of Phase 10S.4.*