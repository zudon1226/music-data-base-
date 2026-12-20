# Phase 10S.53 — Biometric Environment-Mismatch UX

| Field | Value |
|---|---|
| Branch | `fix/phase-10r-private-media-delivery` |
| HEAD | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` (unchanged) |
| Android public release | **ON HOLD** |
| Network requests (Production or staging) | **None** — tests ran under the offline network guard |
| Device build / install / keystore / signing / Play Console | **None** |
| Database / migration / Storage changes | **None** |
| Manifest changed | **No** (backup recommendation only, §6) |
| Git staging / commit | **None** — all changes unstaged |

## Outcome

On an install whose saved biometric enrollment belongs to a different Supabase project:

- the app no longer locks on cold start;
- it no longer shows an "Unlock with biometrics" prompt that can only fail;
- it no longer deletes the other environment's enrollment when the user picks the password path.

Instead the gate explains that the saved biometric unlock belongs to a different environment and offers **Sign in with password** immediately. The other environment's enrollment and encrypted session are never read, replayed, overwritten, or deleted. Normal unlock, cancellation, fallback, and lockout are unchanged for a matching environment, and Production users (whose enrollment always matches the Production build) see no change.

## 1. Trace before this phase

`project_mismatch` (added in 10S.52) was returned only by `unlockBiometricSession`. The cold-start path never consulted the project:

| Step | Code | Behavior with a foreign enrollment |
|---|---|---|
| Boot | `BiometricSessionBootstrap` → `prepareSupabaseAuthStorageForNativeBoot()` → `prepareBiometricColdStart()` | Treated any `enabled` enrollment as this environment's: `runtimeLocked = true`, `memoryUnlocked = false`, cleared memory auth, **stripped this origin's `sb-*` keys** (signing the user out of their own environment) |
| Storage mode | `markSupabaseAuthStorageBiometricMode(isBiometricUnlockEnabled())` | Switched Supabase to biometric-gated memory storage, which drops writes while locked, so a password login could not persist normally |
| Gate | `BiometricUnlockGate` visibility = `isBiometricUnlockEnabled() && isBiometricRuntimeLocked() && !isAuthenticated` | Showed **"Unlock with biometrics"** — misleading, since unlock can only return `project_mismatch` |
| Gate fallback | "Use password instead" → `disableBiometricSession()` | **Deleted the other environment's enrollment and encrypted session** from SecureStorage |
| Background | `registerBiometricAppLifecycleLock` → `lockBiometricSession()` | Re-locked the runtime on every backgrounding |
| Settings | `BiometricSessionSettingsPanel` | Showed **Disable** (deletes the foreign enrollment). If "enabled" had simply been false, it would have shown **Enable**, and `enrollBiometricSession` overwrites both secure-storage keys |

## 2. Implementation

### Service (`lib/biometric-session/service.ts`)

- New `BiometricEnrollmentScope = "none" | "active" | "other_environment"` (in `types.ts`).
- `classifyEnrollment()` uses the 10S.52 project comparison. When the active project can't be resolved, it falls back to `active`, which is prior behavior.
- New `readBiometricEnrollmentScope()`. It reads only the enrollment record, never the session payload.
- `isBiometricUnlockEnabled()` returns true **only** for `active`. Its callers therefore treat a foreign enrollment as "not enrolled here":
  - cold-start lock;
  - protected storage mode;
  - background re-lock;
  - `restoreSessionAfterPasswordLogin`.
- `prepareBiometricColdStart()` returns `"other_environment"` without locking. It does not clear memory, does not strip this origin's `sb-*` keys, and does not touch SecureStorage. This environment then uses the normal Supabase storage adapter, as an unenrolled install would. (`prepareSupabaseAuthStorageForNativeBoot`'s return type was widened to match.)
- `enrollBiometricSession()` refuses with `project_mismatch` **before** the availability check or prompt if an enabled enrollment exists for a different project. Re-enrolling the same project is still allowed.
- Unchanged:
  - `unlockBiometricSession` (10S.52 mismatch check before the prompt);
  - `disableBiometricSession`;
  - every failure branch for a matching environment.

### Gate (`components/biometric/biometric-unlock-gate.tsx`)

Built on top of the existing uncommitted change (the `cancelled`-guarded visibility effect, which is preserved).

- The display decision now goes through `resolveBiometricGateView()` (new `lib/biometric-session/gate-view.ts`), which returns `hidden`, `unlock`, or `other_environment`.
- **`other_environment` view:**
  - title "Biometric unlock unavailable here";
  - text explaining that the saved biometric unlock belongs to a different Music Data Base environment and stays on the device;
  - a single **Sign in with password** button, which dismisses the notice and reveals the app's existing signed-out UI (the same password path as before).

  The handler calls **no** service functions, so there is no disable, no unlock, and no secure-storage access. The notice is hidden once the user signs in.
- If `unlockBiometricSession` ever returns `project_mismatch` from the unlock view, the gate switches to the environment notice instead of showing an error.
- The `unlock` view, "Unlock with biometrics", "Use password instead" (which still disables a **matching** enrollment), cancellation (no error shown), and the failure/lockout message display are unchanged.

### Settings panel (`components/biometric/biometric-session-settings-panel.tsx`)

- It uses the enrollment scope. For `other_environment` it explains that the enrollment belongs to a different environment and shows **neither** Enable nor Disable, so it can't overwrite or delete that enrollment.
- I also fixed the `react-hooks/set-state-in-effect` lint error that was pre-existing at HEAD, using the same `cancelled`-guarded effect pattern as the gate's existing WIP.

### Not changed

The following are unchanged:

- authentication strength;
- the token format;
- the SecureStorage keys;
- `lib/supabase-config*.ts`;
- `capacitor.config.ts`;
- `AndroidManifest.xml`;
- `app/page.tsx`;
- payment and lock code;
- responsive layout chrome.

## 3. Production impact

A Production build resolves `aehuszoadgqtbkxsliyy`, and Production enrollments are created with that ref (the settings panel enrolls with the resolved ref), so their scope is always `active`. Every Production code path is therefore identical:

- cold-start lock;
- plaintext strip;
- gated storage;
- prompt;
- `setSession`;
- background lock;
- fallback disable.

The only Production-visible difference is on an install that holds a leftover **staging** enrollment (developer devices only). There the app now behaves as unenrolled and shows the environment notice instead of a failing prompt.

## 4. Tests

`lib/biometric-session-mismatch-ux.test.mjs` (new; wired into `npm run verify:biometric-session`) uses an instrumented mock port that counts biometric prompts, reads of the session-payload key, and all secure-storage writes and deletes. It also snapshots the stored records.

| Requirement | Assertions |
|---|---|
| Cold start with a mismatched enrollment | Staging build plus Production enrollment, and the reverse. The cold start returns `other_environment`, runtime not locked, memory unlocked, this origin's `sb-<staging>-auth-token` not stripped, `isBiometricUnlockEnabled() === false`, Supabase storage falls back to `window.localStorage` |
| Password sign-in availability | The gate view is `other_environment` while signed out; the password action dismisses it (`hidden`); it is hidden once authenticated; `restoreSessionAfterPasswordLogin` succeeds without locking; the gate's password handler is checked statically to call no credential functions |
| No fingerprint prompt on mismatch | `authenticate` called **0** times for cold start, unlock attempt, password login, background lock, and enroll attempt |
| No stored-token read or replay | Session-payload `secureGet` count **0**; `setSession` **0**; the result contains no token text |
| No deletion or overwrite | `secureSet` and `secureRemove` logs empty; enrollment and payload byte-identical to the pre-boot snapshot; enroll attempt returns `project_mismatch`; the settings panel shows no Enable/Disable for a foreign enrollment |
| Normal matching unlock | Cold start `locked`, plaintext stripped, gated storage, gate view `unlock`, one prompt, one payload read, one `setSession`, runtime unlocked; same-project re-enroll allowed |
| Cancellation | `cancelled: true`, no `setSession`, no payload read, no writes or deletes, still locked, gate still `unlock` |
| Lockout | Native `biometryLockout` code and message pass through (not treated as cancel), no `setSession`, enrollment kept, still locked |
| Matching fallback | "Use password instead" path (`disableBiometricSession`) still clears a matching enrollment (existing behavior) |

Mutation check: temporarily reverting `classifyEnrollment` to treat every enabled enrollment as `active` makes the new test fail with an AssertionError. The file was restored byte-identical (verified with `cmp`).

`lib/biometric-session-project-isolation.test.mjs` (10S.52, untracked): one assertion was updated to the new semantics. A foreign enrollment now reports `isBiometricUnlockEnabled() === false` and scope `other_environment`, where before it reported "enabled". `lib/biometric-session.test.mjs` (tracked) is **unmodified** and passes.

## 5. Commands and results

All test commands ran offline with `NODE_OPTIONS=--import <scratch>`.

| Command | Result |
|---|---|
| `npm run verify:biometric-session` | exit 0 — `biometric-session`, `project-isolation`, `mismatch-ux` all PASS |
| `npm run verify:android-staging-isolation` | exit 0 — both PASS |
| `npm run verify:android-staging-preflight` | exit 0 — `ANDROID_STAGING_PREFLIGHT=PASS` (no values printed, no server started) |
| `npm run verify:public-beta-locks` | exit 0 — all four lock suites pass |
| `npm run verify:android-release-pipeline` | exit 0 — `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | exit 0 — 28/28 |
| `npx tsc --noEmit -p .` | exit 0 — no errors |
| `npx eslint` on the 8 changed biometric files | exit 0 — 0 errors. One warning (`payloadToSupabaseSession` unused in `service.ts`) is pre-existing at HEAD |
| `npm run verify:layout` | exit 1 — 24/28, **unchanged pre-existing** failures documented in 10S.52 (no layout inputs touched) |

## 6. Backup safety assessment (no manifest change)

### Current configuration

- `android/app/src/main/AndroidManifest.xml`: `android:allowBackup="true"`.
- No `android:fullBackupContent` and no `android:dataExtractionRules`, so Android's default Auto Backup rules apply.
- `targetSdkVersion 36`, `minSdkVersion 24`.

### What can be backed up or transferred

By default Auto Backup (cloud, up to 25 MB per app) and Android 12+ device-to-device transfer include:

- shared preferences;
- `getFilesDir()`;
- `getDir()` directories;
- databases;
- `getExternalFilesDir()`.

They exclude the cache, code cache, and `no_backup` directories. For this app that means:

| Data | Location | Backed up? | Sensitivity |
|---|---|---|---|
| Biometric enrollment record and session payload (refresh/access token) | `@aparajita/capacitor-secure-storage` 8.0.1: AES-256-GCM **ciphertext** in `shared_prefs/WSSecureStorageSharedPreferences.xml` | **Yes (ciphertext)** | High, but unusable without the key |
| AES keys for those entries | Android Keystore (`AndroidKeyStore`, per-alias keys) | **No.** Keystore keys are hardware-bound or non-exportable and never leave the device | — |
| WebView storage (localStorage, IndexedDB, cookies) for `https://www.digitalmusicdatabase.com` | `app_webview/` (a `getDir()` directory) | **Very likely yes** under default rules; needs on-device confirmation with `bmgr` | For **non-biometric** users this includes the plaintext Supabase session (`sb-<ref>-auth-token`, including the refresh token), plus UI preferences such as language. For biometric users the `sb-*` keys are stripped on lock |
| Downloaded media / app files | `files/`, external app files | Yes, if present | Low to medium (user content already server-side) |

### Can biometric enrollment or session metadata be restored on another device?

**No, not in a usable form.** The ciphertext is restored, but the Keystore alias is missing on the new device (and after an uninstall/reinstall). The plugin's `decryptString` returns `null` when the alias is absent, so:

- `readEnrollment()` parses `null`, and the scope becomes `none`;
- the app does not lock or prompt;
- the session payload can never be decrypted or replayed.

Biometric unlock must be re-enabled after a password sign-in on the new device. A later `secureSet` generates a fresh key and overwrites the orphaned ciphertext. The orphaned entries are harmless but untidy. (`secureRemove` only clears the preference when the Keystore alias exists, so orphans persist until overwritten.)

The larger backup exposure is **not** the biometric data. It is the WebView localStorage of users who never enabled biometrics: their plaintext Supabase refresh token can travel with a cloud backup or device transfer and silently restore a signed-in session on another device. Cloud backups are end-to-end encrypted with the user's screen-lock credential on Android 9+ when a lock is set, but device-to-device transfer and lock-less devices weaken that.

Related observation (not backup): the plugin creates Keystore keys without `setUserAuthenticationRequired`. The biometric prompt is therefore an app-level gate, not a cryptographic binding. Root-level compromise of an unlocked device could decrypt the payload without a biometric. This is a follow-up for a hardening phase, not a regression.

### Tradeoffs of disabling backup

| | Keep `allowBackup="true"` (current) | Disable / exclude auth data |
|---|---|---|
| Security | Plaintext WebView sessions (non-biometric users) can migrate to a new device via cloud restore or device transfer; orphan ciphertext restored | Sessions never leave the device; no orphan secure-storage entries; simpler Play data-safety story |
| Usability | Users may stay signed in after switching phones; language and UI preferences carry over | Users sign in again on a new device or after reinstall; local UI preferences reset. Music, purchases, uploads, and entitlements are server-side and unaffected |
| Android 12+ nuance | — | `allowBackup="false"` stops **cloud** backup only. Device-to-device transfer still runs unless `dataExtractionRules` excludes it in a `<device-transfer>` section |

### Recommendation

The app is a remote-URL Capacitor shell, and all durable user data is server-side, so backup offers little user value and carries session-migration risk. Recommendation for a dedicated, owner-authorized manifest phase:

1. Set `android:allowBackup="false"`.
2. Add `android:dataExtractionRules="@xml/data_extraction_rules"` (API 31+), excluding all domains from both `<cloud-backup>` and `<device-transfer>`.
3. Add `android:fullBackupContent="@xml/backup_rules"` (API 24–30) with matching exclusions, as defense in depth.

If the owner prefers to keep preferences portable, the minimum acceptable alternative is targeted exclusions in both rule files: `sharedpref` `WSSecureStorageSharedPreferences.xml` and the `root` path `app_webview/`.

Either change must be verified on a physical device:

- `adb shell bmgr backupnow com.digitalmusicdatabase.app`, then a restore onto a clean install;
- confirm signed-out state and no biometric enrollment after restore.

It also requires a Play Console data-safety review. None of this was done in this phase.

## 7. Deferred: authorization boundaries

| Item | Why deferred |
|---|---|
| Manifest backup change (§6) | Explicitly excluded from this phase; needs a device restore test |
| On-device verification of the mismatch notice and normal unlock | No device build or install permitted; needs `gradlew` exec bit and debug keystore (both out of scope) |
| Keystore `setUserAuthenticationRequired` / crypto-bound biometrics | Native plugin behavior change; separate hardening phase |
| Replacing a foreign enrollment from the other environment | Intentionally not offered; the user disables it from the environment that created it, or uninstalls the app |
| `verify:layout` 4 failures | Pre-existing at HEAD; layout lock requires an explicit layout task |

## 8. Files

| File | State | Change |
|---|---|---|
| `lib/biometric-session/service.ts` | tracked, modified (10S.52 + 10S.53) | Enrollment scope; cold start, enabled check, and enroll guard respect the environment |
| `lib/biometric-session/types.ts` | tracked, modified | `BiometricEnrollmentScope` |
| `lib/biometric-session/gate-view.ts` | **new**, untracked | Pure gate view decision |
| `components/biometric/biometric-unlock-gate.tsx` | tracked, modified (prior WIP preserved + 10S.53) | Environment notice and non-destructive password path |
| `components/biometric/biometric-session-settings-panel.tsx` | tracked, modified | No enable/disable over a foreign enrollment; effect lint fix |
| `lib/supabase-auth-storage.ts` | tracked, modified | Return type adds `other_environment` (+1/−1) |
| `lib/biometric-session-mismatch-ux.test.mjs` | **new**, untracked | Mismatch UX tests |
| `lib/biometric-session-project-isolation.test.mjs` | untracked (10S.52) | One assertion updated to the new semantics |
| `package.json` | tracked, modified (prior WIP) | `verify:biometric-session` chains the new test |
| `docs/audits/phase-10s53-biometric-mismatch-ux.md` | **new**, untracked | This document |

## 9. Git impact and Production configuration

| Metric | Before 10S.53 | After 10S.53 |
|---|---|---|
| HEAD | `0f788aa` | `0f788aa` |
| Modified (tracked) | 31 | 34 (newly modified: settings panel, `types.ts`, `supabase-auth-storage.ts`) |
| Untracked | 229 | 232 (`gate-view.ts`, mismatch test, this doc) |
| Staged | 0 | 0 |

Production configuration was confirmed unchanged:

- `git diff` is empty for `capacitor.config.ts`, `AndroidManifest.xml`, `lib/supabase-config.ts`, `lib/supabase-config-constants.ts`, `next.config.ts`, and `vercel.json`;
- the generated Capacitor config is still `https://www.digitalmusicdatabase.com` with cleartext false;
- `android/gradlew` index mode is still `100644`;
- there is no debug keystore;
- nothing is listening on 3010.

No staging, commit, push, merge, or deployment.
