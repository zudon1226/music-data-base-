# Phase 8Q — Video security dependencies and staging migration reconciliation

**Date:** 2025-12-14  
**Git root:** `music-data-base-` @ `4d47b9d` (`main`)  
**Overall:** **BLOCKED** for release SHA / full `tsc` clean; **PASS** for dependency port + migration SQL recovery

---

## 1. Helpers recovered and ported

| File | Action | Notes |
|------|--------|--------|
| `lib/upload-metadata-idempotency.ts` | **Ported** from parent `music-data-base-clone` | Unchanged; `(user_id, storage_path)` replay + unique violation handling |
| `lib/upload-storage-path-guard.ts` | **Ported** | User-folder ownership validation |
| `lib/resolved-account-role.ts` | **Minimal add** | `requireVideoUploadAccess` → delegates to `requireCreatorUploadAccess` (preserves workspace artist/producer gate) |
| `scripts/lib/load-mixtape-staging-e2e-credentials.mjs` | Already present (8P) | Optional RLS authenticated probes only |

**Not ported (intentional):** Parent `lib/media-upload-permissions.ts` and split `canUploadMusic` / `canUploadVideo` capability model — would broaden RC beyond workspace authorization model.

### Tests added / ported

| Test | Result |
|------|--------|
| `lib/upload-storage-path-guard.test.mjs` | **PASS** |
| `npx tsx lib/upload-metadata-idempotency.test.mjs` | **PASS** |
| `lib/upload-metadata-idempotency-video-select.test.mjs` | **PASS** |
| `lib/require-video-upload-access.test.mjs` | **PASS** (static delegate check) |
| Video policy / playback / gate unit tests (8O/8P) | **PASS** |
| `scripts/verify-video-catalog-migration-static.mjs` | **PASS** |

---

## 2. Dependency compatibility analysis

| Consumer | Expectation | Workspace after 8Q |
|----------|-------------|-------------------|
| `app/api/video-upload/route.ts` | Idempotency + path guard + video upload gate | **Satisfied** |
| `app/api/upload-video/route.ts` | Same | **Satisfied** |
| `app/api/upload-audio/route.ts` | Uses `requireCreatorUploadAccess` only (unchanged) | **Unchanged** |
| Private video persistence | `buildPersistedVideoUrlForUpload` + policy libs | **Unchanged** (8O) |

**Authorization:** Video routes call `requireVideoUploadAccess`; behavior equals existing **artist/producer/admin** `canUpload` check — no new public or anon paths.

---

## 3. Phase 8G staging policy evidence

### Artifacts (`tmp/phase8p-rc-isolation/evidence/phase8g-staging-apply/`)

| File | Meaning |
|------|---------|
| `apply-result.json` | First DB apply: migration `202612141200` core + `videos_bucket_select_guard` |
| `policy-snapshot-after.json` | **Immediately after first apply** — still lists `videos` in `app_public_bucket_read_v2` and old `app_bucket_select_boundary_v2` |
| `hotfix-public-read-result.json` | Follow-up apply **ok** (no SQL stored in JSON) |

### Recovered hotfix SQL (not invented)

**Source:** Agent session transcript + parent repo history — staging hotfix executed the **tail** of the current migration file (lines after `-- Storage HTTP /object/videos/*`).

**Evidence file:** `tmp/phase8p-rc-isolation/evidence/phase8g-recovered-hotfix-sql.sql`  
**Authoritative single file:** `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` (full transaction includes hotfix section).

### Policy comparison

| Policy | Post-first-apply snapshot | Repo migration (final intent) |
|--------|---------------------------|-------------------------------|
| `videos_anon_read_clear_catalog` | Present | Match |
| `videos_authenticated_read_catalog_and_own` | Present | Match |
| `videos_bucket_select_guard` | Present | Match |
| `app_public_bucket_read_v2` | **`videos` included** | **`videos` removed** |
| `app_authenticated_videos_bucket_read_v2` | **Absent** | **Created** (authenticated owner/admin) |
| `app_bucket_select_boundary_v2` | **Legacy anon whitelist includes `videos`** | **Videos only via authenticated owner/admin branch** |

**Conclusion:** Staging final state matches **complete repo migration**, not the guard-only first apply. Production must apply the **full** SQL once; do not repeat the two-step partial apply.

### Migration reconciliation decision

| Status | **RECONCILED** (repo file = tested final policy) |
| New speculative migration | **Not created** |
| Separate hotfix migration | **Not required** if full `202612141200` applied atomically |
| Still missing | **Post-hotfix live policy snapshot** on staging (optional owner confirmation) |

---

## 4. TypeScript results

`npx tsc --noEmit` after excluding `tmp/**` from compilation:

| Category | Count | Action |
|----------|------:|--------|
| `app/page.tsx` window `keydown` vs React `KeyboardEvent` | **4** | **Pre-existing** on `HEAD`; not introduced by video RC hunks |
| Video upload route missing modules | **0** | **Resolved** in 8Q |

**Change for validation only:** `tsconfig.json` → `"exclude": ["tmp/**", ...]` so isolation copies are not typechecked.

---

## 5. Lint

ESLint clean on: `lib/upload-metadata-idempotency.ts`, `lib/upload-storage-path-guard.ts`, new static migration script.  
`app/api/video-upload/route.ts` has pre-existing unused-symbol warnings — not introduced by 8Q.

---

## 6. RC package (regenerated)

| Artifact | Path |
|----------|------|
| Manifest + SHA-256 | `tmp/phase8p-rc-isolation/manifest.json` |
| Dependency manifest | `tmp/phase8p-rc-isolation/dependency-manifest.json` |
| Tracked patch (includes `lib/resolved-account-role.ts` when rebuilt) | `tmp/phase8p-rc-isolation/patches/video-security-tracked.patch` |
| File copies (34 paths) | `tmp/phase8p-rc-isolation/files/` |
| Rebuild | `node tmp/phase8p-rc-isolation/build-isolation-package.mjs` |

**Release SHA:** `null`

**Tracked video set should include** (for next rebuild): add `lib/resolved-account-role.ts`, `lib/upload-metadata-idempotency.ts`, `lib/upload-storage-path-guard.ts` to patch manifest in `build-isolation-package.mjs` if owner wants a single patch — currently idempotency/guard are **untracked copies** in `files/`.

---

## 7. Staging verification safety

Unchanged from 8P: gate requires `.env.staging.local` (staging ref only); no Production shell credentials used for network ops.

---

## 8. Remaining owner decisions

1. **Commit** RC (video + ported libs + migration) to obtain release SHA.
2. **Optional:** Export staging `pg_policies` after hotfix for archival parity with `phase8g-recovered-hotfix-sql.sql`.
3. **`app/page.tsx` KeyboardEvent** — fix repo-wide or accept as known debt outside video RC.
4. **Integrate parent `316067d` branch** from `music-data-base-clone` if narrower than current working tree.
5. **Apply migration on Production** only after owner sign-off on full `202612141200` file.

---

## 9. Exact next action

Owner: review regenerated `tmp/phase8p-rc-isolation/manifest.json` and `dependency-manifest.json`, then **commit** the video-security file set (or approve Phase 8R integration commit plan). Run `npm run verify:staging-video-security-gate` with `.env.staging.local` when staging verification is desired.