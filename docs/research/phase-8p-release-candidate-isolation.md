# Phase 8P — Video security release candidate isolation and evidence recovery

**Date:** 2025-12-14  
**Git root:** `music-data-base-`  
**HEAD:** `4d47b9d49640018d9c5c5cd71c1413bf2cc33b49` (`main`)  
**Overall:** **BLOCKED** (reproducible isolated package **yes**; release SHA and migration sign-off **no**)

---

## 1. Initial working-tree inventory (captured)

Artifacts: `tmp/phase8p-rc-isolation/00-git-status-short.txt`, `01-modified-deleted-tracked.txt`, `02-untracked.txt`

| Category | Count |
|----------|------:|
| Modified tracked | 23 |
| Untracked paths | 56 |

**Video-security tracked modifications (9):**  
`app/api/upload-video/route.ts`, `app/api/video-upload/route.ts`, `app/api/videos/repair-urls/route.ts`, `app/page.tsx`, `lib/canonical-video.ts`, `lib/desktop-video-upload-completion.ts`, `lib/desktop-video-upload-runner.ts`, `lib/supabase-storage-upload.ts`, `package.json`

**Unrelated tracked modifications (14):**  
`app/api/upload-audio/route.ts`, `components/auth-password-field.tsx`, `lib/auth-session.ts`, `lib/desktop-media-queue.ts`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/resolved-account-role.ts`, `lib/server-supabase.ts`, `lib/song-storage-path.ts`, `lib/supabase-auth-client.ts`, `lib/supabase-config.ts`, `lib/upload-lock-server.ts`, `next-env.d.ts`, `scripts/verify-desktop-regression-lock.mjs`

**Video-security untracked (core):** playback route, video libs/tests, staging gate, verify scripts, migration `202612141200`, Phase 8 docs (`docs/research/phase-8*`).

**Other untracked WIP:** creator upload agreement stack, auth preview/staging helpers, `docs/audits/`, assorted verify scripts — **not** copied into the video isolation package (listed in `manifest.json` → `excludedUnrelatedModified` + remaining untracked in `02-untracked.txt`).

---

## 2. Recovered Git history

### Commit `316067d`

| Location | Result |
|----------|--------|
| **`music-data-base-` (this git root)** | **Not found** (`git cat-file` fails) |
| **Parent clone** `../` (`music-data-base-clone`) | **Found** — `316067d49640018d9c5c5cd71c1413bf2cc33b49` on branch `development/mdb-linux-integration` |

**Subject:** `fix(playback): align audio byte delivery with streaming rules and gate staging video signed URLs`

**Files in that commit (subset):** `app/api/videos/[id]/playback/route.ts`, `app/page.tsx`, `lib/video-playback-access.ts`, `lib/video-playback-staging-server.ts`, tests on audio-playback-guard / moderation / video-playback-access.

**Implication:** Current `main` @ `4d47b9d` does **not** contain `316067d`. Full 8G–8L application work lives in the **working tree** and partially in the **parent** repo’s integration branch — owner must choose merge/integration strategy.

Evidence copies (no secrets):  
`tmp/phase8p-rc-isolation/evidence/git-316067d-oneline.txt`, `git-316067d-stat.txt`

### Remote branches (read-only; no checkout)

| Branch | Overlap with video RC |
|--------|------------------------|
| `origin/fix/video-queue-cleanup-verification` | **None** — `lib/media-queue-store.ts` only |
| `origin/hotfix/moderation-video-catalog-bypass` | **Moderation/catalog API** — `videos/route.ts`, download routes; **not** signed playback / storage guard package |

---

## 3. Recovered staging evidence (Phase 8G)

**Source:** parent directory `music-data-base-clone/tmp/phase8g-staging-apply/` (copied JSON only into this repo)

| File | Content |
|------|---------|
| `apply-result.json` | Migration `202612141200` apply **ok** on staging ref (timestamp only) |
| `policy-snapshot-before.json` / `policy-snapshot-after.json` | Policy **names** and quals (no credentials) |
| `hotfix-public-read-result.json` | Separate hotfix step **ok** (no SQL text) |

**Critical reconciliation note:** `policy-snapshot-after.json` (immediately post-migration) still shows `app_public_bucket_read_v2` **including `videos`** in the public bucket list, and `app_bucket_select_boundary_v2` still whitelists `videos` for anon/authenticated in the permissive OR branch. The **repository** migration file `202612141200_…sql` **removes `videos`** from `app_public_bucket_read_v2` and tightens `app_bucket_select_boundary_v2`. Therefore:

- Staging required a **follow-up hotfix** (`hotfix-public-read-result.json`) whose **SQL was not recovered** in any repo path searched.
- **Do not** assume Production can apply only the migration file without verifying post-hotfix policy text on staging.

Copies: `tmp/phase8p-rc-isolation/evidence/phase8g-staging-apply/*.json`

---

## 4. Isolated release candidate package

**Reproducible:** **Yes** (from patch + untracked copies + HEAD reference). **Release SHA:** **none**.

| Artifact | Path |
|----------|------|
| Machine manifest + SHA-256 | `tmp/phase8p-rc-isolation/manifest.json` |
| Tracked video-only patch | `tmp/phase8p-rc-isolation/patches/video-security-tracked.patch` (~74 KB) |
| Untracked file copies | `tmp/phase8p-rc-isolation/files/**` (25 paths) |
| Source state | `tmp/phase8p-rc-isolation/03-source-state.json` |
| Unrelated modified list | `tmp/phase8p-rc-isolation/04-unrelated-wip-modified.txt` |
| Rebuild script | `tmp/phase8p-rc-isolation/build-isolation-package.mjs` |

**Apply isolation locally (does not alter working tree originals):**

```bash
cd music-data-base-
git checkout HEAD -- $(jq -r '.excludedUnrelatedModified[]' tmp/phase8p-rc-isolation/manifest.json)  # DO NOT RUN without owner approval
# Preferred: git apply tmp/phase8p-rc-isolation/patches/video-security-tracked.patch
# Then copy files from tmp/phase8p-rc-isolation/files/ into repo root preserving paths
```

*(Checkout line shown for documentation only — Phase 8P did **not** run it.)*

---

## 5. Verification fixes and results

### TypeScript

| Issue | Verdict |
|-------|---------|
| 4× `app/page.tsx` `window.addEventListener("keydown", …)` vs React `KeyboardEvent` | **Pre-existing** on `HEAD` (same pattern at ~6404/6415); **not** caused by signed-playback hunks |
| `requireVideoUploadAccess`, `upload-metadata-idempotency`, `upload-storage-path-guard` on video-upload routes | **RC gap** — routes copied from parent integration tree; modules exist under **parent** `music-data-base-clone/` but **not** in nested `music-data-base-` working tree |

`npx tsc --noEmit`: **13 errors** (8 page keyboard + 5 upload-route missing modules). **No fix applied** to unrelated keyboard listeners per phase scope.

### Staging RLS verifier

- Added `scripts/lib/load-mixtape-staging-e2e-credentials.mjs` (loader only; reads ignored local cred files).
- Authenticated owner / non-owner checks remain **optional** (`BLOCKED` when no creds); **anon/metadata/storage** checks run after staging ref guards.
- Verifier **never** uses Production URL: requires `.env.staging.local` with staging ref only (existing guards at lines 77–84).

### Staging security gate

- **Requires** `.env.staging.local` (fails fast `missing_env_staging_local` — does **not** fall back to shell Production env).
- Child subprocesses receive **staging overrides** for Supabase URL/keys (`stagingChildEnv`).
- Logs a **NOTE** when shell `NEXT_PUBLIC_SUPABASE_URL` is Production but gate uses staging file.

### Regression (local / mocked)

| Check | Result |
|-------|--------|
| `node lib/video-private-bucket-policy.test.mjs` | **PASS** |
| `node lib/video-signed-playback-enablement.test.mjs` | **PASS** |
| `npx tsx lib/video-playback-access.test.mjs` | **PASS** |
| `node lib/staging-video-storage-security-gate.test.mjs` | **PASS** |
| ESLint (video playback + gate script) | **PASS** |
| `npm run verify:staging-video-security-gate` | **FAIL** `missing_env_staging_local` (safe — no network/purge) |

---

## 6. Migration reconciliation

| Question | Answer |
|----------|--------|
| Does `202612141200_…sql` represent final staging intent? | **Partially** — metadata + `videos_bucket_select_guard` align with after-snapshot; **public read hotfix** evidenced separately |
| Recovered hotfix SQL? | **No** |
| Status | **BLOCKED** until post-hotfix policy snapshot or SQL is supplied |
| Invented replacement migration? | **No** |

---

## 7. Staging verification safety

| Condition | Safe to run integration scripts? |
|-----------|-------------------------------------|
| No `.env.staging.local` | **No** — gate exits before purge/network |
| Shell env = Production, staging file present | **Yes** for gate/RLS **if** file URL ref is staging only |
| Shell env = Production, no staging file | **No** |

**Do not** run bucket purge or RLS HTTP scripts until `assertStagingGateTarget` / RLS `staging-ref-guard` passes.

---

## 8. Unresolved dependencies (RC → buildable commit)

1. `lib/upload-metadata-idempotency.ts`, `lib/upload-storage-path-guard.ts` (and tests) from parent integration branch / `316067d` ancestry.
2. `requireVideoUploadAccess` in `lib/resolved-account-role.ts` (workspace has different upload-access surface).
3. Post-8G **hotfix SQL** or post-hotfix `storage.objects` policy export.
4. Optional E2E cred files for authenticated RLS probes (`tmp-mixtape-approved-e2e/`, `tmp-creator-upload-agreement-e2e/`).
5. Owner **commit** integrating video RC without unrelated WIP.

---

## 9. Owner decisions

1. Integrate **`development/mdb-linux-integration` @ `316067d`** (parent repo) into `music-data-base-` `main` or cherry-pick-equivalent after commit policy allows.
2. Copy/port **upload idempotency** + **video upload access** modules into this tree or slim video-upload routes to `main`-compatible imports.
3. Provide **hotfix SQL** or staging policy export **after** `hotfix-public-read-result.json`.
4. Add **`.env.staging.local`** on operator/CI machines (staging ref only) before live gate.
5. Decide whether **`app/page.tsx` KeyboardEvent** debt is fixed repo-wide or excluded from RC TypeScript gate.
6. Commit isolated package → obtain **release SHA** for Phase 8Q planning.

---

## 10. Paths summary

| Resource | Path |
|----------|------|
| This report | `docs/research/phase-8p-release-candidate-isolation.md` |
| Isolation manifest | `tmp/phase8p-rc-isolation/manifest.json` |
| 8G evidence | `tmp/phase8p-rc-isolation/evidence/phase8g-staging-apply/` |
| 316067d metadata | `tmp/phase8p-rc-isolation/evidence/git-316067d-*.txt` |
| Prior RC prep | `docs/research/phase-8o-release-candidate-preparation.md` |