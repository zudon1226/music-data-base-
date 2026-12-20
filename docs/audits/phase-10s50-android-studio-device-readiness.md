# Phase 10S.50 — Android Studio native project and device validation readiness

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**Date:** 2026-12-17 (EST, UTC-05:00)  
**Host:** Linux Mint 22.3 x86_64 · 8 CPU · 15 GiB RAM · 784 GB free  
**Prior evidence:** [10S.47](./phase-10s47-reproducible-android-build.md) (reproducible unsigned AAB) · [10S.49](./phase-10s49-public-beta-lock-regression-coverage.md) (lock coverage)

**Result:**
- The existing native project is **configuration-ready** for Android Studio and debug-device testing.
- The required toolchain matches: Gradle 8.14.3, AGP 8.13.0, JDK 21, API 36, build-tools 35.0.0.
- Capacitor 8.5.2 with all 3 native plugins is registered and bundled.
- All repository checks pass.
- **Physical-device testing has not been performed**, and three host prerequisites are missing (§7): Android Studio, adb USB permissions for Samsung, and owner sign-off for the auto-generated debug keystore.

---

## 1. Android Studio compatibility

### 1.1 Installation status on this host

**Android Studio is not installed.** None of these were found:
- `/opt/android-studio`, `~/android-studio`, or `/usr/local/android-studio`
- a snap or flatpak package
- a JetBrains Toolbox app
- `~/.config/Google/AndroidStudio*`
- `studio.sh` on the filesystem

Studio is **not required** to build or install a debug app: the command-line path (`gradlew` + `adb`) works already. It is required only for IDE inspection, Logcat UI, Layout or App Inspector, and the debugger.

### 1.2 Required version (official AGP ↔ Studio table, developer.android.com, page updated 2026-12-16)

| Project | Value | Compatible Android Studio |
|---------|-------|---------------------------|
| AGP | **8.13.0** | **Narwhal 3 Feature Drop (2025.1.3) or newer.** Every release up to the current **Rabbit 3 (2026.2.3)**, which supports AGP 7.1–9.5, can open it. |
| compileSdk / targetSdk | **36** | API 36 minimum: Meerkat 2024.3.1 Patch 1 / AGP 8.9.1 (met) |
| Gradle wrapper | **8.14.3** | AGP 8.13 requires Gradle ≥ 8.13 (met) |

**Recommendation:** install the current stable Android Studio from the official tarball at <https://developer.android.com/studio>, extracted to `/opt/android-studio` or `~/android-studio`. This is an owner action and was not done in this phase. Then apply these settings:

| Studio setting | Value | Why |
|----------------|-------|-----|
| Settings → Languages & Frameworks → Android SDK → SDK location | `~/Android/Sdk` | Reuse the qualified SDK (platform 36, build-tools 35.0.0); avoids a second SDK |
| Settings → Build, Execution, Deployment → Build Tools → Gradle → **Gradle JDK** | `/usr/lib/jvm/java-21-openjdk-amd64` (or `JAVA_HOME`) | Matches the CLI build; Capacitor and its plugins need Java 21 |
| **AGP Upgrade Assistant prompt** ("update to AGP 9.x") | **Decline / "Don't ask for this project"** | AGP 9.x needs Gradle 9.x and build-tools 36, which would change tracked build files. That's out of scope. |
| Gradle wrapper update prompt | Decline | Keep wrapper 8.14.3 (verified reproducible) |
| `CAPACITOR_ANDROID_STUDIO_PATH` (optional) | Path to `studio.sh` | Needed for `npx cap open android` if Studio is not at Capacitor's default Linux path |

---

## 2. Project directory to open

| Item | Value |
|------|-------|
| **Open this directory** | **`<repo>/android`** |
| How | Android Studio → **File → Open** (or "Open" on the Welcome screen) → select the `android` folder → *Trust Project* |
| Do **not** | Use *New Project*, *Import Project*, or *Get from VCS*, or open the **repository root** (it has no `settings.gradle`; Studio would not see a Gradle project) |
| Alternative | `npx cap open android` from the repo root (opens the same `android/` folder) |

### 2.1 No duplicate project

Searched the repo (excluding `node_modules`, `build/`, `.next`):

- Exactly **one** Gradle project root: `android/settings.gradle` (modules `:app`, `:capacitor-cordova-android-plugins`, plus Capacitor and plugin modules via `capacitor.settings.gradle`).
- Exactly one app manifest: `android/app/src/main/AndroidManifest.xml`. The other manifest, `android/capacitor-cordova-android-plugins/…`, is Capacitor-generated.
- No `*.iml` files and no `android/.idea/`. Studio has never opened this project, and no second project exists.

### 2.2 Files Android Studio will create on first open

| Path | Gitignored? | Note |
|------|-------------|------|
| `android/local.properties` (`sdk.dir=…`) | **Yes** (`android/.gitignore:27`) | Host-specific; never commit |
| `android/*.iml`, `android/app/*.iml` | **Yes** (`:42`) | |
| `android/.idea/workspace.xml` | **Yes** (`:43`) | |
| `android/.idea/*.xml` (misc, gradle, compiler, …) | **No** | Will appear as untracked. Don't stage them. The owner may add `.idea/` to `android/.gitignore` (not changed here). |
| `android/.kotlin/` | **No** | May appear if Kotlin tooling runs; don't stage |
| `android/.gradle/`, `android/**/build/`, `captures/` | **Yes** | |

**Gradle sync must not change tracked files.** After the first open, check `git status -- android`. Only the untracked `.idea/` files above should appear. Any change to `capacitor.build.gradle` or `capacitor.settings.gradle` means a `cap sync` ran.

---

## 3. Toolchain configuration results

| Requirement | Expected | Found | Result |
|-------------|----------|-------|--------|
| Gradle wrapper | 8.14.3 | `gradle-8.14.3-all.zip` | PASS |
| AGP | 8.13.0 | `com.android.tools.build:gradle:8.13.0` | PASS |
| JDK | 21 | OpenJDK 21.0.13.1, `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64` | PASS |
| SDK platform | android-36 | `~/Android/Sdk/platforms/android-36` | PASS |
| Build tools | 35.0.0 | `~/Android/Sdk/build-tools/35.0.0` | PASS |
| Platform tools / adb | present | adb 1.0.41 (platform-tools 37.0.3) | PASS |
| Node (for `cap sync`) | ≥ 22 | v22.23.5 | PASS |
| Emulator / system images | optional | not installed | N/A (physical device planned) |
| `google-services.json` | optional | absent | N/A (push notifications not configured; plugin not applied) |

---

## 4. Capacitor and native plugins

| Package | Required | Installed | Gradle project | Registered |
|---------|----------|-----------|----------------|------------|
| `@capacitor/core` / `android` / `cli` | 8.5.2 | 8.5.2 / 8.5.2 / 8.5.2 | `:capacitor-android` | PASS |
| `@aparajita/capacitor-biometric-auth` | registered | 10.0.0 | `:aparajita-capacitor-biometric-auth` | PASS |
| `@aparajita/capacitor-secure-storage` | registered | 8.0.1 | `:aparajita-capacitor-secure-storage` | PASS |
| `@capacitor/app` | registered | 8.0.0 | `:capacitor-app` | PASS |

- Registration is enforced by `assessCapacitorPluginRegistration` (10S.47) in `verify:android-release-pipeline` and the build runner.
- The 10S.47 AAB's `capacitor.plugins.json` lists the same 3 plugins.
- How the app uses them (from `lib/biometric-session/`):
  - `BiometricAuth.checkBiometry()`.
  - `BiometricAuth.authenticate({ allowDeviceCredential: true })` for enroll and unlock.
  - `SecureStorage.get/set/remove` for keys `mdb.biometric.enrollment.v1` and `mdb.biometric.session.v1`.
  - `App.addListener("appStateChange")` for lock on background and resume.

---

## 5. Manifest, application ID, permissions, variants

### 5.1 Identity

| Field | Value |
|-------|-------|
| `namespace` / `applicationId` | `com.digitalmusicdatabase.app` (same in `capacitor.config.ts` `appId` and `strings.xml`) |
| App name | Music Data Base |
| `versionCode` / `versionName` | 1 / 1.0.0 |
| `minSdk` / `targetSdk` / `compileSdk` | 24 / 36 / 36 |
| Entry | `com.digitalmusicdatabase.app.MainActivity extends BridgeActivity` (`singleTask`, exported launcher) |
| WebView content | Remote: `server.url = https://www.digitalmusicdatabase.com`, `cleartext: false`, `androidScheme: https`. **The debug app loads live Production.** |

### 5.2 Merged release manifest (from the 10S.47 build intermediates)

| Permission | Source |
|------------|--------|
| `android.permission.INTERNET` | app manifest |
| `android.permission.USE_BIOMETRIC` | app manifest + biometric plugin |
| `android.permission.USE_FINGERPRINT` | biometric plugin (legacy, for API < 28) |
| `com.digitalmusicdatabase.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | AndroidX (auto-generated, signature-level) |

There are no location, camera, microphone, contacts, storage, notification, or phone permissions.

| Component | Exported |
|-----------|----------|
| `MainActivity` | true (launcher) |
| `androidx.core.content.FileProvider` (`${applicationId}.fileprovider`) | false |
| `com.aparajita.capacitor.biometricauth.AuthActivity` | false |
| `androidx.startup.InitializationProvider` | false |
| `androidx.profileinstaller.ProfileInstallReceiver` | true (standard AndroidX; protected by `DUMP` permission) |

### 5.3 Build variants (from `gradlew :app:tasks --all`; nothing was built)

| Variant | Config | Signing | Tasks available |
|---------|--------|---------|-----------------|
| **debug** | AGP default (`debuggable true`; no `applicationIdSuffix`) | AGP **debug keystore** `~/.android/debug.keystore`, currently **absent**; AGP creates it on the first debug build | `assembleDebug`, `bundleDebug`, **`installDebug`**, `uninstallDebug` |
| **release** | `minifyEnabled false`, `debuggable false` | Upload key only through `MDB_ANDROID_UPLOAD_*` env (`mdb-release-signing.gradle`); unsigned otherwise | `assembleRelease`, `bundleRelease`, `uninstallRelease`. **No `installRelease`**, correctly, because release is unsigned. |

The Gradle query left tracked `android/` files and checksums unchanged and did not create a debug keystore.

### 5.4 Observations (not changed — review before public release)

1. **`android:allowBackup="true"`** with no `dataExtractionRules` or `fullBackupContent`. The app keeps biometric session material in secure storage, which is encrypted with Android Keystore keys that don't migrate. Restored data on a new device may be unreadable, or could carry stale enrollment flags. Recommend an explicit backup exclusion review before P0-5.
2. **Debug and release share an `applicationId`.** A debug install on the A32 must be uninstalled before a Play-signed build can install (signature mismatch), and vice versa.
3. **The debug app targets Production**, as `capacitor.config.ts` is shared. Device tests therefore exercise live Production. Beta payment locks are active and verified there; testers must not attempt purchases (§6, step G).

---

## 6. Physical-device checklist — Samsung Galaxy A32 5G (SM-A326U)

**Status: NOT PERFORMED.** Every item is pending.

The model comes from [10S.24](./phase-10s24-android-9d-hardware-acceptance-record.md). The device's Android version has **not** been recorded in any audit.

Record results as PASS, FAIL, or N/A, with screenshots kept **outside git**. Don't record IMEI, serial number, phone number, or account identifiers.

**A. Device preparation (owner)**

| # | Step | Expected |
|---|------|----------|
| A1 | Settings → About phone → Software information: record **Android version**, **One UI version**, security patch | Android ≥ 7.0 (minSdk 24); value recorded |
| A2 | Tap *Build number* ×7 → Developer options → enable **USB debugging** | Enabled |
| A3 | Confirm at least one fingerprint is enrolled and a screen lock (PIN/pattern/password) is set | Required for biometric and device-credential tests |
| A4 | Connect a USB-C **data** cable; allow the "Allow USB debugging?" RSA prompt (optionally "Always allow from this computer") | `adb devices` shows the device as `device`, not `unauthorized` or `no permissions` |

**B. Install (debug build, after owner approves §7 item 3)**

| # | Step | Expected |
|---|------|----------|
| B1 | `source ~/.config/mdb-android/build-env.sh && cd android && bash ./gradlew installDebug` (or Run ▶ in Studio) | `BUILD SUCCESSFUL`; app installed |
| B2 | Launcher shows **Music Data Base** icon; app opens to splash, then site | No crash; splash shows, then content loads |
| B3 | `adb shell dumpsys package com.digitalmusicdatabase.app \| grep -E "versionName\|targetSdk"` | versionName 1.0.0, targetSdk 36 |

**C. Shell and navigation**

| # | Step | Expected |
|---|------|----------|
| C1 | Production home loads over HTTPS inside the app (no browser hand-off) | `www.digitalmusicdatabase.com` content |
| C2 | Hardware or gesture **Back** from an inner page | Navigates back; on root, app backgrounds or exits without crash |
| C3 | Rotate the device; switch dark and light mode | No reload loop or crash (activity handles `orientation\|uiMode` config changes) |
| C4 | Airplane mode, then relaunch | Graceful offline error, no crash; recovers when online |
| C5 | Desktop and mobile chrome layout unchanged (responsive stability lock) | Sidebar, topbar, and player match mobile web |

**D. Authentication**

| # | Step | Expected |
|---|------|----------|
| D1 | Sign in with a **test or owner** account | Session established |
| D2 | Kill app (recents swipe), relaunch | Session persists or biometric gate appears, per design |
| D3 | Sign out | Session cleared |

**E. Biometric unlock (biometric-auth + secure-storage + app)**

| # | Step | Expected |
|---|------|----------|
| E1 | Enable biometric unlock in account settings | System prompt "Confirm your identity to enable biometric unlock"; enrollment saved |
| E2 | Background the app, then resume (`appStateChange`) | Gate shows "Unlock your Music Data Base session" |
| E3 | Unlock with **fingerprint** | Session restored |
| E4 | Cancel the prompt | Stays locked; no session leak; retry available |
| E5 | Use **PIN or pattern fallback** (`allowDeviceCredential: true`) | Unlock succeeds |
| E6 | Wrong finger ×5 | System lockout handled; device-credential fallback works |
| E7 | Remove all fingerprints in Settings, then resume the app | Graceful degradation (credential fallback or re-login), no crash |
| E8 | Disable biometric unlock, background, resume | No gate; stored session keys removed |

**F. Media and downloads**

| # | Step | Expected |
|---|------|----------|
| F1 | Play a song; lock screen; unlock | Playback behavior matches the mobile web baseline |
| F2 | Free ringtone acquisition and download (owner-confirmed published Production row) | File saved; plays outside the app (repeat 9D inside the native shell) |
| F3 | Private media (songs and video) | Plays only when entitled; no public bucket URLs |

**G. Beta payment locks (must remain locked)**

| # | Step | Expected |
|---|------|----------|
| G1 | Open subscription plans | Locked state shown ("coming at full launch"); **no Stripe checkout opens** |
| G2 | Open paid ringtone purchase | Locked; no charge path |
| G3 | Open sponsor checkout | Locked; no charge path |
| G4 | Creator payout request | Locked (`PAYOUT_REQUESTS_LOCKED`) |

**Do not complete any payment form.**

**H. Stability and evidence**

| # | Step | Expected |
|---|------|----------|
| H1 | `adb logcat --pid=$(adb shell pidof com.digitalmusicdatabase.app)` during A–G | No `FATAL EXCEPTION` or ANR |
| H2 | 10-minute session with backgrounding | No crash; memory stable |
| H3 | `bash ./gradlew uninstallDebug` when done (or keep for retests) | Clean removal |

---

## 7. Missing prerequisites (debug install and runtime testing)

| # | Prerequisite | Status | Owner action |
|---|--------------|--------|--------------|
| 1 | **Android Studio** | **Missing** | Install current stable from the official site (§1.2). Needed for the IDE and debugger only; the CLI install path works without it. |
| 2 | **adb USB permission for Samsung (vendor `04e8`)** | **Missing.** No `51-android`-style udev rule found. User is already in `plugdev`. No Samsung device currently connected. | Install the distro rules package `android-sdk-platform-tools-common` (provides `51-android.rules`, `GROUP="plugdev"`), then `sudo udevadm control --reload-rules`, then replug. Without it, `adb devices` reports `no permissions`. |
| 3 | **Debug signing keystore** | Absent. AGP auto-creates `~/.android/debug.keystore` (well-known non-secret debug key, outside the repo) on the first debug build. | **Owner confirmation needed.** This phase prohibited signing-key creation, so no debug build was run. It is not an upload or release key. |
| 4 | Phone USB debugging + RSA authorization | Unknown (device not connected) | §6 A2–A4 |
| 5 | Fingerprint + screen lock enrolled | Unknown | §6 A3 |
| 6 | Device Android version recorded | **Not recorded in any audit** | §6 A1 |
| 7 | Capacitor web assets / scaffold | Present (10S.47 sync) | None. `npm run build:android:bundle:validation` re-syncs if needed. |

---

## 8. Repository checks

| Command | Exit | Result |
|---------|-----:|--------|
| `npm run verify:android-build-host` | **0** | `ANDROID_BUILD_HOST_QUALIFIED=yes`, 0 fails |
| `npm run verify:android-release-pipeline` | **0** | both unit tests PASS; `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | **0** | 28/28 |
| `npm run verify:public-beta-locks` | **0** | payment-freeze, subscription lock, ringtone lock, ringtone owner-lock all passed; 0 network attempts (run under the 10S.49 network guard) |

Read-only inspection also covered:
- `gradlew :app:tasks --all` (variant listing; tracked files unchanged; no keystore created);
- the official AGP and Studio compatibility table (developer.android.com);
- manifest and merged manifest, `build.gradle`, `variables.gradle`, `settings.gradle`, the wrapper, `capacitor.config.ts`, and installed package versions;
- `lsusb` (no Samsung device) and udev rules.

---

## 9. Blockers

| Blocker | Scope | Status |
|---------|-------|--------|
| Physical-device validation (§6) | Native-app acceptance on SM-A326U | **Not performed**: needs §7 items 2–6, and item 1 for IDE work |
| Debug keystore auto-creation | First debug build | Owner confirmation |
| `allowBackup` / secure-storage review | Pre-release hardening | Open observation (§5.4) |
| **P0-5** | Play submission | **BLOCKED**: owner upload key, signed AAB, Play Console listing and Data Safety |

---

## 10. Git impact

| Category | Before 10S.50 | After 10S.50 |
|----------|---------------|--------------|
| HEAD | `0f788aa…` | `0f788aa…` |
| Modified tracked | 29 (+584/−254) | 29 (+584/−254), unchanged |
| Untracked | 222 | 223 (+ this document) |
| Staged | 0 | 0 |

**Files changed:** `docs/audits/phase-10s50-android-studio-device-readiness.md` (new). No other file was created or modified.

- No Android Studio project files were created, no `local.properties`, and no debug keystore.
- No stage, commit, push, merge, or deployment. No signing keys or Play Console changes.
- No production database writes or migrations. Payment and beta locks are unchanged.

**Android public release remains ON HOLD.**
