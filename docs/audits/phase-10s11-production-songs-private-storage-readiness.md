# Phase 10S.11 — Production songs private-storage readiness & migration preparation

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Staging ref:** `jzlegcbotqfzevtczwhx`  
**Production URL:** https://www.digitalmusicdatabase.com  
**Migration artifact:** `supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql` (SHA256 per [10S.6](./phase-10s6-staging-songs-storage-guard-apply.md): `240fd81553184ad1c1f118c4b9edff1e2f11b37dd07490865c06dda28864cd70`)

**Executed:** 2026-12-17 · **Read-only** Production/Staging SQL · **No** apply, repair, bucket flip, cache purge, fixtures, commits, or deploy.

**Prior:** [10S.5](./phase-10s5-songs-bucket-policy-remediation-preflight.md), [10S.6](./phase-10s6-staging-songs-storage-guard-apply.md), [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md), [10P](./phase-10p-production-video-policy-migration-result.md) (video guard on Production).

---

## 1. Production read-only inspection

### 1.1 Bucket flags

| `storage.buckets.id` | `public` |
|----------------------|----------|
| **songs** | **`true`** |
| **videos** | **`true`** |
| **producer-beats** | **`true`** |

### 1.2 Modern v2 policies (songs guard bundle)

| Policy | Production |
|--------|------------|
| **`songs_bucket_select_guard`** | **Absent** |
| **`app_authenticated_songs_bucket_read_v2`** | **Absent** |
| **`videos_bucket_select_guard`** | **Present** (RESTRICTIVE) |
| **`app_authenticated_videos_bucket_read_v2`** | **Present** |
| **`app_public_bucket_read_v2`** | **Present** — qual includes **`songs`**, `covers`, `albums`, `producer-beats`, `ringtone-previews` |
| **`app_bucket_select_boundary_v2`** | **Present** — qual length **976** (matches pre–songs-guard / post–`202612141200` shape) |

**Staging post–`202612171030` (comparison):** `songs_bucket_select_guard` **present**; `app_public_bucket_read_v2` qual length **108** (**no `songs`**); boundary qual length **1133** (+ songs authenticated branch).

### 1.3 Legacy Production-only storage SELECT policies (not modified by `202612171030`)

Production still carries **additional permissive** policies absent on staging after guard apply:

| policyname | permissive | roles |
|------------|------------|-------|
| Allow public read songs | PERMISSIVE | `{public}` |
| Public read songs | PERMISSIVE | `{public}` |
| Users can read songs from their own folder | PERMISSIVE | `{authenticated}` |

Staging song-related SELECT policies after migration are **`songs_bucket_select_guard`** + **`app_authenticated_songs_bucket_read_v2`** (+ platform admin manage policies) — **no** `Allow public read songs`.

**Interpretation:** `202612171030` adds a **RESTRICTIVE** guard (same pattern as videos on Production, where legacy `Allow public read vides` / `Public read songs` coexist with **`videos_bucket_select_guard`**). Staging proved anon deny with guard **despite** narrowed `app_public_bucket_read_v2`; Production should behave similarly once guard is applied. **Optional follow-up** (separate authorization): drop redundant legacy `Allow public read songs` / `Public read songs` after HTTP proof — **not** required for migration file to run.

### 1.4 Migration history (`supabase_migrations.schema_migrations`)

| version | Production | Staging |
|---------|------------|---------|
| **`202612141200`** | **Not listed** | **Listed** (name null) |
| **`202612171030`** | **Not listed** | **Listed** (`songs_bucket_storage_select_guard`) |

**Evidence:** `videos_bucket_select_guard` is live on Production ([10P](./phase-10p-production-video-policy-migration-result.md) applied via `db query -f` without history row). **`202612171030` has not been applied on Production.**

Recent Production `schema_migrations` head (sample): `20261210022218` … ringtone/podcast chain — **no** December private-media song migration row.

### 1.5 Preflight dependency on Production

| Migration preflight | Production |
|---------------------|------------|
| `storage.objects` exists | **Yes** |
| `storage_policy_is_platform_admin()` | **Yes** |
| `videos_bucket_select_guard` exists | **Yes** |

### 1.6 Catalog & storage inventory (no paths / URLs logged)

| Metric | Value |
|--------|------:|
| `public.songs` rows | **1** |
| Clear `moderation_state` | **1** |
| Rows with non-empty `storage_path` | **1** |
| Rows with legacy `audio_url` matching `%object/public/%` | **1** (id prefix **`497b9cfd`…**, matches owner verifier `KNOWN_CATALOG_SONG_ID`) |
| `storage.objects` where `bucket_id = 'songs'` | **2** |

**B9/B2 probe fixture:** One clear catalog song exists for **`GET /api/audio`** and post-flip Storage probes (operator supplies full id via env; do not log `storage_path`).

---

## 2. Migration review (`202612171030`)

### 2.1 Scope (unchanged from [10S.5](./phase-10s5-songs-bucket-policy-remediation-preflight.md))

| Action | Target |
|--------|--------|
| **CREATE** | `songs_bucket_select_guard` (RESTRICTIVE) |
| **CREATE** | `app_authenticated_songs_bucket_read_v2` |
| **REPLACE** | `app_public_bucket_read_v2` — remove **`songs`** from `IN` list |
| **REPLACE** | `app_bucket_select_boundary_v2` — remove anon **`songs`** whitelist; add authenticated owner/admin **`songs`** branch (mirror `videos`) |

**Does not:** alter `public.songs`, video policies, grants, bucket `public`, or legacy policy names above.

### 2.2 Compatibility with current Production

| Question | Assessment |
|----------|------------|
| Safe to apply without clobbering unrelated policy work? | **Yes**, if Production **`app_public_bucket_read_v2`** / **`app_bucket_select_boundary_v2`** still match **`202612141200`** post-video state (qual lengths **123** / **976** align with that bundle; staging pre-songs matched this shape). |
| Assumptions still true? | **Yes** — `videos_bucket_select_guard` present; `app_public_bucket_read_v2` still whitelists **`songs`**; anon direct `/object/songs/` remains overly permissive until migration. |
| Owner/admin differences? | **Same helpers** as video guard: `(storage.foldername(name))[1] = auth.uid()::text` OR `storage_policy_is_platform_admin()`. Authenticated **non-owner** listeners do **not** get direct Storage SELECT on others’ objects — **intended**; bytes via **`/api/audio`** / sales (**service_role** bypass). |
| Overwrite risk | Migration **DROP IF EXISTS** + **CREATE** only the **four** named policies. **Does not** drop legacy `Allow public read songs`. |

### 2.3 Staging proof

| Item | Staging ([10S.6](./phase-10s6-staging-songs-storage-guard-apply.md)) |
|------|--------|
| Apply exit | **0** |
| `verify:staging-songs-rls-storage` | **0 FAILS** |
| `verify:private-media-delivery` | **PASS** |
| Videos regression | Unchanged |

### 2.4 Rollback implications

| Layer | Rollback |
|-------|----------|
| **Policies** | Re-apply **`202612141200`** definitions for `app_public_bucket_read_v2` and `app_bucket_select_boundary_v2`; **DROP** `songs_bucket_select_guard` and `app_authenticated_songs_bucket_read_v2`. Prefer restoring from **[10P pre-apply backup](./phase-10p-pre-apply-policy-backup-production.txt)** only for policies **not** intentionally changed since 10P — or re-run video migration tail + inverse songs SQL documented in [10S.5](./phase-10s5-songs-bucket-policy-remediation-preflight.md). |
| **Bucket `public`** | Independent: `UPDATE storage.buckets SET public = true WHERE id = 'songs'` if flip fails. |
| **Migration history** | If `db query -f` used, row may be missing until **`migration repair 202612171030`** ([10S.6](./phase-10s6-staging-songs-storage-guard-apply.md) §7). Rollback does not auto-remove history row. |
| **CDN** | Cached anon **GET** 200s may persist ~**3600s** after deny at origin ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)); rollback of SQL does not purge edge. |

**Recommended owner sequence:** policy backup → apply `202612171030` → HTTP matrix (cache-bust) → optional `songs.public = false` → full matrix → optional CDN purge ([8J](../research/phase-8j-cdn-purge-and-security-closure.md)).

---

## 3. Songs acceptance matrix (Production)

Run on **https://www.digitalmusicdatabase.com** and Production Supabase host after authorized migration (and separately after bucket flip). **Do not** log `storage_path`, signed URLs, or JWTs.

### 3.1 Storage privacy (RLS / bucket)

| ID | Actor | Request | Preconditions | Expected (post–`202612171030` + cache-bust on object GET) |
|----|-------|---------|---------------|-------------------------------------------------------------|
| **S1** | anon | `HEAD/GET` `/storage/v1/object/public/songs/…` | Known object (operator env) | **400+** when bucket `public=false`; may **200** while bucket `public=true` |
| **S2** | anon | `GET` `/storage/v1/object/songs/…?mdb10s11={ts}` | apikey anon; cache-bust | **400/403** or non-audio JSON — **deny** |
| **S3** | service_role | `GET` `/storage/v1/object/songs/…` | Infra key only in secure env | **200** binary ( `/api/audio` download path ) |
| **S4** | authenticated owner | `GET` `/object/songs/{own-prefix}/…` | Owner session JWT | **200** when folder matches `auth.uid()` |
| **S5** | authenticated non-owner | Direct object GET on foreign path | Listener session | **Deny** (guard + boundary) |

**Automation:** Pattern from [`scripts/verify-staging-songs-rls-storage.mjs`](../../scripts/verify-staging-songs-rls-storage.mjs) — **fork** with Production ref guard + env; require cache-bust + `cache: no-store`.

### 3.2 Application delivery

| ID | Actor | Request | Expected |
|----|-------|---------|----------|
| **S6** | anon / listener | `GET /api/audio?songId={clearId}&path=…` | **200** `audio/*`, RIFF/WAV or streamable body |
| **S7** | anon | `GET /api/audio` for non-clear / bad id | **404** |
| **S8** | producer beat | `GET /api/audio` with beat-backed song (`beat_id` set) | **200** via same path ([`lib/producer-beat-audio-metadata.ts`](../../lib/producer-beat-audio-metadata.ts)) |
| **S9** | entitled buyer | `GET /api/sales/download?itemType=song&itemId=…` | **200** stream (completed `purchase_history`) |
| **S10** | signed-in non-buyer | `GET /api/sales/download?itemType=song&itemId={NON_ENTITLED}` | **403** with entitlement code (**not** open stream) |
| **S11** | client / API | Catalog JSON uses `/api/audio` not raw public Storage URL on locked ref | [`buildCatalogAudioDeliveryUrl`](../../lib/catalog-audio-delivery-url.ts) ignores legacy `object/public/songs` when `isPrivateSongsBucketPlaybackRequired()` |
| **S12** | — | `GET /api/launch/status`, identity endpoint | **60/60**; ref **`aehuszoadgqtbkxsliyy`** |

**Map to [10Q](./phase-10q-production-bucket-privacy-final-preflight.md):** S1≈B2, S2≈anon object, S6≈B9, S7≈B10, S9≈B11 / M1.

### 3.3 Entitlement & refund (keep M2 separate)

| ID | Scope | Tool / probe | Notes |
|----|-------|--------------|-------|
| **M1** | Completed purchase download | [`verify:production-owner-readonly`](../../package.json) | Needs owner token + completed song/beat purchase |
| **M2** | Non-entitled denial | Same verifier, `NON_ENTITLED_ITEM_ID` | **503 `SALES_STORAGE_UNAVAILABLE`** = **NOT_VERIFIED** (DB/classifier), **not** Storage guard ([10R.44](./phase-10r44-production-owner-acceptance-and-m2-investigation.md)) |
| **R1** | Refund → license | Owner inventory + `GET /api/licenses` | Verifier **NOT_VERIFIED** unless refunded rows present |

**Do not** treat M2 **503** as failure of songs bucket privacy.

### 3.4 Static / CI gates (no Production HTTP)

| Command | Covers |
|---------|--------|
| `node lib/songs-bucket-storage-guard-migration.test.mjs` | Migration SQL shape |
| `npm run verify:private-media-delivery` | Production ref private playback, canonical URLs |
| `node lib/producer-beat-private-delivery.test.mjs` | Beat metadata → `/api/audio` |
| `node lib/private-media-delivery.test.mjs` | Song + sales integration |

### 3.5 Test prerequisites

| Prerequisite | Status |
|--------------|--------|
| Migration **`202612171030`** on Production | **Missing** |
| Clear catalog song id (`497b9cfd…`) | **Available** |
| Owner access token (M1/M2/S4) | Operator env |
| Production anon + service keys for Storage probes | Operator env (never commit) |
| Completed purchase for M1 | Owner inventory dependent |
| Post-flip CDN plan | Documented; **not** executed |

---

## 4. CDN investigation (staging evidence → Production risk)

Source: [10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md).

| Finding | Implication for Production songs flip |
|---------|--------------------------------------|
| Anon **GET** `/object/songs/…` without query returned **200** + **`cf-cache-status: HIT`** while bucket private on staging | After Production guard + `songs.public=false`, **stale edge copies** may still serve bytes up to **`max-age=3600`** |
| Cache-bust query → origin **400** deny | Probes **must** use `?mdb10s*=timestamp` + `cache: no-store` |
| Plain **HEAD** often reached origin (deny) while **GET** hit cache | Acceptance must not claim “deny” from uncache-busted GET alone |
| Object metadata `cacheControl: max-age=3600` | Aligns with response headers |
| `GET /api/audio` | **App** `Cache-Control: public, max-age=3600` — separate from Storage object CDN |

**Safe invalidation (authorization-gated only):** wait TTL ≤3600s, owner **purgeCache** per [8J](../research/phase-8j-cdn-purge-and-security-closure.md), or accept documented residual risk until TTL expiry. **No purge in 10S.11.**

---

## 5. Production vs staging policy delta (summary)

```text
Production TODAY                          After 202612171030 (staging-proven)
──────────────────────────────────────    ───────────────────────────────────
songs.public = true                       songs.public still true until owner flip
songs_bucket_select_guard: ABSENT         songs_bucket_select_guard: RESTRICTIVE
app_public_bucket_read_v2 includes songs  app_public_bucket_read_v2: NO songs
boundary 976 (songs anon-whitelisted)     boundary 1133 (songs auth-owner branch)
Legacy Allow public read songs: PRESENT   (unchanged by migration file)
schema_migrations 202612171030: ABSENT    repair recommended post-apply
```

---

## 6. Blockers

| # | Blocker | Severity |
|---|---------|----------|
| 1 | **`202612171030` not applied** on Production | **Blocking** for origin anon deny |
| 2 | **`songs.public = true`** | **Blocking** for public URL path hard deny (S1) |
| 3 | **CDN stale GET** risk post-flip | **High** — procedural (purge/TTL), not code |
| 4 | **Legacy permissive** `Allow public read songs` on Production | **Low** — guard should override; cleanup optional |
| 5 | **1/1** songs still store legacy public `audio_url` | **Mitigated** in app on locked ref; verify S11 |
| 6 | **M2** `SALES_STORAGE_UNAVAILABLE` on Production | **Separate track** — do not block migration apply |
| 7 | **`schema_migrations`** gap for `202612141200` / `202612171030` | **Ops** — repair after apply for CLI parity |

---

## 7. Readiness verdict

| Question | Answer |
|----------|--------|
| Migration **ready to authorize** for Production? | **Yes** — preflight matches; staging applied; file scope narrow; rollback defined |
| **Ready** for `songs.public = false` **today**? | **No** |
| **Ready** for acceptance **testing** after migration only? | **Yes** — catalog fixture + scripts; M1/M2 need owner session |
| Overall | **NOT READY for bucket flip** · **READY for gated policy apply + HTTP matrix** |

### Ordered next steps (owner authorization)

1. Capture Production policy backup (four policies + bucket row).  
2. Apply **`202612171030`** via approved workflow (`db query -f` + optional **`migration repair 202612171030`**).  
3. Run **S2, S3, S6, S7, S10** (+ static verifiers); add Production fork of staging songs RLS script.  
4. Owner **`songs.public = false`** only after S2/S6 pass with cache-bust; run **S1** + CDN probes.  
5. Plan CDN purge or TTL wait before claiming plain anon GET deny.  
6. Continue **M2** fix independently; re-run owner readonly verifier.

---

*End of Phase 10S.11.*