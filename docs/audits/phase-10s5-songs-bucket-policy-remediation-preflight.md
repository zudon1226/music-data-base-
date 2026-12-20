# Phase 10S.5 — Songs private-bucket policy remediation (preflight)

**Continues:** [10S.4](./phase-10s4-private-media-readiness-gaps.md)  
**Staging ref:** `jzlegcbotqfzevtczwhx` · **Production:** unchanged  
**Prepared:** 2026-12-17  

**Confirmation:** **No migration applied.** **No** Storage policy change, bucket `public` flip, DB write, deploy, or commit in this phase.

---

## 1. Migration artifact

| Item | Value |
|------|--------|
| **Filename** | `supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql` |
| **Scope** | `storage.objects` policies only (4 drops + 4 creates) |
| **Depends on** | `202612141200_video_catalog_rls_and_storage_guard.sql` (`videos_bucket_select_guard` must exist) |
| **Does not touch** | `public.songs`, `videos_bucket_select_guard`, `app_authenticated_videos_bucket_read_v2`, video metadata RLS, grants |

---

## 2. Current effective definitions (staging baseline)

Source of truth: **`202612141200`** (latest repo migration altering these policies). Staging HTTP probes (10S.4 / 10S.5) match this state: anon **`/object/songs/*` → 200**, anon **`/object/videos/*` → denied**.

### 2.1 `app_public_bucket_read_v2` (before)

```sql
-- PERMISSIVE, SELECT, anon + authenticated
using (
  bucket_id in (
    'songs', 'covers', 'albums', 'producer-beats', 'ringtone-previews'
  )
);
```

### 2.2 `app_bucket_select_boundary_v2` (before — excerpt)

- Anon/authenticated whitelist includes **`'songs'`** in  
  `bucket_id in ('songs', 'covers', 'albums', 'producer-beats', 'ringtone-previews')`.
- **`videos`**: authenticated owner-folder + admin only (unchanged in 10S.5).

### 2.3 Video guards (unchanged by 10S.5)

| Policy | Role |
|--------|------|
| `videos_bucket_select_guard` | RESTRICTIVE — anon/non-owner deny on `videos` |
| `app_authenticated_videos_bucket_read_v2` | PERMISSIVE — owner/admin `videos` SELECT |

### 2.4 Grants (not modified)

```sql
grant select on storage.objects to anon, authenticated;
```

`service_role` uses **BYPASSRLS** for `/api/audio` / sales `storage.download` — migration does **not** `REVOKE` grants.

---

## 3. After migration (proposed)

| Policy | Change |
|--------|--------|
| **`songs_bucket_select_guard`** | **CREATE** RESTRICTIVE — same predicate as `videos_bucket_select_guard` with `songs` |
| **`app_authenticated_songs_bucket_read_v2`** | **CREATE** PERMISSIVE — owner folder + `storage_policy_is_platform_admin()` |
| **`app_public_bucket_read_v2`** | **REPLACE** — remove **`songs`** from `IN` list |
| **`app_bucket_select_boundary_v2`** | **REPLACE** — remove **`songs`** from anon whitelist; add **`songs`** authenticated owner/admin branch (mirror `videos`) |

### 3.1 `app_public_bucket_read_v2` (after)

```sql
using (
  bucket_id in (
    'covers', 'albums', 'producer-beats', 'ringtone-previews'
  )
);
```

### 3.2 Policies created / replaced (full SQL)

See file: [`supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql`](../../supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql).

---

## 4. Before / after matrix

| Probe | Before (staging) | After (expected) |
|-------|------------------|------------------|
| Anon `/object/public/songs/…` | **400** | **400** (unchanged; bucket `public: false`) |
| Anon `/object/songs/…` | **200** audio | **400/403** or not found |
| Service-role `/object/songs/…` | **200** | **200** (RLS bypass) |
| Anon `/object/videos/…` | **400** | **400** (no video policy edits) |
| `GET /api/audio` clear song | **200** via app | **200** (service-role path) |

---

## 5. Test plan and results (pre-apply)

| Test | Command | Result (2026-12-17, pre-migration) |
|------|---------|-------------------------------------|
| Migration static guard | `node lib/songs-bucket-storage-guard-migration.test.mjs` | **PASS** |
| Bundled private-media | `npm run verify:private-media-delivery` (includes migration test) | Run locally after WIP |
| Staging HTTP matrix | `npm run verify:staging-songs-rls-storage` | **1 FAIL** — `anon-object-songs-denied` **200** (expected until apply); public URL **PASS**; service-role **PASS**; videos **PASS** |

**Post-apply (authorized):** re-run `verify:staging-songs-rls-storage` → **0 FAILS**; repeat ST-3/ST-7 from [10S.2](./phase-10s2-staging-private-media-validation.md).

**Authenticated owner/admin:** policy text matches video pattern; live proof = creator session GET object under `{uid}/…` (optional smoke after apply; not run here).

---

## 6. Rollback

1. Re-run policy definitions from **`202612141200`** for:
   - `app_public_bucket_read_v2`
   - `app_bucket_select_boundary_v2`
2. `DROP POLICY IF EXISTS songs_bucket_select_guard ON storage.objects;`
3. `DROP POLICY IF EXISTS app_authenticated_songs_bucket_read_v2 ON storage.objects;`

No data migration; rollback is policy-only.

---

## 7. Risks and dependencies

| Risk | Mitigation |
|------|------------|
| Staging drift vs repo | Preflight `DO` block aborts if `videos_bucket_select_guard` missing |
| Creator cannot read own uploads | `app_authenticated_songs_bucket_read_v2` + owner-folder branch in boundary |
| `/api/audio` regression | Service-role bypass; verify ST-3 after apply |
| **`producer-beats`** anon read widened | Unchanged — still in `app_public_bucket_read_v2` |
| Production apply | **Separate authorization** — file is staging-first; Production still has `songs.public = true` until flip |

**M2** (`purchase_history` classifier) remains **out of scope** ([10S.4 §6](./phase-10s4-private-media-readiness-gaps.md)).

---

## 8. Readiness audit update

| Bucket | Verdict (post–10S.5 prep) |
|--------|---------------------------|
| **`videos`** | Unchanged — **conditionally ready** (10S.4 B1/B5) |
| **`songs`** | **Migration prepared** — flip blocked until **staging apply** + `verify:staging-songs-rls-storage` **PASS** + ST-3/ST-7 + legacy/M2 tracks |

**Stop line:** ~~Owner **authorization required**~~ → **Applied on staging** in [10S.6](./phase-10s6-staging-songs-storage-guard-apply.md). **No Production** policy apply without separate sign-off.

---

*End of Phase 10S.5 preflight.*