# Phase A1.1 + Phase 8W.3 — Coordinated validation

**Date:** 2026-12-14  
**Base commit:** `12f8ed419b814b5c080bda70c5712229ee78f08d`  
**Main checkout:** `music-data-base-/` on `main` (WIP preserved; **57** `git status` entries)  
**Evidence worktrees (preserved):** `<scratch>`, `<scratch>`  
**No commit, push, deploy, native sync, or Production access in this phase.**

---

## Executive summary

| Stream | Status |
|--------|--------|
| **Phase A1.1** (biometric audit) | Implementation on main checkout **audited**; mocked lifecycle tests **PASS**; **device QA still required** |
| **Phase 8W.3** (build repair) | **Evidence verified** in WT3 — not recreated; clean-tree **`next build` exit 0** per Phase 8W.3 report and terminal logs |
| **Combined integration** | Shared auth files on main are a **superset** (8W preview-staging WIP + A1 biometric). **Do not** land by overwriting whole files; **merge by layer** at commit time. **Keyboard fix** exists in **WT3 only**, not main `app/page.tsx`. |

---

## Part A — Phase A1.1 biometric integration audit

### A.1 Scope inspected (main checkout)

| Area | Paths |
|------|--------|
| Session | `lib/auth-session.ts`, `lib/supabase-auth-storage.ts`, `lib/supabase-auth-client.ts` |
| Biometric core | `lib/biometric-session/*`, `lib/supabase-singleton-reset.ts` |
| UI | `components/biometric/biometric-session-bootstrap.tsx`, `biometric-unlock-gate.tsx`, `biometric-session-settings-panel.tsx` |
| App wiring | `app/page.tsx` (`BiometricSessionBootstrap` → `DesktopAuthProvider` → `BiometricUnlockGate`) |
| Auth provider | `lib/desktop-auth-state.tsx` (`restoreSessionAfterPasswordLogin` after sign-in) |
| Native | `ios/App/App/Info.plist` (`NSFaceIDUsageDescription`), `android/.../AndroidManifest.xml` (`USE_BIOMETRIC`) |
| Packages | `@aparajita/capacitor-biometric-auth@10.0.0`, `@aparajita/capacitor-secure-storage@8.0.1`, `@capacitor/app@8.0.0` in `package.json` / lockfile |
| Docs | `docs/research/phase-a1-biometric-session-unlock-implementation.md` |

**Native `cap sync`:** Not run (per boundary).

### A.2 Lifecycle vs implementation

| # | Requirement | Finding |
|---|-------------|---------|
| 1 | Password login first | Unchanged; Supabase email/password via existing `page.tsx` / `completeDesktopSignIn` |
| 2 | Optional enrollment after sign-in | `BiometricSessionSettingsPanel` → `enrollBiometricSession()` requires live `getSession()` with refresh + access tokens + `authenticate()` |
| 3 | Cold start, biometric lock | `prepareBiometricColdStart()` clears memory, strips `sb-*` from web storage, sets `runtimeLocked` |
| 4 | Biometric before restore | `unlockBiometricSession()` calls `authenticate()` **before** `secureGet` + `setSession` |
| 5 | Cancel / fail prompt | Returns `{ ok: false, cancelled? }`; gate stays visible; no session hydrated |
| 6 | Background lock / foreground unlock | `@capacitor/app` `appStateChange` → `lockBiometricSession()` when inactive |
| 7 | Logout | `logoutAndClearAuth` → `clearBiometricProtectedMaterial()` + storage wipe + `signOut` |
| 8 | Disable biometric | Settings + unlock gate “Use password instead” → `disableBiometricSession()` clears secure keys |
| 9 | Expired / revoked session | Failed `setSession` on unlock → `disableBiometricSession()` + password required |
| 10 | Web / PWA unchanged | `isBiometricSessionPlatform()` false → `prepareSupabaseAuthStorageForNativeBoot` returns `web`; settings panel hidden |

### A.3 Security architecture

| Topic | Assessment |
|-------|------------|
| Competing Supabase stores | **Single** adapter: `createSupabaseAuthStorage()` → `localStorage` (web / not enrolled) or **gated memory** (native enrolled) |
| Stale `localStorage` refresh | `stripPlaintextSupabaseAuthFromWebStorage()` on enroll, lock, unlock success |
| Refresh token in logs | No logging of payload; `persistProtectedSessionFromMemory` catch is silent |
| Biometric bypass | Unlock gate blocks authenticated UI until `restoreSession`; gated storage returns **null** while locked |
| Persist while unlocked | `setItem` on gated storage updates secure store **without** re-prompt (session already unlocked) — required for rotation |
| `BiometricSessionBootstrap` race | Renders **null** until `prepareSupabaseAuthStorageForNativeBoot` completes and invalidates cached Supabase client — reduces early `localStorage` client |
| Residual risk | Brief in-memory session after unlock until background lock; remote WebView must ship this JS for production app users |

### A.4 Plugin compatibility (desk check)

| Package | Capacitor 8 | Notes |
|---------|-------------|--------|
| `@aparajita/capacitor-biometric-auth@10.0.0` | Yes | iOS LocalAuthentication / Android BiometricPrompt; web simulation for unit tests |
| `@aparajita/capacitor-secure-storage@8.0.1` | Yes | Keychain / Keystore AES-GCM |
| `@capacitor/app@8.0.0` | Yes | Lifecycle listener only |

Verify scripts on main: **face id** / **USE_BIOMETRIC** / plugin deps **PASS** on Android foundation; iOS script still **FAIL** “No Capacitor android package” (script expects no android; repo has android — pre-existing script mismatch).

### A.5 A1 tests (main checkout)

| Command | Exit code | Result |
|---------|-----------|--------|
| `npm run verify:biometric-session` | **0** | **PASS** (mock native port) |
| `lib/supabase-auth-client-surface.test.mjs` (jiti, staging env) | **0** | `projectRef=jzlegcbotqfzevtczwhx`, preview-staging |

**Not claimed:** Mock tests ≠ Face ID / fingerprint on hardware.

---

## Part B — Phase 8W.3 build repair (evidence verification)

**Did not** recreate WT3 or overwrite W2. Confirmed existing artifacts:

| Check | Evidence | Result |
|-------|----------|--------|
| Worktree | `<scratch>` @ `12f8ed4` | Present |
| 14-file closure | Copied from W2; SHA-256 match on constants (see 8W.3 doc) | Verified earlier |
| Keyboard fix | `globalThis.KeyboardEvent` ×2 in WT3 `app/page.tsx` | Present in WT3 |
| Extra repair | `components/auth-password-field.tsx` (uncontrolled `bindMode`) | Present in WT3 |
| Import graph | BFS (Phase 8W.3) | **0 unresolved** |
| Unit tests | 12 lib tests incl. prod-synthetic | **ALL PASS** (8W.3 run) |
| `tsc --noEmit` | WT3 + staging env | **Exit 0** (re-checked this phase) |
| `next build` | Terminal `390259` | **`BUILD_EXIT=0`** |
| Staging ref | `.env.staging.local` hostname only | **`jzlegcbotqfzevtczwhx`** |
| Live staging gate | Node 20 + Supabase realtime | **Exit 1** (WebSocket); static gate test **PASS** |

Full detail: [`phase-8w3-isolated-build-repair-validation.md`](./phase-8w3-isolated-build-repair-validation.md).

### B.1 ESLint (WT3, scoped)

| Run | Exit code | Notes |
|-----|-----------|--------|
| Full repair-file eslint (piped to `tail`) | Misleading **0** | Pipe masked eslint exit |
| Scoped eslint (5 paths, no pipe) | **0** | Reported **100** problems (25 errors, 75 warnings), e.g. `react-hooks/set-state-in-effect` in `use-creator-upload-agreement-status.ts` — **does not block** WT3 `next build` |

---

## Part C — Shared integration (A1 + 8W)

### C.1 Shared-file overlap

| File | WT3 (8W.3 only) | Main checkout (combined WIP) | Integration rule |
|------|-----------------|------------------------------|------------------|
| `lib/auth-session.ts` | Preview-staging key delegation only | **+ biometric** imports, memory read path, logout wipe | **Merge:** keep 8W `resolveSupabaseAuthStorageKey` + add A1 blocks from main diff |
| `lib/supabase-auth-storage.ts` | `localStorage` only @ RC | **+ biometric** gated adapter + boot prep | **Merge:** A1 extends adapter; required for native |
| `lib/supabase-auth-client.ts` | 8W WIP surface | Same + `invalidateDesktopSupabaseAuthClient` | Align; single file at commit |
| `lib/supabase-config.ts` | 8W WIP (preview resolver) | Same (8W untracked on disk) | **Identical closure** — required for both |
| `app/page.tsx` | 8W imports + keyboard fix + **no** biometric wrapper | **+** `BiometricSessionBootstrap` / gate / settings; **no** keyboard fix yet | **Merge:** WT3 keyboard lines + main biometric tree |

**Provenance:** 8W closure from W2 evidence; A1 from Phase A1 implementation on main; **never** replace entire `supabase-config.ts` or `page.tsx` from one stream alone.

### C.2 Dependency closure on main

All **14** closure paths exist as **untracked** or **modified** on main. Import graph for RC seeds satisfied **when untracked modules present** (same as WT3).

### C.3 Staging / Production separation

Unchanged from 8W.2/8W.3: paired preview flags, locked staging ref, production tier rejects preview-only paths. **Biometric** does not alter resolver logic.

### C.4 Monetization

No edits to `lib/public-beta-*` checkout locks in either stream.

### C.5 Build errors attribution

| Issue | Stream |
|-------|--------|
| Missing 14 modules @ `12f8ed4` | **8W** (RC incompleteness) |
| `KeyboardEvent` on `window` | **8W** (RC `page.tsx`) |
| `bindMode` on `AuthPasswordField` | **8W** (RC `page.tsx` vs component mismatch) |
| Biometric plugin imports in web build | **A1** (expected; dynamic import — web build in WT3 **without** A1 still passes) |
| Combined main `tsc` | Not re-run (no `tsc` binary in main `node_modules` in this environment); use WT3 for definitive TS gate until `npm ci` on main |

### C.6 Unrelated WIP

Main still includes Phase A1-only paths (`lib/biometric-session/*`, `components/biometric/*`), Phase 8W untracked tests/scripts, other modified APIs (`upload-audio`, `founding-access`, etc.). **None removed** in this phase.

---

## Part D — Native device tests still required

| Case | iOS | Android |
|------|-----|---------|
| Password-only session | ☐ | ☐ |
| Enroll after login | ☐ | ☐ |
| Cold start unlock | ☐ | ☐ |
| Cancel biometric | ☐ | ☐ |
| Background lock | ☐ | ☐ |
| Logout clears Keychain/Keystore | ☐ | ☐ |
| Biometric enrollment change | ☐ | ☐ |
| Revoked refresh token | ☐ | ☐ |
| 8W Preview build on staging ref | ☐ | ☐ |

---

## Part E — Native sync readiness (separate next step)

| Prerequisite | Status |
|--------------|--------|
| Plugins in `package.json` / lockfile | **Yes** |
| `NSFaceIDUsageDescription` | **Yes** |
| `USE_BIOMETRIC` | **Yes** |
| Authorized commit on `main` | **No** (not done) |
| **`npx cap sync ios/android`** | **Safe to run only after authorized commit** — not run here |

---

## Part F — Unresolved blockers

1. **Authorized git commits** — 8W closure + keyboard + auth-password + tests; then A1 (or carefully merged shared auth).  
2. **Main `app/page.tsx` keyboard fix** — apply WT3 lines to main at commit.  
3. **Combined isolated build** — optional: WT3 + cherry-pick A1/biometric deltas for one-shot CI proof (not executed to avoid WT3 overwrite).  
4. **Live staging gate** — Node **≥ 22** or `ws` transport for gate script.  
5. **ESLint debt** — creator-upload hook + legacy `page.tsx` warnings.  
6. **Vercel Production-linked** triple build on `main` push (see 8W.3).  

---

## Part G — Recommended remaining steps (no approval waited)

1. Copy **WT3-validated** changes onto main in a **single editing session** via explicit file list (14 + tests + keyboard + auth-password + test-ts-jiti), **preserving** A1 biometric hunks on shared auth files.  
2. Run on main after `npm ci` (dev deps): `verify:biometric-session`, 8W unit tests, `tsc`, `next build` (staging env, ref check).  
3. **`npx cap sync`** on a machine with Xcode/Android SDK **after commit**.  
4. Device matrix (Part D).  
5. Authorized push + Preview-only validation before any Production consideration.

---

## Part H — Confirmation

- **WIP preserved** on main; evidence worktrees **untouched**.  
- **8W.3 completion** re-verified via WT3 logs and spot checks (not duplicated).  
- **A1.1 audit** completed on implementation docs + code paths + mock tests.  
- **Coordinated report:** `docs/research/phase-a1-2-and-phase-8w3-coordinated-validation.md` (this file).