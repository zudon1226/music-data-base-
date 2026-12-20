# Phase 8W.7 — Capacitor native sync readiness audit

**Date:** 2026-12-14  
**Expected `HEAD`:** `eccc4fae7bd0a10328a59f272a3d79e665f9172d`  
**`npx cap sync`:** **Not run** (this audit only)

---

## 1. Git baseline

| Check | Result |
|-------|--------|
| Branch | `main` |
| `HEAD` | `eccc4fae7bd0a10328a59f272a3d79e665f9172d` ✓ |
| `origin/main` | `12f8ed419b814b5c080bda70c5712229ee78f08d` (A1+8W commits **local only** — not pushed) |
| Phase 8W.6 order | `9d93d96` → `2393a96` → `eccc4fa` ✓ |

**Uncommitted WIP preserved:** 8 modified + 21 untracked research/staging paths (same class as 8W.6 report: `upload-audio`, `founding-access`, etc.).

**Monetization:** `git diff HEAD` on `lib/public-beta-*` checkout helpers — **empty** (locks unchanged at `eccc4fa`).

---

## 2. `capacitor.config.ts`

| Setting | Value | Sync implication |
|---------|--------|------------------|
| `appId` | `com.digitalmusicdatabase.app` | Stable; matches Android/iOS projects |
| `webDir` | `www` | Placeholder `www/index.html` only — **not** a production Next bundle |
| `server.url` | `https://www.digitalmusicdatabase.com` | **Remote WebView** loads Production web app; local `www` copy on sync is **secondary** unless `server` removed for dev |
| `cleartext` | `false` | OK |
| iOS `contentInset` | `automatic` | Standard |

**Auth / biometric boundary:** Native shell runs JS from the **configured URL**. Until Production deploy includes commit `eccc4fa`, **store builds will not execute new biometric JS** even after native sync — only plugin bridges + permissions.

---

## 3. npm dependencies (installed, not modified)

| Package | Version | Role |
|---------|---------|------|
| `@capacitor/core` | 8.5.2 | Core |
| `@capacitor/cli` | 8.5.2 | CLI |
| `@capacitor/ios` | 8.5.2 | iOS platform |
| `@capacitor/android` | 8.5.2 | Android platform |
| `@capacitor/app` | 8.0.0 | Background/foreground (A1 lifecycle) |
| `@aparajita/capacitor-biometric-auth` | 10.0.0 | Biometric prompt |
| `@aparajita/capacitor-secure-storage` | 8.0.1 | Keychain / Keystore session material |

**Peer compatibility:** `@aparajita/capacitor-biometric-auth@10.0.0` declares `@capacitor/core` `>=8.0.0` — **compatible** with 8.5.2. Secure-storage pulls optional `@capacitor/keyboard@8.0.6` transitively (not used by MDB A1 code paths).

**Minor skew:** `@capacitor/app@8.0.0` vs platform `8.5.2` — common; monitor release notes; no audit blocker.

---

## 4. iOS readiness

| Item | Status |
|------|--------|
| Project | `ios/App/App.xcodeproj`, Capacitor 8 **SPM** (`ios/App/CapApp-SPM/Package.swift`) |
| Capacitor Swift PM pin | `capacitor-swift-pm` **8.5.2** (`Package.resolved`) |
| `NSFaceIDUsageDescription` | **Present** — user-facing copy in `ios/App/App/Info.plist` |
| Biometric / secure-storage in SPM | **Not linked yet** — `Package.swift` lists only core Capacitor + Cordova products |
| Aparajita plugins in native tree | **None** — expected until `cap sync` / `cap update` regenerates plugin SPM deps |
| Verify script | `npm run verify:capacitor-ios` — **PASS** (27/27) including dual-platform checks (8W.5) |
| CI | `ios/App/ci_scripts/ci_post_clone.sh` present — review on Mac after sync |

**Gaps before device biometric QA:** Run sync on macOS with Xcode 15+; open workspace; **resolve SPM** after Capacitor adds plugin packages; first Face ID prompt on device.

---

## 5. Android readiness

| Item | Status |
|------|--------|
| Project | `android/` with `MainActivity`, Capacitor gradle wiring |
| `USE_BIOMETRIC` | **Declared** in `android/app/src/main/AndroidManifest.xml` |
| `android/capacitor.settings.gradle` | **Only** `:capacitor-android` — **no** `@capacitor/app` or Aparajita modules yet |
| `android/app/capacitor.build.gradle` | `dependencies { }` **empty** — generated stub; **plugins not registered** |
| `capacitor.plugins.json` | **Absent** in repo — created/updated by Capacitor CLI on sync |
| Verify script | `npm run verify:capacitor-android` — **PASS** (26/26) |

**Gaps:** Sync will append Gradle `implementation` lines for App, BiometricAuth, SecureStorage; may touch `capacitor.settings.gradle` and `capacitor-cordova-android-plugins/`. Do not hand-edit those files (marked generated).

---

## 6. Plugin registration and missing native wiring

| Signal | Finding |
|--------|---------|
| JS imports | Dynamic `import()` in `lib/biometric-session/native-adapters.ts` — correct for web bundle |
| Native registration | **Missing** until Capacitor sync — empty Android deps; iOS SPM without plugin products |
| Web fallbacks | `isBiometricSessionPlatform()` → `Capacitor.isNativePlatform()` — **web unchanged** |
| Mock tests | `npm run verify:biometric-session` — **PASS** (does not prove hardware) |

---

## 7. Conflict / overwrite risks on first sync

| Risk | Mitigation |
|------|------------|
| Regenerated `capacitor.build.gradle` / `capacitor.settings.gradle` / `Package.swift` | Expected; commit sync output in a **dedicated native-bridge commit** after review |
| Custom `Info.plist` / manifest edits | **Committed** (`NSFaceID`, `USE_BIOMETRIC`) — Capacitor generally **merges**; diff after sync before commit |
| `server.url` Production | Store app keeps loading **remote** site; sync does not change config |
| `www` overwrite | Sync copies build output into `www`/`android`/`ios` assets — current `www` is minimal placeholder |
| Unrelated native WIP | No local uncommitted native edits in status — low overwrite risk from WIP |
| Phase A2 offline | **Not in tree** — no `@capacitor/filesystem` yet (see phase-a2 doc) |

---

## 8. Web auth and biometric security boundaries (unchanged at `eccc4fa`)

| Layer | Behavior |
|-------|----------|
| Browser / PWA | Biometric UI gated off native platform; password + `localStorage` path intact |
| Native enrolled | Gated memory adapter + secure storage; biometric before `setSession` |
| Logout | Clears secure material + storage (commit C) |
| Preview/staging | Separate from Capacitor config (Production URL in config) — **no** preview URL weakening in native config |

---

## 9. Validation (non-destructive)

| Command | Exit |
|---------|------|
| `npm ls` (Capacitor + Aparajita packages) | **0** |
| `npm run verify:biometric-session` | **0** |
| `npm run verify:capacitor-android` | **0** |
| `npm run verify:capacitor-ios` | **0** |
| `tsc --noEmit` | **0** |
| `node scripts/verify-capacitor-ios-foundation.test.mjs` | **0** |

Logs: `<scratch>` (if retained on host).

---

## 10. Prerequisites before first sync

1. **Push + deploy** (separate authorization) so Production (or intended test URL) serves `eccc4fa` JS if using `server.url` remote mode — **or** temporarily point `server.url` to Preview/dev for native QA only (owner decision; **out of scope** to change here).
2. **Produce web assets** if testing bundled mode: `npm run build` then copy/export into `webDir` per Capacitor + Next workflow (project-specific; `www` alone is insufficient for full app).
3. **Host tooling:**
   - **iOS:** macOS, Xcode, CocoaPods/SPM network for Capacitor + plugins
   - **Android:** JDK 21 (matches `capacitor.build.gradle`), Android SDK, Gradle
4. **`node_modules` installed** (`npm ci`) on sync machine.

---

## 11. Recommended next command and risks

**Next command (when authorized, on a dev machine with SDKs):**

```bash
cd /path/to/music-data-base-
npm ci
# Optional: refresh web bundle into www per your Capacitor+Next pipeline
npx cap sync
```

Run **`npx cap sync ios`** and **`npx cap sync android`** separately if you need platform-specific control; review `git diff` under `android/` and `ios/` before any commit.

| Risk | Severity |
|------|----------|
| Large generated native diff | Medium — review for accidental plist/manifest regression |
| Plugin SPM/Gradle fetch failures | Medium — network + version pins |
| Testing biometrics against old Production JS | **High** until deploy of `eccc4fa` |
| Device credential / Face ID policy | Operational — physical QA required |

**Not performed in 8W.7:** `cap sync`, `cap add`, `cap update`, dependency installs, native file edits, commit, push, Production access.

---

## 12. Summary

| Platform | Config ready (permissions + deps in npm) | Native plugin wiring | Ready for first sync command |
|----------|------------------------------------------|----------------------|------------------------------|
| **iOS** | Yes (`NSFaceIDUsageDescription`, Cap 8.5.2 SPM) | **No** — pending sync | Yes, with Mac + Xcode |
| **Android** | Yes (`USE_BIOMETRIC`, Cap 8.5.2) | **No** — empty plugin Gradle block | Yes, with Android SDK |

**Bottom line:** Repository state is **consistent** for a **first** `npx cap sync` after push/deploy planning. Sync will **generate** plugin registration; it will **not** replace committed permission strings if Capacitor merge behaves as documented. **Device biometric acceptance** remains **post-sync** and **post-JS-deploy**.