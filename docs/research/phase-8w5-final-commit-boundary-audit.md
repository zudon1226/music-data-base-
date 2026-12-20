# Phase 8W.5 — Final commit-boundary audit (no commits)

**Date:** 2026-12-14  
**Branch:** `main` @ `12f8ed419b814b5c080bda70c5712229ee78f08d`  
**Upstream:** `origin/main` (same SHA)  
**`git status --short` entries:** **64** (prior **63** + `scripts/verify-capacitor-ios-foundation.test.mjs`; **no paths removed**)  
**Worktrees (git-registered, `prunable` on disk):** W2, WT3, ESLint baseline @ `12f8ed4`  
**No stage, commit, push, deploy, Production access, migration, CDN purge, or `cap sync`.**

---

## 1. Inventory and preservation

### 1.1 Complete working tree (`git status --short`)

**Modified (tracked):**  
`android/app/src/main/AndroidManifest.xml`, `app/api/upload-audio/route.ts`, `app/page.tsx`, `components/auth-password-field.tsx`, `ios/App/App/Info.plist`, `lib/auth-session.ts`, `lib/desktop-auth-state.tsx`, `lib/desktop-media-queue.ts`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/server-supabase.ts`, `lib/song-storage-path.ts`, `lib/supabase-auth-client.ts`, `lib/supabase-auth-storage.ts`, `lib/supabase-config.ts`, `lib/upload-lock-server.ts`, `lib/upload-metadata-idempotency.test.mjs`, `lib/upload-storage-path-guard.test.mjs`, `lib/video-signed-playback-enablement.test.mjs`, `package-lock.json`, `package.json`, `scripts/verify-capacitor-android-foundation.mjs`, `scripts/verify-capacitor-ios-foundation.mjs`, `scripts/verify-desktop-regression-lock.mjs`

**Untracked:**  
`components/biometric/`, `components/legal/creator-upload-agreement-acceptance-control.tsx`, `components/upload/`, `docs/audits/`, `docs/research/*` (including this file), `lib/approved-founding-creator-capabilities.*`, `lib/auth-login-credentials.*`, `lib/auth-preview-staging-notice.ts`, `lib/biometric-session/`, `lib/biometric-session.test.mjs`, `lib/creator-upload-agreement-*`, `lib/supabase-auth-client-surface.test.mjs`, `lib/supabase-config-constants.ts`, `lib/supabase-preview-staging.test.mjs`, `lib/supabase-runtime-*`, `lib/supabase-singleton-reset.ts`, `lib/test-ts-jiti.mjs`, `lib/video-signed-playback-enablement-prod-synthetic.test.mjs`, `scripts/compare-staging-direct-auth.mjs`, `scripts/verify-auth-login-submit.mjs`, `scripts/verify-staging-*.mjs`, `scripts/verify-capacitor-ios-foundation.test.mjs`

### 1.2 Production and monetization

| Check | Result |
|-------|--------|
| `git diff HEAD` on `lib/public-beta-subscription-checkout.ts`, `lib/public-beta-ringtone-purchase.ts`, `lib/public-beta-sponsor-checkout.ts` | **Empty** — locks unchanged |
| `lib/stripe-connect.ts` / payout paths | **Not in status** |
| `lib/supabase-config.ts` WIP | Preview/staging **separation** only; production tier guards covered by `lib/supabase-preview-staging.test.mjs` |

Verifier scripts still **read** lock env strings from `public-beta-*` files; they do not modify them.

---

## 2. Commit boundary audit

### Commit A — 8W dependency closure (14 modules)

**Exact paths (all required for RC import closure @ `12f8ed4`; none are A1-only):**

```
lib/supabase-config-constants.ts
lib/supabase-runtime-target.ts
lib/supabase-config.ts
lib/auth-preview-staging-notice.ts
lib/auth-login-credentials.ts
lib/approved-founding-creator-capabilities.ts
lib/creator-upload-agreement-ui.ts
lib/creator-upload-agreement-client.ts
components/legal/creator-upload-agreement-acceptance-control.tsx
components/upload/creator-upload-agreement-submit-notice.tsx
components/upload/creator-upload-agreement-upload-error.tsx
components/upload/use-creator-upload-agreement-status.ts
lib/auth-session.ts                    # partial — see §3
lib/supabase-auth-client.ts            # partial — see §3
```

**Excluded from A:** `lib/biometric-session/*`, `lib/supabase-auth-storage.ts`, `components/biometric/*`, `package.json` Capacitor/biometric deps, test harness (`lib/test-ts-jiti.mjs`, `*.test.mjs`), unrelated WIP.

**Note:** `app/page.tsx` @ `HEAD` already imports creator-upload agreement modules; missing closure files caused build failure — **no additional page hunks required in A** for upload wiring.

---

### Commit B — RC typing, keyboard fix, test harness

**Exact paths:**

```
components/auth-password-field.tsx
app/page.tsx                           # partial — keyboard only; see §3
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

**`app/page.tsx` audit (`git diff HEAD`):** **Only** these WIP hunks exist:

| Hunk | Layer | Lines (approx.) |
|------|-------|------------------|
| `globalThis.KeyboardEvent` ×2 | **B** | playlist + album Escape handlers |
| `BiometricSessionBootstrap` / `BiometricUnlockGate` / imports | **C** — **must not** land in B | default export wrapper |
| `BiometricSessionSettingsPanel` in profile | **C** | profile section |

**Conclusion:** Stage **B** with `git add -p app/page.tsx` and select **only** the two keyboard hunks. **No unrelated page edits** in current diff.

---

### Commit C — Phase A1 biometric + native + verification

**Exact paths:**

```
package.json
package-lock.json
lib/biometric-session/
lib/biometric-session.test.mjs
lib/supabase-auth-storage.ts
lib/supabase-singleton-reset.ts
lib/desktop-auth-state.tsx
lib/auth-session.ts                    # remaining hunks — see §3
lib/supabase-auth-client.ts            # remaining hunks — see §3
app/page.tsx                           # biometric hunks — see §3
components/biometric/
android/app/src/main/AndroidManifest.xml
ios/App/App/Info.plist
scripts/verify-capacitor-android-foundation.mjs
scripts/verify-capacitor-ios-foundation.mjs
scripts/verify-capacitor-ios-foundation.test.mjs
```

**Minimal Session typing fixes (include in C):**

- `lib/biometric-session/service.ts` — narrow parsed session before `buildSessionPayload`
- `lib/biometric-session/session-payload.ts` — add `expires_in` to `payloadToSupabaseSession`

**Optional docs (not required for build):** `docs/research/phase-a1-biometric-session-unlock-implementation.md`, coordinated validation reports.

---

### 2.1 Paths that must **not** appear in A/B/C

| Path | Reason |
|------|--------|
| `app/api/upload-audio/route.ts` | Unrelated WIP |
| `lib/desktop-media-queue.ts` | Unrelated WIP |
| `lib/founding-access.ts` | Unrelated WIP |
| `lib/legal-acceptance-service.ts` | Unrelated WIP |
| `lib/server-supabase.ts` | Unrelated WIP |
| `lib/song-storage-path.ts` | Unrelated WIP |
| `lib/upload-lock-server.ts` | Unrelated WIP |
| `next-env.d.ts` | Tooling |
| `scripts/verify-desktop-regression-lock.mjs` | Unrelated WIP |
| `scripts/verify-staging-*.mjs`, `scripts/compare-staging-direct-auth.mjs` | Staging experiments |
| `lib/supabase-runtime-public-urls.test.mjs` | Outside focused closure harness |
| `docs/research/*` | Evidence only |

---

## 3. Shared-file hunk allocation and sequencing

**Order: A → B → C** (each commit leaves a consistent tree).

| File | Commit A (8W hunks) | Commit B | Commit C (A1 hunks) |
|------|---------------------|----------|---------------------|
| `lib/auth-session.ts` | `resolveSupabaseAuthStorageKey` → `supabase-config`; remove hard-coded production ref constant | — | `biometric-session/service` imports; memory store read/clear; `clearBiometricProtectedMaterial` on logout |
| `lib/supabase-auth-client.ts` | `resolveBrowserSupabaseProjectSelection`, preview-staging client selection, server stub alignment | — | `invalidateDesktopSupabaseAuthClient()` |
| `lib/supabase-auth-storage.ts` | — (not in 8W closure file set) | — | **Entire file** — biometric gated adapter + boot |
| `app/page.tsx` | — (upload imports already @ `HEAD`) | **Only** `globalThis.KeyboardEvent` ×2 | Biometric imports, bootstrap wrapper, unlock gate, settings panel |

**Staging mechanism:** `git add -p` on the three shared tracked files for A and C; **`git add -p app/page.tsx`** for B then C. **Do not** `git add app/page.tsx` whole until hunks are correctly split (or use separate indexed commits with patch files).

**No duplicate hunks:** Each logical change appears in **one** commit; later commits add on top.

---

## 4. iOS verifier diagnosis and fix

### 4.1 Root cause

`scripts/verify-capacitor-ios-foundation.mjs` encoded an **iOS-only scaffold** assumption:

| Check (before) | Expected | This repo |
|----------------|----------|-----------|
| `No Capacitor android package` | no `@capacitor/android` in `package.json` | **Has** `@capacitor/android@8.5.2` |
| `android folder absent` | no `android/` directory | **Has** `android/` |

Android verifier **already** expects dual platform (`ios package preserved`, `ios folder preserved`).

### 4.2 Minimal fix (script-only, 8W.5)

- `No Capacitor android package` → **`Capacitor android package preserved`**
- `android folder absent` → **`android folder preserved`**

**No** Android files or native project configuration removed.

### 4.3 Focused test

`scripts/verify-capacitor-ios-foundation.test.mjs` — asserts script text includes dual-platform checks and omits obsolete assertions.

### 4.4 Rerun

| Command | Exit |
|---------|------|
| `npm run verify:capacitor-android` | **0** (26/26) |
| `npm run verify:capacitor-ios` | **0** (27/27) — was **1** (25/27) before fix |
| `node scripts/verify-capacitor-ios-foundation.test.mjs` | **0** |

**Commit layer:** script fix + test belong in **Commit C** with other `verify-capacitor-*` script changes.

---

## 5. Final validation (actual exit codes)

`STAGING_REF_CHECK=jzlegcbotqfzevtczwhx` (from `.env.staging.local` hostname).  
Preview build: `VERCEL_ENV=preview`, staging env loaded.

| Step | Exit | Notes |
|------|------|--------|
| `npm run verify:biometric-session` | **0** | Mock native port |
| 10 focused `node lib/*.test.mjs` | **0** | 8W + A1 + video harness |
| `./node_modules/.bin/tsc --noEmit` | **0** | Includes A1 Session typing fixes |
| ESLint 15 repair paths (no `page.tsx`) | **0** | 8W closure + hook + auth-password |
| ESLint 16 paths + `page.tsx` | **1** | **99** = **24** errors + **75** warnings — **baseline** `app/page.tsx` @ `12f8ed4` only; **0** new closure errors |
| `npm run build` | **0** | Combined A1+8W candidate |
| `npm run verify:capacitor-android` | **0** | |
| `npm run verify:capacitor-ios` | **0** | After dual-platform script fix |

Logs: `<scratch>` (biometric, tsc, eslint-scoped/full, build).

---

## 6. Overlap / absorption risk summary

| Risk | Mitigation |
|------|------------|
| Unrelated WIP swept into A/B/C | §2.1 exclusion list; status paths unchanged |
| `app/page.tsx` absorbs biometric in commit B | **Split hunks** — B = keyboard only (§2) |
| Shared auth files omit or duplicate layers | **A then C** with `git add -p` (§3) |
| `package.json` mixes unrelated deps | Only biometric/Capacitor lines in **C**; verify with `git diff -p package.json` before stage |
| Production monetization | **No** `public-beta-*` diffs |

---

## 7. Authorization boundary — next action

1. **Commit A** — stage §2 closure paths + **partial** `auth-session.ts` / `supabase-auth-client.ts`.  
2. **Commit B** — stage harness tests + `auth-password-field.tsx` + **keyboard-only** `page.tsx` hunks.  
3. **Commit C** — stage remaining biometric/native/package/shared-auth hunks + verifier scripts + iOS script test.  
4. Preview deploy + device matrix; **`npx cap sync`** after **C** on SDK hosts.

**Stopped here:** no `git add`, commit, push, deploy, or Production mutation performed in Phase 8W.5.