# Phase A1 — Native biometric session unlock

**Date:** 2026-12-14  
**Scope:** Optional Capacitor-native biometric **session unlock** (not account replacement). **No commit/push/deploy** in this phase.

---

## 1. Verified dependency choice

| Package | Version | Role | Capacitor 8 | Maintenance |
|---------|---------|------|-------------|-------------|
| [`@aparajita/capacitor-biometric-auth`](https://www.npmjs.com/package/@aparajita/capacitor-biometric-auth) | **10.0.0** | iOS `LocalAuthentication`, Android `BiometricPrompt`, web simulation for tests | Yes (peer `@capacitor/core` ^8) | Active; v10 shipped 2026-02-09 for Cap 8 + SPM |
| [`@aparajita/capacitor-secure-storage`](https://www.npmjs.com/package/@aparajita/capacitor-secure-storage) | **8.0.1** | iOS Keychain, Android Keystore + AES-GCM `SharedPreferences` | Yes | Active; companion to biometric-auth |
| [`@capacitor/app`](https://www.npmjs.com/package/@capacitor/app) | **8.0.0** | `appStateChange` to re-lock on background | Yes | Official Capacitor |

**Alternatives considered (not selected)**

| Option | Reason not chosen |
|--------|-------------------|
| `@capgo/capacitor-native-biometric@8` | Capgo v9 targets Capacitor 9; v8 on-demand only; combines biometrics + credential vault (acceptable but MPL-2.0; Aparajita pair is MIT and documented as companions) |
| `@capawesome/capacitor-secure-preferences` | Capawesome Cloud paid; 0.4.x deprecated for Cap 8 |
| Custom native module | Higher maintenance vs. audited plugins |

**Security implications (pre-install)**

- Refresh/session material is stored **only** in OS secure storage on native; **not** in plaintext WebView `localStorage` while biometric mode is active.
- Biometric templates **never** enter app JS; plugins return success/failure only.
- Web builds **must not** rely on secure-storage web shim in production (plugin documents web storage as debug-only); MDB gates features with `Capacitor.isNativePlatform()`.
- iOS Keychain may **persist** after app delete (documented plugin behavior); Android app data is removed on uninstall.
- **iCloud Keychain sync** is **not** enabled (default off).

**Install (owner, after review)** — entries added to `package.json`; run:

```bash
npm install
npx cap sync ios
npx cap sync android
```

---

## 2. Architecture and session lifecycle

### Principles

1. Email/password Supabase sign-in unchanged.
2. Biometric opt-in **only after** a successful password session (`getSession()` must return refresh + access tokens).
3. User must pass native `authenticate()` before enroll and before each unlock read.
4. **Single** Supabase GoTrue storage adapter path: `createSupabaseAuthStorage()` returns either `localStorage` (web / not enrolled) or **in-memory gated** storage (native enrolled).
5. Protected refresh material JSON lives in secure storage keys `mdb.biometric.enrollment.v1` and `mdb.biometric.session.v1` (no secrets in filenames).
6. Logout / disable / revoked refresh **wipes** secure keys and memory.
7. Background → **lock** (clear memory + strip `sb-*` from web storages).

### Flow (native, enrolled)

```mermaid
sequenceDiagram
  participant User
  participant WebView
  participant Bio as BiometricAuth
  participant Sec as SecureStorage
  participant GoTrue as Supabase client
  User->>WebView: Password sign-in (unchanged)
  User->>WebView: Enable biometric (Profile)
  WebView->>Bio: authenticate(enroll)
  Bio-->>WebView: OK
  WebView->>GoTrue: getSession()
  WebView->>Sec: set enrollment + session payload
  WebView->>WebView: strip sb-* localStorage
  Note over WebView: Next cold start
  WebView->>WebView: prepareBiometricColdStart (locked)
  User->>WebView: Unlock gate
  WebView->>Bio: authenticate(unlock)
  Bio-->>WebView: OK
  WebView->>Sec: get session payload
  WebView->>GoTrue: setSession(refresh)
  GoTrue-->>WebView: rotated session
  WebView->>Sec: update payload
```

### Web

No biometric UI in settings (`readBiometricAvailability().native === false`). Password auth unchanged.

---

## 3. Changed files (exact)

### New

| Path | Purpose |
|------|---------|
| `lib/biometric-session/constants.ts` | Storage keys, user-facing reasons |
| `lib/biometric-session/types.ts` | Payload + port types |
| `lib/biometric-session/platform.ts` | `Capacitor.isNativePlatform()` |
| `lib/biometric-session/native-adapters.ts` | Lazy plugin imports |
| `lib/biometric-session/mock-native-port.ts` | Test doubles |
| `lib/biometric-session/session-payload.ts` | Serialize/parse session blob |
| `lib/biometric-session/service.ts` | Enroll, unlock, lock, disable, memory store |
| `lib/biometric-session/app-lifecycle.ts` | Background re-lock |
| `lib/biometric-session.test.mjs` | Automated tests (mock hardware) |
| `lib/supabase-singleton-reset.ts` | Invalidate client after storage mode change |
| `components/biometric/biometric-session-bootstrap.tsx` | Native storage boot before auth |
| `components/biometric/biometric-unlock-gate.tsx` | Cold-start unlock overlay |
| `components/biometric/biometric-session-settings-panel.tsx` | Profile opt-in/out |

### Modified

| Path | Change |
|------|--------|
| `lib/supabase-auth-storage.ts` | Biometric-gated storage branch + `prepareSupabaseAuthStorageForNativeBoot()` |
| `lib/auth-session.ts` | Read memory when protected; logout clears biometric material |
| `lib/supabase-auth-client.ts` | `invalidateDesktopSupabaseAuthClient()` |
| `lib/desktop-auth-state.tsx` | Persist to secure store after password sign-in when enrolled |
| `app/page.tsx` | Bootstrap + unlock gate + profile settings panel |
| `package.json` | Dependencies + `verify:biometric-session` |
| `ios/App/App/Info.plist` | `NSFaceIDUsageDescription` |
| `android/app/src/main/AndroidManifest.xml` | `USE_BIOMETRIC` |
| `scripts/verify-capacitor-ios-foundation.mjs` | Face ID + deps checks |
| `scripts/verify-capacitor-android-foundation.mjs` | Biometric permission + deps checks |

**Not modified:** Phase 8W hotfix dependency-reconciliation file set; monetization locks; migrations.

---

## 4. Security review

| Topic | Assessment |
|-------|------------|
| Refresh token in `localStorage` | Removed when biometric protected mode is on; cold start locked until unlock |
| Biometric bypass | Unlock gate blocks authenticated UI until `setSession` succeeds; no “prompt then read localStorage” |
| Password fallback | Unlock gate **Disable** + password login; enroll failure does not enable storage |
| Logout | `logoutAndClearAuth` → `clearBiometricProtectedMaterial()` |
| Refresh rotation | `setItem` on gated storage re-persists payload to secure storage (no token logging) |
| Payments / payouts | No change to server auth or beta checkout locks; biometrics only affects local session restore |
| XSS | Reduced exposure vs. persistent localStorage refresh on native enrolled devices |

**Residual risks**

- Remote `server.url` shell must ship JS containing this logic to production WebView for end users to see biometrics (native plugins still required in store build).
- After unlock, session lives in **memory** until background lock; brief in-RAM exposure is required for Supabase client operation.
- `autoRefreshToken: false` on desktop client unchanged — token refresh behavior remains as before RC.

---

## 5. Tests and results

| Suite | Command | Result |
|-------|---------|--------|
| Biometric session unit | `npm run verify:biometric-session` | **PASS** (enroll, lock, unlock, cancel, unavailable, revoked, disable) |
| Capacitor iOS static | `npm run verify:capacitor-ios` | Run after `npm install` |
| Capacitor Android static | `npm run verify:capacitor-android` | Run after `npm install` |

**Mocked in CI:** native port (`mock-native-port.ts`); no hardware.

---

## 6. Real-device verification matrix (manual)

| Case | iOS | Android |
|------|-----|---------|
| Password login only (biometrics off) | ☐ | ☐ |
| Enable biometrics after login | ☐ | ☐ |
| Kill app → unlock with Face ID / Touch ID | ☐ | ☐ |
| Cancel biometric → stay logged out | ☐ | ☐ |
| Use password instead → disables biometric store | ☐ | ☐ |
| Logout clears secure storage | ☐ | ☐ |
| Change biometrics / revoke → forced password | ☐ | ☐ |
| Airplane mode unlock with valid refresh | ☐ | ☐ |
| Expired refresh → password required | ☐ | ☐ |
| Subscription checkout still blocked (beta lock) | ☐ | ☐ |

---

## 7. Unresolved / follow-ups

1. Run `npm install` + `npx cap sync` on a machine with Xcode/Android SDK.
2. Store privacy labels (Apple Nutrition / Play Data Safety) citing biometric **session unlock** only.
3. Optional: `@capacitor/preferences` for non-secret UI flags (not required for A1).
4. Account password change hook: ensure server-side rotation triggers local wipe (listen for `PASSWORD_RECOVERY` / forced sign-out events in a later pass).

---

## 8. Recommended commit sequence (when authorized)

1. `package.json` + lockfile + native sync artifacts (if committed).
2. `lib/biometric-session/*` + tests + storage integration.
3. UI components + `app/page.tsx` wiring.
4. iOS/Android manifest/plist + verify scripts.
5. This research doc.

Separate from Phase 8W dependency hotfix commits.