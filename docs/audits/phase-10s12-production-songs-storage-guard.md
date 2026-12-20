# Phase 10S.12 — Production songs storage guard apply

**Production ref:** `aehuszoadgqtbkxsliyy`  
**Migration:** `supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql`  
**Expected SHA256:** `240fd81553184ad1c1f118c4b9edff1e2f11b37dd07490865c06dda28864cd70`  
**Prior audit:** [10S.11](./phase-10s11-production-songs-private-storage-readiness.md)  
**Staging reference apply:** [10S.6](./phase-10s6-staging-songs-storage-guard-apply.md)

**Executed:** 2026-12-17  
**Not done:** `songs.public = false`, CDN purge, video bucket changes, row/object mutations, deploy, commit, push.

---

## 1. Fresh preflight

| Check | Result |
|-------|--------|
| Repository / branch | `fix/phase-10r-private-media-delivery` @ **`0f788aa`** |
| Working tree | Unrelated WIP preserved (modified + untracked files unchanged) |
| Migration SHA256 (recomputed) | **`240fd81553184ad1c1f118c4b9edff1e2f11b37dd07490865c06dda28864cd70`** — **match** |
| Production identity (HTTP) | `serverProjectRef=aehuszoadgqtbkxsliyy`, `mode=production` |
| CLI SQL target | `project aehuszoadgqtbkxsliyy` |
| `songs_bucket_select_guard` (pre) | **Absent** |
| `videos_bucket_select_guard` (pre) | **Present** |
| `app_public_bucket_read_v2` (pre) | Included **`songs`** in bucket array |
| `app_bucket_select_boundary_v2` (pre) | qual length **976** |
| `schema_migrations` **`202612171030`** (pre) | **Absent** |
| Preflight vs 10S.11 | **No drift** — proceed |

---

## 2. Production migration execution

### 2.1 Procedure (reported before apply)

| Item | Value |
|------|--------|
| **Target** | Supabase project **`aehuszoadgqtbkxsliyy`** only |
| **Method** | `npx supabase db query --remote=aehuszoadgqtbkxsliyy --yes -f supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql` |
| **Not used** | `db push`, re-apply on already-guarded DB |

### 2.2 SQL changes (four policies)

| Policy | Change |
|--------|--------|
| `songs_bucket_select_guard` | **CREATE** RESTRICTIVE |
| `app_authenticated_songs_bucket_read_v2` | **CREATE** PERMISSIVE |
| `app_public_bucket_read_v2` | **REPLACE** — remove **`songs`** from list |
| `app_bucket_select_boundary_v2` | **REPLACE** — songs owner/admin branch (parity staging) |

### 2.3 Apply result

| Field | Value |
|-------|--------|
| Command | As §2.1 |
| Exit code | **0** |
| `db push` | **Not used** |

### 2.4 Rollback (if needed)

1. **DROP** `songs_bucket_select_guard`, `app_authenticated_songs_bucket_read_v2`.  
2. **Restore** `app_public_bucket_read_v2` and `app_bucket_select_boundary_v2` from **`202612141200`** video-bundle tail ([10S.11](./phase-10s11-production-songs-private-storage-readiness.md) §2.4).  
3. **`storage.buckets.songs.public`** unchanged in this phase; flip back separately if already set `false`.  
4. CDN may retain stale **GET** hits ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)).

---

## 3. Migration history

| Check | Post-apply |
|-------|------------|
| `schema_migrations` row **`202612171030`** | **Still absent** (`db query -f` does not insert history — same as [10S.6](./phase-10s6-staging-songs-storage-guard-apply.md)) |

**Separate history-only repair (not run in 10S.12):**

```bash
npx supabase migration repair 202612171030 --status applied --remote=aehuszoadgqtbkxsliyy --yes
```

**Expected effect:** Inserts/applies history record `songs_bucket_storage_select_guard` for CLI `migration list` parity; **does not** re-execute policy SQL when guard already present.

---

## 4. Post-apply SQL evidence

| Policy / artifact | State |
|-------------------|--------|
| `songs_bucket_select_guard` | **Present** |
| `app_authenticated_songs_bucket_read_v2` | **Present** |
| `videos_bucket_select_guard` | **Present** (unchanged) |
| `app_public_bucket_read_v2` qual | `(bucket_id = ANY (ARRAY['covers','albums','producer-beats','ringtone-previews']))` — **no `songs`** |
| `app_bucket_select_boundary_v2` qual length | **1133** (matches staging post-guard) |
| `storage.buckets.songs.public` | **`true`** (unchanged) |
| `storage.buckets.videos.public` | **`true`** (unchanged) |

---

## 5. Verification (HTTP + app)

Probes used cache-bust query params (`mdb10s12=…`), `cache: no-store`, and **did not** log storage paths or credentials. Catalog fixture: clear song id prefix **`497b9cfd…`**.

| ID | Probe | Result | Notes |
|----|-------|--------|-------|
| **V1** | Anon **GET** `/object/songs/…?mdb10s12={ts}` | **200**, `cf-cache-status: **HIT**`, `audio/mpeg` | Edge may serve cached bytes; **not** origin deny |
| **V2** | Anon **HEAD** `/object/songs/…?mdb10s12={ts}` | **200**, `cf-cache-status: **DYNAMIC**` | Origin still allows anon while **`songs.public = true`** |
| **V3** | Anon **HEAD** `/object/public/songs/…` | **200** `DYNAMIC` | Expected with **public bucket** flag |
| **V4** | Service-role **GET** `/object/songs/…` (cache-bust) | **200** binary `audio/mpeg` | **PASS** — `/api/audio` infra path |
| **V5** | `GET https://www.digitalmusicdatabase.com/api/audio?songId=497b9cfd-…` | **200** `audio/mpeg`, **3,526,784** bytes | **PASS** — catalog stream intact |
| **V6** | Anon `/object/videos/…` regression | **NOT_VERIFIED** — no clear `videos` row | Video **policies** unchanged per SQL |
| **V7** | `schema_migrations` **`202612171030`** | **Missing** | History repair pending (§3) |

### 5.1 Static repo tests

| Suite | Result |
|-------|--------|
| `node lib/songs-bucket-storage-guard-migration.test.mjs` | **PASS** |
| `npm run verify:private-media-delivery` | **PASS** |

### 5.2 CDN vs origin (limitations)

While **`songs.public = true`**, anonymous Storage routes can still return **200** at origin (**V2**), independent of RLS guard posture on staging-private buckets. **Full anon deny matrix** ([10S.11](./phase-10s11-production-songs-private-storage-readiness.md) S1/S2) requires authorized **`songs.public = false`** plus cache-bust or purge ([10S.9](./phase-10s9-cdn-cache-and-production-private-media-readiness.md)). **No CDN purge** in this phase.

---

## 6. Strict boundaries compliance

| Boundary | Honored |
|----------|---------|
| No `songs.public = false` | **Yes** |
| No CDN purge | **Yes** |
| No video bucket change | **Yes** |
| No song row / object mutation | **Yes** |
| No deploy / commit / push | **Yes** |
| WIP preserved | **Yes** |

---

## 7. Verdict

| Overall | **PARTIAL PASS** |
|---------|------------------|
| Policy migration on Production | **PASS** |
| Service-role + `/api/audio` | **PASS** |
| Anon Storage deny at origin | **BLOCKED for sign-off** until `songs.public = false` (+ CDN procedure) |
| Migration history | **PARTIAL** — repair not run |

### Recommended next phase

**10S.13 (or owner-gated 10Q execution):**  
1. Owner **`migration repair 202612171030`** on Production (history only).  
2. Re-run `verify:staging-songs-rls-storage` pattern against Production with operator keys (or add `verify:production-songs-rls-storage`).  
3. After HTTP proof plan: authorized **`songs.public = false`**, then anon **S1/S2** matrix with cache-bust; optional CDN purge/TTL.  
4. Continue **M2** / owner acceptance separately ([10S.11](./phase-10s11-production-songs-private-storage-readiness.md)).

---

*End of Phase 10S.12.*