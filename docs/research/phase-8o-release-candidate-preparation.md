# Phase 8O — Release candidate preparation (no Production changes)

**Date:** 2025-12-14  
**Repo path:** `music-data-base-` (git root)  
**Status:** **BLOCKED** — no single commit SHA contains the full verified 8G–8L + 8O package; Production untouched.

---

## 1. Executive summary

| Gate | Result |
|------|--------|
| Overall RC readiness | **BLOCKED** |
| Production deploy / migrate | **Not performed** (by design) |
| Candidate deploy SHA | **None** — work is **uncommitted** on `main` @ `4d47b9d` |
| Anchor commit `316067d` (prior report) | **Not present** in this repository history |
| Focused unit tests (mocked config) | **PASS** |
| Staging security gate (live) | **Not run** locally (`wrong_project_ref` — env targets Production) |
| Full-repo `tsc` | **FAIL** (8 pre-existing `app/page.tsx` keyboard listener typing errors; **no new errors** in video RC files linted) |

---

## 2. Git integration findings

### Branch and HEAD

- **Branch:** `main` (tracks `origin/main`)
- **HEAD:** `4d47b9d` — `fix(sidekick): restore desktop header launcher placement`

### Commit `316067d`

- **`git show 316067d`:** unknown revision in this clone.
- Prior phase notes referenced `development/mdb-linux-integration` @ `316067d` (staging-only playback skeleton). **That history is not merged into current `main`.** Treat all video security work below as **working-tree / untracked** until the owner creates an integration commit.

### What is committed vs uncommitted

| Area | On `main` @ `4d47b9d` | In working tree (8G–8L + 8O) |
|------|------------------------|-------------------------------|
| Signed playback API | No | Yes — `app/api/videos/[id]/playback/route.ts` (untracked) |
| `evaluateVideoSignedPlaybackAccess` | No | Yes — `lib/video-playback-access.ts` (untracked) |
| Private bucket policy (staging + Production refs) | No | Yes — `lib/video-private-bucket-policy.ts` (untracked) |
| Staging regression gate | No | Yes — gate lib + script + `npm run verify:staging-video-security-gate` |
| Migration `202612141200` | No | Yes — untracked under `supabase/migrations/` |
| Client signed playback wiring | No | Yes — `app/page.tsx` (modified) |
| Phase 8 research docs | No | Yes — `docs/research/phase-8h` … `phase-8n` (untracked) |

### Other branches

- Remotes include `fix/video-queue-cleanup-verification`, `hotfix/moderation-video-catalog-bypass`; **no audit performed** of whether they supersede this RC. Owner should confirm merge base before commit.

### Unrelated WIP (preserved, not reverted)

Modified but **not required** for video RC: `app/api/upload-audio/route.ts`, auth/upload-agreement components, `lib/auth-session.ts`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/supabase-config.ts`, etc. (see §3 manifest).

**No** reset, stash, commit, push, or cherry-pick was performed in Phase 8O.

---

## 3. Release candidate manifest

### 3.1 Video security — application (candidate files)

**Playback & access**

| File | Role |
|------|------|
| `app/api/videos/[id]/playback/route.ts` | `POST` signed URL; gated by `isVideoSignedPlaybackServerEnabled()`; `evaluateVideoSignedPlaybackAccess` |
| `lib/video-playback-access.ts` | Catalog vs owner/admin authorization |
| `lib/video-playback-staging-server.ts` | Project-ref enablement, path resolution, TTL |
| `lib/video-signed-playback-client.ts` | Browser `isSignedCatalogVideoPlaybackClientEnabled()` |
| `app/page.tsx` | Fetches signed URL when client enabled; **no** storage-path public fallback probe when signed mode on |

**Persistence & canonical URLs**

| File | Role |
|------|------|
| `lib/video-private-bucket-policy.ts` | Locked refs: staging `jzlegcbotqfzevtczwhx` + Production `aehuszoadgqtbkxsliyy` |
| `lib/supabase-storage-upload.ts` | `buildPersistedVideoUrlForUpload` → empty when private bucket |
| `lib/canonical-video.ts` | No synthesis from `storage_path` alone when private; legacy `video_url` honored |
| `app/api/video-upload/route.ts` | Private-bucket metadata rules, service download verification |
| `app/api/upload-video/route.ts` | Empty persisted URL on private bucket |
| `app/api/videos/repair-urls/route.ts` | Aligned with private persistence policy |
| `lib/desktop-video-upload-runner.ts` | Persisted URL helper |
| `lib/desktop-video-upload-completion.ts` | Persisted URL helper |

**Regression & verify (staging)**

| File | Role |
|------|------|
| `lib/staging-video-storage-security-gate.mjs` | Inventory, purge, anon deny |
| `scripts/verify-staging-video-storage-security-gate.mjs` | Orchestrator (`verify:staging-video-security-gate`) |
| `scripts/verify-staging-video-rls-storage.mjs` | RLS + HTTP probes |
| `scripts/verify-staging-video-playback-http.mjs` | Legacy public fail + signed API |
| `scripts/phase8k-staging-videos-bucket-cache-audit.mjs` | Per-object CDN audit |
| `scripts/verify-staging-storage-cdn-cache-probe.mjs` | CDN probe helper |

**Unit tests (mocked / no Production)**

| File |
|------|
| `lib/video-private-bucket-policy.test.mjs` |
| `lib/video-signed-playback-enablement.test.mjs` |
| `lib/video-playback-access.test.mjs` (run with `npx tsx`) |
| `lib/staging-video-storage-security-gate.test.mjs` |

**Docs (evidence)**

`docs/research/phase-8h-storage-direct-download-investigation.md` through `phase-8n-production-video-security-release-plan.md`, plus this file.

### 3.2 Database migration (candidate, not applied)

| File | Staging applied (per prior phases) | In git |
|------|-------------------------------------|--------|
| `supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql` | Reported `schema_migrations` id `202612141200` | Untracked |

**Dependency chain (preflight in migration):**

- `public.videos` + `moderation_state` (requires `202610172000_catalog_moderation_hold`)
- `public.is_platform_admin(uuid)`
- `public.storage_policy_is_platform_admin()`
- Baseline videos SELECT policy: `public_catalog_read` **or** `videos_anon_read_clear_catalog`

**Songs, covers, podcasts, ringtones:** migration only **removes `videos`** from `app_public_bucket_read_v2`; other buckets unchanged.

### 3.3 Missing from candidate (blockers)

| Item | Notes |
|------|--------|
| **Single RC git SHA** | Owner must commit video RC (+ chosen unrelated files) |
| `tmp/phase8g-staging-apply/` snapshots | **Not in repo** — cannot diff staging hotfix SQL vs migration file |
| `scripts/lib/load-mixtape-staging-e2e-credentials.mjs` | Missing locally → `verify-staging-video-rls-storage.mjs` **throws** at import |
| Production policy snapshot | Unknown — do not assume Production matches staging |
| Hold-video / admin E2E fixtures | Per 8M — still limited |

---

## 4. Production-compatible application changes (8O)

### Behavior (staging + Production when configured)

1. **Signed playback** enabled for both locked project refs (`PRIVATE_VIDEOS_BUCKET_PROJECT_REFS`).
2. **Server route** active when `resolveServerSupabaseProjectSelection()` resolves to a locked ref (not preview-staging-only).
3. **Browser** uses `isSignedCatalogVideoPlaybackClientEnabled()` (Production browser identity + Production URL supported).
4. **New uploads:** `video_url` persisted **empty** on locked refs; no new permanent public Storage URLs.
5. **Playback resolution:** no public URL built from `storage_path` alone on locked refs; non-empty legacy `video_url` still used for transition.
6. **Authorization:** unchanged strict model in `evaluateVideoSignedPlaybackAccess` (public clear catalog via short-lived signed URL; non-public requires owner/admin Bearer). **No** anonymous public Storage fallback when signed client mode is on.

### Not done (by design)

- No Production env access, CDN purge, Support ticket, or migration apply.

---

## 5. Migration reconciliation

### Repo canonical migration (`202612141200`)

**`public.videos` metadata policies**

| Policy | Role | Definition (summary) |
|--------|------|----------------------|
| `videos_anon_read_clear_catalog` | SELECT, `anon` | `moderation_state = 'clear'` |
| `videos_authenticated_read_catalog_and_own` | SELECT, `authenticated` | clear **or** `user_id = auth.uid()` **or** `is_platform_admin()` |
| (unchanged) | INSERT/UPDATE/DELETE | owners + platform admin policies retained |

**`storage.objects` policies**

| Policy | Type | Effect |
|--------|------|--------|
| `videos_bucket_select_guard` | RESTRICTIVE SELECT | Deny anon; authenticated only owner folder or `storage_policy_is_platform_admin()` for `videos` bucket |
| `app_authenticated_videos_bucket_read_v2` | PERMISSIVE SELECT | Authenticated owner/admin reads on `videos` |
| `app_public_bucket_read_v2` | PERMISSIVE SELECT | Anon/authenticated on **songs, covers, albums, producer-beats, ringtone-previews** only (**videos removed**) |
| `app_bucket_select_boundary_v2` | RESTRICTIVE SELECT | Boundary whitelist; explicit authenticated `videos` owner/admin branch |

**Staging hotfixes not in repo**

- Phase 8G reports reference **additional staging-only SQL** after first apply. **`tmp/phase8g-staging-apply/` is absent** from this workspace — reconciliation is **incomplete** until owner supplies snapshot JSON or SQL.

**Reconciled migration candidate**

- **Not added** as a second migration file in 8O. Existing convention supports one reviewable file; append-only hotfix migration should wait on snapshot diff.

**Idempotency**

- Uses `drop policy if exists` + `create policy`; safe to re-run **only** if preflight policies exist. Production may differ — **mandatory policy export before apply** (see 8N).

**Rollback**

- Restore prior `storage.objects` and `public.videos` policy definitions from pre-apply snapshot; redeploy prior app SHA that still used public `video_url` synthesis if needed.
- CDN: per-object purge evidence on staging (8J–8K); Production rollback plan must include purge/TTL owner action.

---

## 6. Verification results

### Unit tests (local, mocked)

| Command | Result |
|---------|--------|
| `node lib/video-private-bucket-policy.test.mjs` | **PASS** (staging + Production ref parity) |
| `node lib/video-signed-playback-enablement.test.mjs` | **PASS** |
| `npx tsx lib/video-playback-access.test.mjs` | **PASS** |
| `node lib/staging-video-storage-security-gate.test.mjs` | **PASS** |

### Lint (changed video files only)

| Command | Result |
|---------|--------|
| `npx eslint --max-warnings 0` on playback route + video lib files | **PASS** |

### TypeScript

| Command | Result |
|---------|--------|
| `npx tsc --noEmit` | **FAIL** — 8 errors in `app/page.tsx` (KeyboardEvent vs React typing); **not introduced by video RC files** |

### Staging integration (requires staging env)

| Command | Result |
|---------|--------|
| `npm run verify:staging-video-security-gate` | **FAIL** `wrong_project_ref` (local `.env` targets Production) |
| `node scripts/verify-staging-video-rls-storage.mjs` | **ERROR** missing `scripts/lib/load-mixtape-staging-e2e-credentials.mjs` |
| `VERIFY_VIDEO_PLAYBACK_SKIP_BUNDLE=1 node scripts/verify-video-playback-regression.mjs` | Partial — bundle scan **skipped/failed** (no dev server) |

**When staging credentials + `NEXT_PUBLIC_SUPABASE_URL` = staging ref are configured:** re-run gate (inventory delta 0 → no new objects to purge per 8K design).

---

## 7. Proposed rollout sequence (owner — Phase 8P+, not started)

1. Owner commits **video RC file set** (§3.1–3.2) to a dedicated branch; **exclude** unrelated WIP unless intentionally bundled.
2. Export **Production** `pg_policies` snapshot (videos + storage.objects).
3. Compare Production snapshot to `202612141200` + any recovered 8G hotfix SQL.
4. Deploy app to **Preview** with Production browser identity against **staging** DB (smoke signed playback).
5. Apply migration on **Production** in maintenance window; verify anon deny + signed playback HTTP scripts against Production **preview** deployment (no anon byte leak).
6. Per-object CDN purge on Production for known legacy public `videos` paths (inventory-driven).
7. Production acceptance per production-first workflow (desktop + iPhone + Android).

---

## 8. Rollback plan

| Layer | Action |
|-------|--------|
| Application | Redeploy prior Production SHA (public URL synthesis + no signed route) |
| Database | Restore policies from pre-migration snapshot SQL |
| CDN | Purge or wait TTL; document objects in inventory |
| Data | Legacy `video_url` rows remain playable until app reverts |

---

## 9. Approval gates (exact)

1. Owner **RC commit SHA** identified and pushed (includes §3.1 + migration file).
2. Production **policy snapshot** reviewed and signed off.
3. Staging hotfix SQL **diffed** against `202612141200` (snapshots provided).
4. `verify:staging-video-security-gate` **PASS** on staging-configured CI or operator machine.
5. Production migration apply approved **separately** from app deploy order (8N sequence).
6. CDN/Support actions approved if anon `200` byte leaks persist post-migrate.
7. No weakening of beta payment / payout / checkout locks.

---

## 10. Owner decisions required

1. **Commit strategy:** single video-security commit vs split (app vs migration vs docs).
2. **Merge `316067d` branch** (if still authoritative elsewhere) into `main` or abandon in favor of current tree.
3. **Supply `tmp/phase8g-staging-apply/`** or Supabase policy export for hotfix reconciliation.
4. **Add/fix** `load-mixtape-staging-e2e-credentials.mjs` or decouple RLS verifier from missing mixtape creds.
5. **Production bucket `public` flag** and current `storage.objects` policy text before migrate.
6. **Deploy ordering:** migration before vs after app SHA (8N recommends coordinated; owner confirms).
7. **Whether unrelated WIP** in current `git status` ships with video RC or stays out of first Production deploy.

---

## 11. Related paths

- This report: `docs/research/phase-8o-release-candidate-preparation.md`
- Prior plan: `docs/research/phase-8n-production-video-security-release-plan.md`
- Machine-readable manifest: `tmp/phase8o-release-candidate-manifest.json` (file list only; no secrets)