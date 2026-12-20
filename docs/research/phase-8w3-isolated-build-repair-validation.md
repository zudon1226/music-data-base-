# Phase 8W.3 — Isolated build repair and Preview-readiness validation

**Date:** 2026-12-14  
**Base commit:** `12f8ed419b814b5c080bda70c5712229ee78f08d`  
**Isolated worktree:** `<scratch>` (detached `12f8ed4`)  
**Preserved evidence worktree:** `<scratch>` (untouched)  
**Status:** Clean-tree **`next build` succeeds** in isolated worktree after 14-file closure + keyboard fix + auth-password repair. **No commit, push, or deploy.**

---

## 1. Main checkout preservation

| Check | Result |
|-------|--------|
| `HEAD` (before/after) | `12f8ed419b814b5c080bda70c5712229ee78f08d` on `main` |
| Phase 8W.3 edits on main | **None** (repair applied only under `<scratch>`) |
| This report | Untracked on main (`docs/research/phase-8w3-isolated-build-repair-validation.md`) |

Main checkout retains unrelated WIP (Phase A1 biometric, Phase 8W/A1 file counts unchanged by this phase). Repair sources were copied **from** main untracked/WIP or **from** W2 evidence worktree, not by mutating main.

---

## 2. Isolated workspace

| Item | Value |
|------|--------|
| Created | `git worktree add <scratch> 12f8ed4` |
| Pre-patch state | Clean `12f8ed4` tree only |
| Staging env | Symlink `.env.staging.local` from main checkout (gitignored; values not recorded) |
| Staging ref check | `STAGING_REF_CHECK=jzlegcbotqfzevtczwhx` (hostname-only validation) |
| `npm ci` | **PASS** with `NODE_ENV=development` (includes TypeScript devDependency) |

---

## 3. Dependency closure (14 files)

Copied from **Phase 8W.2 evidence** worktree `<scratch>` (byte-same as validated 8W.2 run):

| # | Path |
|---|------|
| 1 | `lib/supabase-config-constants.ts` |
| 2 | `lib/supabase-runtime-target.ts` |
| 3 | `lib/supabase-config.ts` |
| 4 | `lib/supabase-auth-client.ts` |
| 5 | `lib/auth-session.ts` |
| 6 | `lib/auth-preview-staging-notice.ts` |
| 7 | `lib/auth-login-credentials.ts` |
| 8 | `lib/approved-founding-creator-capabilities.ts` |
| 9 | `lib/creator-upload-agreement-ui.ts` |
| 10 | `lib/creator-upload-agreement-client.ts` |
| 11 | `components/legal/creator-upload-agreement-acceptance-control.tsx` |
| 12 | `components/upload/creator-upload-agreement-submit-notice.tsx` |
| 13 | `components/upload/creator-upload-agreement-upload-error.tsx` |
| 14 | `components/upload/use-creator-upload-agreement-status.ts` |

**Provenance:** `supabase-config-constants.ts` and `auth-preview-staging-notice.ts` SHA-256 `b26e40415de01f209bba3b1891681f91427eaa3cd60c0d3b245887c3e749ebb9` — matches W2 worktree and parent clone `music-data-base-clone/lib/`. Remaining closure files match W2 copies (validated in 8W.2).

**Import graph (BFS from RC seeds):** **258 reachable modules, 0 unresolved** local/`@/` imports.

---

## 4. Additional repair (not in original 14 — RC consistency)

| Path | Reason |
|------|--------|
| `components/auth-password-field.tsx` | Committed `app/page.tsx` uses `bindMode="uncontrolled"`; RC component lacked that prop → **TS2322** until WIP control is included |
| `app/page.tsx` | `globalThis.KeyboardEvent` on `window` keydown handlers (see §6) |

These are required for a **clean TypeScript build** at `12f8ed4` with the closure; they are not monetization, migration, or preview-flag weakening changes.

---

## 5. Focused unit tests (five + harness)

**Added/copied into isolated worktree (from main untracked WIP, with harness fixes):**

| Test file | Purpose |
|-----------|---------|
| `lib/supabase-preview-staging.test.mjs` | Preview vs production resolver separation (synthetic JWTs) |
| `lib/supabase-auth-client-surface.test.mjs` | Browser auth surface under staging ref |
| `lib/auth-login-credentials.test.mjs` | DOM credential extraction |
| `lib/approved-founding-creator-capabilities.test.mjs` | Founding capability role mapping |
| `lib/creator-upload-agreement-client.test.mjs` | Agreement acceptance detection |

**Test harness (isolated worktree only):**

| File | Role |
|------|------|
| `lib/test-ts-jiti.mjs` | `jiti` + `@/` alias for Node tests without Next bundler |
| `lib/video-signed-playback-enablement-prod-synthetic.test.mjs` | Production-tier **synthetic JWT** branch in separate process env (no Production credentials) |

**Adjusted in WT3 (import graph / env isolation):**

- `lib/upload-storage-path-guard.test.mjs`
- `lib/upload-metadata-idempotency.test.mjs`
- `lib/video-signed-playback-enablement.test.mjs` (staging preview env block; prod branch moved to prod-synthetic file)

**Excluded:** eight unrelated `scripts/verify-staging-*.mjs` from main untracked set.

---

## 6. Keyboard-event TypeScript fix

**File:** `app/page.tsx` (isolated worktree only)

| Location | Change |
|----------|--------|
| ~6450 | `(event: KeyboardEvent)` → `(event: globalThis.KeyboardEvent)` for `window.addEventListener("keydown", onKeyDown)` (playlist dialog) |
| ~6461 | Same for album-details panel handler |

React component handlers elsewhere unchanged.

---

## 7. Validation results

| Step | Command / action | Exit code | Result |
|------|------------------|-----------|--------|
| Import graph | BFS from RC seeds | **0** | **0 unresolved** |
| New + regression unit tests | 12 lib `*.test.mjs` (incl. prod-synthetic) | **0** | **ALL PASS** |
| `tsc --noEmit` | `./node_modules/.bin/tsc --noEmit` + staging env | **0** | **PASS** (0 errors) |
| `next build` | `VERCEL_ENV=preview`, staging env, `NODE_ENV=production` | **0** | **PASS** (Turbopack compile + TS + static generation) |
| ESLint (repair paths) | See **§14** (reconciled 2026-12-14) | **1** | **24 errors** remain, all **pre-existing** on `app/page.tsx` at `12f8ed4`; **8W.3 closure lint-clean** (exit **0** without `app/page.tsx`) |
| Staging live gate | `npm run verify:staging-video-security-gate` | **1** | **FAIL** — Node **v20.20.2** lacks native WebSocket; `@supabase/realtime-js` throws (needs Node ≥22 or `ws` transport). **Not a dependency-closure regression**; static `lib/staging-video-storage-security-gate.test.mjs` **PASS** |

### Test highlights (staging-backed unit)

- `supabase-auth-client-surface`: `projectRef=jzlegcbotqfzevtczwhx`, `browserMode=preview-staging`
- `supabase-preview-staging`: full preview-staging flag pairing tests **PASS**
- Video policy / upload guard / idempotency / signed-playback (staging + synthetic prod) **PASS**

---

## 8. Security / preview–production separation

| Topic | Assessment |
|-------|------------|
| Staging ref lock | Unchanged — `PREVIEW_STAGING_SUPABASE_PROJECT_REF` = `jzlegcbotqfzevtczwhx` |
| Preview flags | Still require paired `MDB_PREVIEW_*` + `NEXT_PUBLIC_MDB_PREVIEW_*` |
| Production tier | `VERCEL_ENV=production` path rejects preview-only flags (covered in `supabase-preview-staging.test.mjs`) |
| Monetization | No changes to beta checkout locks |
| Secrets | No tokens printed; staging verification used hostname ref only |

---

## 9. Isolated worktree changed-file inventory

`git status --short` (24 entries): 8 modified tracked + 16 untracked additions (closure + tests + harness).

`git diff --stat 12f8ed4` on tracked files:

```
 app/page.tsx                                  |   4 +-
 components/auth-password-field.tsx            |  68 ++--
 lib/auth-session.ts                           |  11 +-
 lib/supabase-auth-client.ts                   |  91 +++--
 lib/supabase-config.ts                        | 470 ++++++++++++++++++++++++--
 lib/upload-metadata-idempotency.test.mjs      |   7 +-
 lib/upload-storage-path-guard.test.mjs        |  13 +-
 lib/video-signed-playback-enablement.test.mjs |  61 +---
```

Untracked closure/tests listed in §3–§5.

---

## 10. Vercel project roles (read-only)

| GitHub status context | Evidence | Inferred role |
|----------------------|----------|----------------|
| **Vercel – music-data-base** | GitHub deployment env `Production – music-data-base` for `12f8ed4` | **Production-linked** |
| **Vercel – music-data-base-ludd** | `Production – music-data-base-ludd` | **Production-linked** (second Production project) |
| **Vercel – music-data-base-pwa-clean-git-baseline-recovered** | Failed check; no matching Production deployment row in sampled API | **Unconfirmed** (experimental/PWA baseline) |

**Why `main` push triggers Production-linked builds:** Multiple Vercel projects are **Git-integrated to the same repository**; Vercel’s default Production Branch is typically `main` per project, so one push enqueues a **Production** deployment in each linked project unless branch/filter rules differ (dashboard not inspected).

**Uncertainty:** Which project owns `www.digitalmusicdatabase.com`; whether the third project is Preview-only.

---

## 11. Unresolved blockers / follow-ups

| Item | Severity | Notes |
|------|----------|-------|
| Live staging gate on Node 20 | Medium | Use Node ≥22 (per `package.json` engines) or add `ws` to gate script transport — for owner CI/dev, not closure code |
| ESLint full repair-path pass | Low | Requires separate `app/page.tsx` effect refactors (24 legacy `react-hooks/set-state-in-effect` errors at `12f8ed4`); **not introduced by 8W.3** |
| Promote WT3 patch to main | Process | Authorized commit sequence from 8W.2 §9 + 8W.3 additions (keyboard, auth-password-field, tests, harness) |
| W2 evidence | Info | Keep `<scratch>` until commit lands |

---

## 12. Recommended commit sequence (not executed)

1. **Dependency closure** — 14 files (§3).  
2. **RC UI/auth typing** — `components/auth-password-field.tsx`, `app/page.tsx` keyboard fix (§4, §6).  
3. **Tests** — five unit files + `lib/test-ts-jiti.mjs` + prod-synthetic playback helper test + upload test jiti updates.  
4. **Docs** — `phase-8w2` + `phase-8w3` research artifacts.

**Preview readiness:** Isolated **`next build` PASS** with staging Preview env and ref `jzlegcbotqfzevtczwhx`. Live staging storage gate should be re-run on **Node 22+** after deploy authorization.

---

## 13. Completion statement

Phase 8W.3 **completion criteria met** for isolated clean-tree build: **import closure**, **TypeScript**, **focused tests**, and **`next build`** succeed in `<scratch>` without modifying main-checkout application sources. Main-checkout WIP preserved. Ready for **separate commit authorization**.

---

## 14. ESLint reconciliation (2026-12-14)

### 14.1 Preserved state (WT3 only)

| Item | Value |
|------|--------|
| Worktree | `<scratch>` |
| `HEAD` | `12f8ed419b814b5c080bda70c5712229ee78f08d` (detached) |
| Main checkout | **Not modified** for ESLint work (doc update only on main) |
| Baseline worktree (read-only) | `<scratch>` at clean `12f8ed4` |
| Evidence preserved | W2, WT3 prior logs, Phase A1 main WIP unchanged |

### 14.2 Masked exit code (invalid evidence)

Earlier agent run:

```bash
npx eslint <repair paths> 2>&1 | tail -15
echo ESLINT_EXIT=$?
```

Reported **`ESLINT_EXIT=0`** while ESLint printed **`✖ 100 problems (25 errors, 75 warnings)`**. **Root cause:** the pipeline exit status is **`tail`’s** (always 0 on success), not ESLint’s. **Do not treat that as lint pass.**

### 14.3 Genuine ESLint command (complete repair-path list)

Same 16 paths as §3 + §4:

```bash
npx eslint \
  lib/supabase-config-constants.ts lib/supabase-runtime-target.ts lib/supabase-config.ts \
  lib/supabase-auth-client.ts lib/auth-session.ts lib/auth-preview-staging-notice.ts \
  lib/auth-login-credentials.ts lib/approved-founding-creator-capabilities.ts \
  lib/creator-upload-agreement-ui.ts lib/creator-upload-agreement-client.ts \
  components/legal/creator-upload-agreement-acceptance-control.tsx \
  components/upload/creator-upload-agreement-submit-notice.tsx \
  components/upload/creator-upload-agreement-upload-error.tsx \
  components/upload/use-creator-upload-agreement-status.ts \
  components/auth-password-field.tsx app/page.tsx \
  > <scratch> 2>&1
eslint_status=$?
```

| Run | Log | Exit | Totals |
|-----|-----|------|--------|
| Before hook fix | `<scratch>` | **1** | 100 problems (**25** errors, **75** warnings) |
| After hook fix | `<scratch>` | **1** | 99 problems (**24** errors, **75** warnings) |

**Findings by file (before fix):**

| File | Errors | Warnings | Classification |
|------|--------|----------|----------------|
| `app/page.tsx` | 24 | 75 | **Pre-existing at `12f8ed4`** (`react-hooks/set-state-in-effect`) |
| `components/upload/use-creator-upload-agreement-status.ts` | 1 | 0 | **Introduced by 8W.3 repair** (same rule; `void reload()` in `useEffect`) |
| All other repair paths | 0 | 0 | Clean |

**Baseline comparison (read-only at `12f8ed4`):**

| Target | Log | Exit | Totals |
|--------|-----|------|--------|
| `app/page.tsx` only | `<scratch>` | **1** | 99 problems (**24** errors, **75** warnings) — matches post-fix full repair minus hook |
| `lib/auth-session.ts`, `lib/supabase-auth-client.ts`, `lib/supabase-config.ts`, `components/auth-password-field.tsx` | `<scratch>` | **0** | No findings at RC |
| Closure paths **without** `app/page.tsx` (WT3 after fix) | `<scratch>` | **0** | **8W.3 closure lint-clean** |

**Phase A1:** No A1 biometric code in WT3; **no findings attributed to A1** in this worktree.

**Unrelated legacy:** All 75 warnings and 24 remaining errors are on committed `app/page.tsx` at `12f8ed4` (`@typescript-eslint/no-unused-vars` warnings + effect rule errors). Out of scope for 8W.3 repair.

### 14.4 Fix applied (8W.3 scope only)

| File | Change |
|------|--------|
| `components/upload/use-creator-upload-agreement-status.ts` | **Root cause:** `reload()` called synchronously from `useEffect`, which immediately called `setState`. **Fix:** reset `ready`/`accepted` during render when `userId`/`shouldFetch` changes (React adjustment pattern); fetch in `useEffect` with **async-only** `setState`; manual `reload()` bumps a `fetchEpoch` to re-run fetch without invoking `reload` from the effect body. **Behavior preserved:** `submitBlocked`, `submitBlockedPending`, and `onAccepted → reload()` contract unchanged. |

No ESLint config changes, no rule disables, no monetization or unrelated WIP edits.

### 14.5 Post-fix verification

| Step | Command | Exit | Result |
|------|---------|------|--------|
| Hook ESLint | `npx eslint components/upload/use-creator-upload-agreement-status.ts` | **0** | PASS |
| Full repair ESLint | §14.3 command | **1** | **24** legacy `app/page.tsx` errors only |
| Closure-only ESLint | 15 paths excluding `app/page.tsx` | **0** | PASS |
| Five unit tests | `node lib/*.test.mjs` (§5 set) | **0** | ALL PASS |
| TypeScript | `./node_modules/.bin/tsc --noEmit` (staging env) | **0** | PASS |
| `next build` | `VERCEL_ENV=preview`, staging env | **0** | PASS (`<scratch>`) |

### 14.6 Accurate lint status summary

| Scope | ESLint exit | Action for commit prep |
|-------|-------------|-------------------------|
| **8W.3 closure + auth-password repair** | **0** | Safe to treat as lint-clean for promotion |
| **Full repair path incl. `app/page.tsx`** | **1** | Expect **1** until legacy `app/page.tsx` effects are refactored in a dedicated change (not required for closure correctness; `next build` already passes) |

Logs: `<scratch>`, `…-wt3-final.log`, `…-baseline-page.log`, `…-closure-only.log`, `…-hook-fix.log`.