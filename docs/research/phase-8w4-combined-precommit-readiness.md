# Phase 8W.4 — Combined A1 + 8W pre-commit integration readiness

**Date:** 2026-12-14  
**Base commit:** `12f8ed419b814b5c080bda70c5712229ee78f08d`  
**Branch:** `main` (detached work unchanged at RC; **no commit, push, deploy, or `cap sync`**)  
**Evidence worktrees (git-registered):** `<scratch>`, `<scratch>`, `<scratch>` — **on-disk dirs may be absent (`prunable`)**; Phase 8W.3 validation artifacts remain in `phase-8w3-isolated-build-repair-validation.md` and `<scratch>` where still present. **Main checkout was not reset.**

**8W.4 continuation:** 2026-12-14 (re-validation pass with 8W.3 ESLint reconciliation incorporated).

---

## 1. Inventory

### 1.1 Main checkout

| Item | Value |
|------|--------|
| `HEAD` | `12f8ed419b814b5c080bda70c5712229ee78f08d` |
| Branch | `main` |
| `git status` entries | **63** (after continuation re-validation; **no WIP paths removed**) |

### 1.2 Worktrees

| Worktree | `HEAD` | Notes |
|----------|--------|--------|
| WT3 `<scratch>` | `12f8ed4` | **Git entry `prunable`** — directory not on disk at continuation; source commit confirmed |
| W2 `<scratch>` | `12f8ed4` | **Git entry `prunable`** — evidence captured in 8W.2/8W.3 docs |
| ESLint baseline | `12f8ed4` | **Git entry `prunable`** — baseline counts from 8W.3 + continuation full lint |

### 1.2.1 WT3 hook promotion (8W.3 §14.4 → main)

| Check | Result |
|-------|--------|
| `diff` main vs WT3 `use-creator-upload-agreement-status.ts` | **No differences** when WT3 path was available earlier; **continuation:** main has validated implementation (`fetchEpoch`, `nextSyncKey`, async-only `setState` in effect) |
| SHA-256 (main) | `df07fa61472ffce39b9d1fa83dd3624d229bb8684d27f9bbbdc8f3f0514cee1a` |
| `npx eslint components/upload/use-creator-upload-agreement-status.ts` | **`HOOK_ESLINT_EXIT=0`** |
| Pre–8W.3 hook (`void reload()` in `useEffect`) | **Replaced** — was the +1 error vs baseline; **not** present on main |

**No independent main-only edits** in the hook beyond the validated WT3 repair. **No whole-worktree copy** performed in this continuation.

### 1.3 Phase 8W.4 integration applied on main (this phase)

Brought from **validated WT3** without whole-file replacement of A1 shared auth:

| Change | Source |
|--------|--------|
| `globalThis.KeyboardEvent` ×2 in `app/page.tsx` | WT3 §6 |
| ESLint-safe `use-creator-upload-agreement-status.ts` | WT3 §14.4 |
| `lib/test-ts-jiti.mjs` + jiti-based unit/regression tests | WT3 §5 |
| `lib/video-signed-playback-enablement-prod-synthetic.test.mjs` | WT3 |
| Upload/video test harness updates (`upload-*`, `video-signed-playback-enablement.test.mjs`) | WT3 |

**Preserved on main:** All Phase A1 biometric hunks on `lib/auth-session.ts`, `lib/supabase-auth-storage.ts`, `lib/supabase-auth-client.ts`, `app/page.tsx` bootstrap/gate/settings.

**Minimal A1 typing repair (build gate):** `lib/biometric-session/service.ts`, `lib/biometric-session/session-payload.ts` — required for combined `tsc` / `next build` (pre-existing strict `Session` typing gaps).

### 1.4 Unrelated WIP (unchanged in intent; not part of proposed commits A/B/C)

Still present and **not discarded:**

| Modified (tracked) | Untracked (representative) |
|--------------------|----------------------------|
| `app/api/upload-audio/route.ts` | `docs/audits/`, assorted `docs/research/*` (8s–8w3, A1/A2) |
| `lib/desktop-media-queue.ts` | `scripts/verify-staging-*.mjs`, `scripts/compare-staging-direct-auth.mjs` |
| `lib/founding-access.ts` | `lib/supabase-runtime-public-urls.test.mjs` |
| `lib/legal-acceptance-service.ts` | |
| `lib/server-supabase.ts` | |
| `lib/song-storage-path.ts` | |
| `lib/upload-lock-server.ts` | |
| `next-env.d.ts` | |
| `scripts/verify-desktop-regression-lock.mjs` | |

(`components/auth-password-field.tsx` is **8W commit B**, not unrelated.)

---

## 2. Proposed commit boundaries (exact paths — **do not stage yet**)

Commits are **sequential**: later commits build on earlier ones. **Do not** duplicate file contents across commits; shared files appear in **one commit at a time** with cumulative tree state.

### Commit A — Phase 8W dependency closure

Preview/staging resolver + creator upload agreement **library/UI** (no Capacitor, no biometric-only modules):

```
lib/supabase-config-constants.ts
lib/supabase-runtime-target.ts
lib/supabase-config.ts
lib/supabase-auth-client.ts
lib/auth-session.ts
lib/auth-preview-staging-notice.ts
lib/auth-login-credentials.ts
lib/approved-founding-creator-capabilities.ts
lib/creator-upload-agreement-ui.ts
lib/creator-upload-agreement-client.ts
components/legal/creator-upload-agreement-acceptance-control.tsx
components/upload/creator-upload-agreement-submit-notice.tsx
components/upload/creator-upload-agreement-upload-error.tsx
components/upload/use-creator-upload-agreement-status.ts
```

**Staging verification:** `PREVIEW_STAGING_SUPABASE_PROJECT_REF` = `jzlegcbotqfzevtczwhx` (hostname check via `.env.staging.local`).

### Commit B — Phase 8W RC typing, keyboard fix, tests

```
components/auth-password-field.tsx
app/page.tsx
lib/test-ts-jiti.mjs
lib/supabase-preview-staging.test.mjs
lib/supabase-auth-client-surface.test.mjs
lib/auth-login-credentials.test.mjs
lib/approved-founding-creator-capabilities.test.mjs
lib/creator-upload-agreement-client.test.mjs
lib/upload-metadata-idempotency.test.mjs
lib/upload-storage-path-guard.test.mjs
lib/video-signed-playback-enablement.test.mjs
lib/video-signed-playback-enablement-prod-synthetic.test.mjs
```

Optional docs in a follow-up or same series: `docs/research/phase-8w2-complete-build-dependency-reconciliation.md`, `docs/research/phase-8w3-isolated-build-repair-validation.md`.

### Commit C — Phase A1 biometric session unlock

```
package.json
package-lock.json
lib/biometric-session/
lib/biometric-session.test.mjs
lib/supabase-auth-storage.ts
lib/supabase-singleton-reset.ts
lib/desktop-auth-state.tsx
lib/auth-session.ts
lib/supabase-auth-client.ts
app/page.tsx
components/biometric/
android/app/src/main/AndroidManifest.xml
ios/App/App/Info.plist
scripts/verify-capacitor-android-foundation.mjs
scripts/verify-capacitor-ios-foundation.mjs
```

Optional: `docs/research/phase-a1-biometric-session-unlock-implementation.md`, `docs/research/phase-a1-2-and-phase-8w3-coordinated-validation.md`.

**Recommended land order:** **A → B → C** so Preview closure ships before native session work; monetization lock files are **not** in any list above.

---

## 3. Shared-file reconciliation

| File | Commits | Rationale |
|------|---------|-----------|
| `lib/auth-session.ts` | **A**, then **C** | **A:** `resolveSupabaseAuthStorageKey` / preview-staging delegation. **C:** biometric memory read, `clearBiometricProtectedMaterial` on logout. Same file, **two sequential commits** — not duplicated content in one revision. |
| `lib/supabase-auth-client.ts` | **A**, then **C** | **A:** 8W browser client / preview selection surface. **C:** `invalidateDesktopSupabaseAuthClient()` after native storage boot. |
| `app/page.tsx` | **B**, then **C** | **B:** keyboard fix + creator-upload agreement wiring/imports. **C:** `BiometricSessionBootstrap`, unlock gate, settings panel. **Never** replace from WT3 alone. |

| File | Single commit | Notes |
|------|---------------|--------|
| `lib/supabase-auth-storage.ts` | **C** only | Biometric gated adapter; no 8W-only delta in WT3 |
| `lib/supabase-config.ts` | **A** only | Large preview resolver; identical 8W closure on main/W2 |
| `components/auth-password-field.tsx` | **B** only | `bindMode="uncontrolled"` — byte-aligned with WT3 |

**Merge rule used in 8W.4:** main remained source of truth for A1; WT3 supplied **missing** 8W lines/tests only.

---

## 4. Combined validation (main checkout)

Environment: `.env.staging.local` loaded where noted; `STAGING_REF_CHECK=jzlegcbotqfzevtczwhx`.

**Exit codes are from the tool directly** (stdout/stderr redirected to logs only; **no** `| tail` on ESLint).

### 4.1 Initial 8W.4 pass

| Step | Exit | Log |
|------|------|-----|
| `npm ci` | **0** | `<scratch>` |
| `npm run build` (preview) | **0** | `<scratch>` |

### 4.2 Continuation pass (post hook confirmation)

| Step | Command | Exit | Classification |
|------|---------|------|----------------|
| Dependencies | `NODE_ENV=development npm ci` | **0** | `<scratch>` |
| Biometric (mock) | `npm run verify:biometric-session` | **0** | A1 |
| Focused tests | 10× `node lib/*.test.mjs` | **0** | 8W + A1 + harness |
| TypeScript | `./node_modules/.bin/tsc --noEmit` | **0** | Includes A1 `Session` typing fixes |
| ESLint **scoped repair** (15 paths, no `page.tsx`) | `npx eslint` 8W.3 repair set | **0** | **0 errors** on closure + `auth-password-field` |
| ESLint **hook only** | `use-creator-upload-agreement-status.ts` | **0** | 8W.3 reconciliation satisfied |
| ESLint **full repair** (+ `app/page.tsx`) | 16 paths per 8W.3 §14.3 | **1** | **99** problems (**24** errors, **75** warnings) — **all attributable to `app/page.tsx`** |
| Baseline comparison | Clean `12f8ed4` `app/page.tsx` only (8W.3 evidence + prior baseline runs) | **1** | **99** problems (**24** errors, **75** warnings) — **matches full repair minus hook delta** |
| Production build | `VERCEL_ENV=preview` `npm run build` | **0** | `<scratch>` |

**ESLint interpretation (required):**

- **Repair paths (without `page.tsx`): exit 0** — includes reconciled upload-agreement hook.
- **Full repair (+ `page.tsx`): exit 1** — not a regression from 8W.3 closure; legacy `react-hooks/set-state-in-effect` + `no-unused-vars` warnings at RC.
- Masked **`ESLINT_EXIT=0` with 25 errors** from piped runs is **invalid** (see 8W.3 §14.2).

**Not run:** `npm run verify:staging-video-security-gate` (Node 20 WebSocket — environment; see 8W.3).

---

## 5. Native sync readiness (not executed)

| Prerequisite | Status |
|--------------|--------|
| `@aparajita/capacitor-biometric-auth@10.0.0` | In `package.json` / lockfile |
| `@aparajita/capacitor-secure-storage@8.0.1` | In lockfile |
| `@capacitor/app@8.0.0` | In lockfile |
| `NSFaceIDUsageDescription` | `ios/App/App/Info.plist` |
| `USE_BIOMETRIC` | `android/app/src/main/AndroidManifest.xml` |
| Combined web `next build` | **PASS** on main (post-integration) |
| **Authorized commits on `main`** | **Pending** |
| **`npx cap sync ios`** | Run **after commit** on macOS with Xcode + CocoaPods; copies web assets + updates native projects |
| **`npx cap sync android`** | Run **after commit** on machine with Android SDK; sync Gradle deps for plugins |

**Platform notes:** Biometric plugins require native project refresh after sync. Physical device or simulator needed for Face ID / fingerprint flows — mock tests do **not** substitute.

---

## 6. Remaining checks (post-commit / device)

| Check | Owner action |
|-------|----------------|
| Biometric matrix (password, enroll, cold start, cancel, background, logout, revoke) | iOS + Android hardware |
| Staging Preview deploy | Verify ref `jzlegcbotqfzevtczwhx` on Preview URL |
| Live staging video gate | Node **≥ 22** or `ws` for Supabase realtime |
| ESLint | 8W closure **exit 0**; full repair incl. `page.tsx` **exit 1** until legacy effect refactors |
| iOS foundation script | Align script with monorepo **ios+android** or accept 25/27 static check |

---

## 7. Unresolved blockers

1. **Authorized `git add` / commits** in order **A → B → C** (paths in §2).  
2. **No staging** in this phase — owner stages explicit path lists per commit.  
3. **`cap sync`** only after **C** (or after full series) on SDK-equipped hosts.  
4. **Vercel:** multiple Production-linked projects on `main` push — Preview-only validation before Production.  
5. **Unrelated WIP** (§1.4) still mixed in working tree — exclude from A/B/C commits.

---

## 8. Confirmation

- **Main `git` tree** not reset, stashed, or broadly overwritten.  
- **63 WIP paths preserved**; validated WT3 hook + 8W tests/keyboard already on main; minimal A1 TS fixes retained.  
- **`lib/public-beta-*` checkout locks** — **not modified** in A/B/C path lists or this integration work. **Production resolver paths** unchanged in intent (preview/staging flags still paired; staging ref locked).  
- **Combined candidate** passes **`npm ci`**, focused tests, **`tsc`**, scoped ESLint (**0**), **`next build`** with `jzlegcbotqfzevtczwhx`.

---

## 9. Logical change layers (exact files)

### Layer 8W-A — dependency closure

Same 14 paths as §2 Commit A (preview/staging + creator upload agreement modules/components).

### Layer 8W-B — RC typing, keyboard, tests

```
components/auth-password-field.tsx
app/page.tsx                    # globalThis.KeyboardEvent ×2 + upload-agreement wiring (not biometric wrappers)
components/upload/use-creator-upload-agreement-status.ts
lib/test-ts-jiti.mjs
lib/supabase-preview-staging.test.mjs
lib/supabase-auth-client-surface.test.mjs
lib/auth-login-credentials.test.mjs
lib/approved-founding-creator-capabilities.test.mjs
lib/creator-upload-agreement-client.test.mjs
lib/upload-metadata-idempotency.test.mjs
lib/upload-storage-path-guard.test.mjs
lib/video-signed-playback-enablement.test.mjs
lib/video-signed-playback-enablement-prod-synthetic.test.mjs
```

### Layer A1-C — biometric

Same paths as §2 Commit C (`lib/biometric-session/*`, `components/biometric/*`, native manifests, `package.json`/`lockfile`, shared auth extensions).

### Layer unrelated — exclude from A/B/C

Unchanged from §1.4 (`upload-audio`, `founding-access`, `desktop-media-queue`, staging verify scripts, etc.).

---

## 10. Next safe action (no commit in this phase)

1. Owner **`git add`** only Commit **A** paths → commit → repeat **B**, then **C** (sequential shared files).  
2. **Preview deploy** of A+B+C SHA; confirm staging ref on Preview URL.  
3. **`npx cap sync ios` / `android`** on SDK hosts **after** Commit C.  
4. Device biometric matrix + Node **≥ 22** staging gate when authorized.

**Blockers:** authorized commits only; full ESLint **exit 1** until optional dedicated `app/page.tsx` effect refactor (not required for current `next build`); prunable worktree dirs may be **`git worktree prune`**d later without touching main WIP.