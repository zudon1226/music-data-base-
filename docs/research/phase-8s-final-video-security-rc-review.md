# Phase 8S — Final video security release candidate review

**Date:** 2026-12-14  
**Git root:** `music-data-base-/` @ `4d47b9d` (`main`) — **no release SHA** (commit not executed)  
**Staging ref (gate):** `jzlegcbotqfzevtczwhx`  
**Overall RC status:** **READY FOR OWNER AUTHORIZATION** — isolation integrity **PASS**, focused validation **PASS**, live staging gate **PASS**; full-repo `tsc` **4 known errors** in `app/page.tsx` only

---

## 1. Reconciliation with Phase 8Q / 8R / 8R.3

| Source doc | 8S alignment |
|------------|----------------|
| `phase-8q-dependency-and-migration-reconciliation.md` | Idempotency, path guard, `requireVideoUploadAccess`, migration `202612141200` as single apply unit — **unchanged** |
| `phase-8r-release-commit-preparation.md` | 11 tracked video files + untracked RC set — **extended** (see §6): `.gitignore`, `scripts/run-staging-dev.mjs`, Phase 8R.1–8R.3 docs, 8R.3 gate orchestrator |
| `phase-8r3-playback-regression-recovery.md` | `playbackRegressionChildEnv()` **included** in RC gate script; staging gate **PASS** reproduced in 8S |

**Delta from 8R commit inventory:** Owner should stage **`.gitignore`** (`.env.staging.local` ignore) and **`scripts/run-staging-dev.mjs`** (documented staging dev helper). Gate script **`scripts/verify-staging-video-storage-security-gate.mjs`** includes 8R.3 orchestrator fix (not listed in 8R because it landed in 8R.3).

---

## 2. Local dev server requirements (3000 vs 3010)

| Consumer | URL / port | Configuration |
|----------|------------|-----------------|
| `verify-video-playback-regression.mjs` (bundle + units) | `BASE_URL` → default **`http://127.0.0.1:3000`** | Gate child: `playbackRegressionChildEnv()` sets `BASE_URL` from `BASE_URL`, `VERIFY_VIDEO_PLAYBACK_BASE_URL`, or **3000** |
| `verify-staging-video-playback-http.mjs` | **Hardcoded** `http://localhost:3010/api/videos/{id}/playback` | Loads `.env.staging.local`; probes staging catalog row + signed API |
| `run-staging-dev.mjs` | **`PORT` default 3010** | Main-checkout staging Next with `.env.staging.local` |

### Does the gate require two servers?

**With default constants and no parent `BASE_URL`:** **Yes.** Regression defaults to **3000**; signed HTTP probes **3010**. Both must serve the same logical app (staging env) on those ports. This is what 8S validated (both returned HTTP 200 before gate).

**Single main-checkout server (no test bypass, no semantics change):**

| Port | Command | Gate |
|------|---------|------|
| **3010 only** | `PORT=3010 node scripts/run-staging-dev.mjs` | `BASE_URL=http://127.0.0.1:3010 npm run verify:staging-video-security-gate` — regression child picks up `BASE_URL`; HTTP step matches **3010** |
| **3000 only** | `PORT=3000 node scripts/run-staging-dev.mjs` | Regression **passes** by default; **`signed_playback_http` fails** until playback-http script reads a configurable dev base URL (not in this RC) |

**Recommendation:** Document operator runbook: **either** two listeners (3000 + 3010) **or** one listener on **3010** with `BASE_URL=http://127.0.0.1:3010` for the gate command. Future hygiene (optional post-commit): align `verify-staging-video-playback-http.mjs` on `VERIFY_STAGING_DEV_URL` / `PORT` without changing assertions.

---

## 3. Phase 8R.3 orchestrator verification

**File:** `scripts/verify-staging-video-storage-security-gate.mjs`

| Requirement | Status | Evidence |
|-------------|--------|----------|
| Regression child gets correct `BASE_URL` | **PASS** | `playbackRegressionChildEnv()` lines 31–39 |
| No staging `NEXT_PUBLIC_*` leak into regression child | **PASS** | Explicit `delete` of `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` for regression subprocess only; other steps still use `stagingChildEnv()` |
| Bundle scan enabled | **PASS** | No skip flag in `scripts/` (`grep SKIP_BUNDLE` → empty); evidence shows 3 bundle checks **ok** in `tmp-shared-queue-evidence/video-playback-regression.json` |
| Dead skip config removed | **PASS** | `VERIFY_VIDEO_PLAYBACK_SKIP_BUNDLE` no longer set in gate |

**Regression evidence (8S run):** `baseUrl` `http://127.0.0.1:3000`, **14/14** checks passed (9 unit + 3 bundle + queue marker).

---

## 4. Validation results (8S)

### Focused upload / video-security tests

| Command | Result |
|---------|--------|
| `node scripts/verify-video-catalog-migration-static.mjs` | **PASS** (`policies: 6`) |
| `node lib/upload-storage-path-guard.test.mjs` | **PASS** |
| `npx tsx lib/upload-metadata-idempotency.test.mjs` | **PASS** |
| `node lib/upload-metadata-idempotency-video-select.test.mjs` | **PASS** |
| `node lib/require-video-upload-access.test.mjs` | **PASS** |
| `node lib/video-private-bucket-policy.test.mjs` | **PASS** |
| `npx tsx lib/video-playback-access.test.mjs` | **PASS** (use `tsx` — plain `node` cannot resolve `@/` imports in `video-playback-access.ts`) |
| `node lib/video-signed-playback-enablement.test.mjs` | **PASS** |
| `node lib/staging-video-storage-security-gate.test.mjs` | **PASS** |

### Playback regression (14 tests)

```text
BASE_URL=http://127.0.0.1:3000 node scripts/verify-video-playback-regression.mjs
Exit: 0 — passed 14, failed 0
```

### Scoped ESLint

```text
npx eslint lib/canonical-video.ts lib/video-*.ts lib/upload-*.ts lib/staging-video-storage-security-gate.mjs app/api/videos/[id]/playback/route.ts app/api/upload-video/route.ts app/api/video-upload/route.ts
```

| Result | Detail |
|--------|--------|
| **PASS** (no errors) | 2 pre-existing **warnings** in `app/api/video-upload/route.ts` (unused symbols) |

### Full staging security gate

```text
npm run verify:staging-video-security-gate
Exit: 0
```

| Field | Value |
|-------|--------|
| Status | **PASS** |
| `projectRef` | **jzlegcbotqfzevtczwhx** |
| Inventory | 6 objects, 6 purge, 6/6 anon deny |
| Stamp | `2026-12-14T20:35:41.480Z` (`tmp/phase8l-video-storage-security-gate/gate-run.json`) |

All steps: `bucket_inventory_purge_anon_deny`, `policy_unit`, `storage_rls`, `signed_playback_http`, `cdn_cache_probe`, `playback_regression_unit` — **PASS**.

---

## 5. RC isolation integrity (SHA-256)

**Rebuild:** `node tmp/phase8p-rc-isolation/build-isolation-package.mjs` (includes `scripts/run-staging-dev.mjs` in untracked snapshot list).

| Check | Result |
|-------|--------|
| Hash entries in `manifest.json` | **51** |
| Untracked copies | **40** |
| Missing untracked paths | **0** |
| Working-tree vs `fileSha256` mismatches | **0** |
| `files/` copy vs source mismatches | **0** |
| Tracked patch paths | **11** (`patches/video-security-tracked.patch`) |
| Base commit in manifest | `4d47b9d` |

**Recommend omit from git commit:** `tmp/phase8p-rc-isolation/files/`, `patches/`, `manifest.json` (rebuildable locally).

**Optional evidence (owner choice):** `tmp/phase8p-rc-isolation/evidence/phase8g-staging-apply/*.json`, `phase8g-recovered-hotfix-sql.sql`.

---

## 6. Exact commit inventory (authorize staging only)

### Never include

- `.env.staging.local`, `.env.local`, or any credential file
- `tmp/phase8l-video-storage-security-gate/` runtime evidence (regenerable)
- Excluded WIP in §7

### Tracked modifications to stage (12)

```
.gitignore
app/api/upload-video/route.ts
app/api/video-upload/route.ts
app/api/videos/repair-urls/route.ts
app/page.tsx
lib/canonical-video.ts
lib/desktop-video-upload-completion.ts
lib/desktop-video-upload-runner.ts
lib/resolved-account-role.ts
lib/supabase-storage-upload.ts
package.json
tsconfig.json
```

### New files to stage (40 paths from manifest + this doc)

**Runtime / policy / migration**

```
app/api/videos/[id]/playback/route.ts
lib/video-playback-access.ts
lib/video-playback-staging-server.ts
lib/video-signed-playback-client.ts
lib/video-private-bucket-policy.ts
lib/staging-video-storage-security-gate.mjs
lib/upload-metadata-idempotency.ts
lib/upload-storage-path-guard.ts
supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql
```

**Tests**

```
lib/video-playback-access.test.mjs
lib/video-private-bucket-policy.test.mjs
lib/video-signed-playback-enablement.test.mjs
lib/staging-video-storage-security-gate.test.mjs
lib/upload-metadata-idempotency.test.mjs
lib/upload-metadata-idempotency-video-select.test.mjs
lib/upload-storage-path-guard.test.mjs
lib/require-video-upload-access.test.mjs
```

**Scripts**

```
scripts/verify-staging-video-storage-security-gate.mjs
scripts/verify-staging-video-rls-storage.mjs
scripts/verify-staging-video-playback-http.mjs
scripts/verify-staging-storage-cdn-cache-probe.mjs
scripts/phase8k-staging-videos-bucket-cache-audit.mjs
scripts/verify-video-catalog-migration-static.mjs
scripts/run-staging-dev.mjs
scripts/lib/load-mixtape-staging-e2e-credentials.mjs
```

**Docs (`docs/research/phase-8*.md`, 15 files)**

```
phase-8h through phase-8q, phase-8r, phase-8r1, phase-8r2, phase-8r3, phase-8s (this file)
```

**Already tracked at `HEAD` (no `git add` unless modified):** `scripts/verify-video-playback-regression.mjs`.

**`package.json`:** includes `verify:staging-video-security-gate` script (stage with tracked `package.json`).

---

## 7. Explicitly excluded unrelated WIP

### Modified tracked (13) — do not stage

```
app/api/upload-audio/route.ts
components/auth-password-field.tsx
lib/auth-session.ts
lib/desktop-media-queue.ts
lib/founding-access.ts
lib/legal-acceptance-service.ts
lib/server-supabase.ts
lib/song-storage-path.ts
lib/supabase-auth-client.ts
lib/supabase-config.ts
lib/upload-lock-server.ts
next-env.d.ts
scripts/verify-desktop-regression-lock.mjs
```

### Untracked (31) — do not stage

```
components/legal/creator-upload-agreement-acceptance-control.tsx
components/upload/creator-upload-agreement-submit-notice.tsx
components/upload/creator-upload-agreement-upload-error.tsx
components/upload/use-creator-upload-agreement-status.ts
docs/audits/*  (9 audit paths)
lib/approved-founding-creator-capabilities.ts
lib/approved-founding-creator-capabilities.test.mjs
lib/auth-login-credentials.ts
lib/auth-login-credentials.test.mjs
lib/auth-preview-staging-notice.ts
lib/creator-upload-agreement-client.ts
lib/creator-upload-agreement-client.test.mjs
lib/creator-upload-agreement-ui.ts
lib/supabase-auth-client-surface.test.mjs
lib/supabase-config-constants.ts
lib/supabase-preview-staging.test.mjs
lib/supabase-runtime-public-urls.test.mjs
lib/supabase-runtime-target.ts
scripts/compare-staging-direct-auth.mjs
scripts/verify-auth-login-submit.mjs
scripts/verify-staging-browser-login.mjs
scripts/verify-staging-firefox-login.mjs
scripts/verify-staging-runtime-selection.mjs
```

---

## 8. TypeScript (`npx tsc --noEmit`)

| Scope | Result |
|-------|--------|
| **Video / upload RC modules** | **0 errors** (no diagnostics outside `app/page.tsx`) |
| **`app/page.tsx` window `keydown` vs React `KeyboardEvent`** | **4 errors** at lines 6455, 6456, 6466, 6467 — **pre-existing** on `HEAD`; not introduced by video-security hunks |
| **Exit code** | **1** (due to `page.tsx` only) |

---

## 9. Proposed commit message

```
feat(security): private videos signed playback and staging storage guard

Align catalog video playback with authorized signed URLs, empty video_url
persistence on locked Supabase refs, upload idempotency/path guards, and
migration 202612141200 for metadata + videos bucket policies. Includes
staging verification scripts, gate playback-regression orchestrator env
isolation (8R.3), and Phase 8 research record.
```

---

## 10. Owner authorization checklist (post-commit)

1. **Commit** paths in §6 only; confirm **no** env files staged (`git status` must not list `.env.staging.local`).
2. Record **`git rev-parse HEAD`** as release SHA.
3. Rebuild isolation manifest at that SHA: `node tmp/phase8p-rc-isolation/build-isolation-package.mjs`.
4. **Staging gate** (with `.env.staging.local`, ref `jzlegcbotqfzevtczwhx`):
   - Start dev: `PORT=3010 node scripts/run-staging-dev.mjs` **or** dual-port runbook (§2).
   - `BASE_URL=http://127.0.0.1:3010 npm run verify:staging-video-security-gate` if using single server on 3010.
5. **Production:** No migration/deploy until Phase 8N sequence; never apply staging credentials to Production.

---

## 11. Remaining blockers

| Blocker | Severity | Notes |
|---------|----------|--------|
| **No release SHA** | **Release** | Owner must run commit (§9) |
| **4× `page.tsx` tsc errors** | **Low / parallel** | Does not block video RC module compile; fix separately or accept as known debt |
| **Port 3000 vs 3010 operator docs** | **Low** | Gate PASS with two servers; single-server requires `BASE_URL` + **3010** (§2) |
| **Production acceptance** | **Required before launch** | Staging gate PASS does not substitute Production verification (workflow rule) |
| **Phase 9** | — | **Not started** |

---

## 12. Evidence paths

| Path |
|------|
| `docs/research/phase-8s-final-video-security-rc-review.md` (this file) |
| `tmp/phase8p-rc-isolation/manifest.json` |
| `tmp/phase8p-rc-isolation/dependency-manifest.json` |
| `tmp/phase8l-video-storage-security-gate/gate-run.json` |
| `tmp-shared-queue-evidence/video-playback-regression.json` |