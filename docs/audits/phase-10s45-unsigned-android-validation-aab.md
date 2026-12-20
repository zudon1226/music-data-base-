# Phase 10S.45 — Unsigned Android validation AAB

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**Host:** Linux Mint 22.3, x86_64  
**Timestamp:** **2026-12-17 21:26:29 EST (UTC-05:00)**  
**Prior evidence:** [10S.43](./phase-10s43-linux-android-build-host-preparation.md), [10S.44](./phase-10s44-android-host-qualification-audit.md)

---

## 1. Authorization and scope

- **Owner authorization:** Explicitly authorized running the **unsigned Android validation bundle build** (`npm run build:android:bundle:validation`) as a local build-validation exercise only.
- **Out of scope (enforced):** No signing key or keystore generation/import, no Play Console changes or uploads, no `git add`/`commit`/`push`/`merge`, no deployment, no Production or Supabase mutations, and no application/script edits to force a pass.

---

## 2. Branch and HEAD

| Item | Expected | Observed |
|------|----------|----------|
| Branch | `fix/phase-10r-private-media-delivery` | `fix/phase-10r-private-media-delivery` |
| HEAD | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` |
| Staged files | `0` | `0` |

---

## 3. Host qualification evidence

After `source "$HOME/.config/mdb-android/build-env.sh"`, `npm run verify:android-build-host` passed all 15 checks (exit **0**):

| Check | Result | Detail |
|-------|--------|--------|
| Node for Capacitor sync | **PASS** | `v22.23.5` (requires `>=22`) |
| JDK `java` runnable | **PASS** | `openjdk version "17.0.21.1" 2026-11-17` |
| `JAVA_HOME` configured & valid | **PASS** | `/usr/lib/jvm/java-17-openjdk-amd64` |
| Gradle wrapper version & `android/gradlew` | **PASS** | `gradle-8.14.3` |
| `ANDROID_HOME` / `ANDROID_SDK_ROOT` & root dir | **PASS** | `$HOME/Android/Sdk` |
| `cmdline-tools/latest` | **PASS** | present |
| `platforms/android-36` (`compileSdk 36`) | **PASS** | installed prior to this phase |
| `build-tools/35.0.0` | **PASS** | installed prior to this phase |
| `platform-tools/adb` | **PASS** | present |
| SDK license file recorded | **PASS** | `android-sdk-license present` |
| `native_bundle_build_ok` | **PASS** | `host can run bundleRelease` |
| Gradle wrapper executes | **PASS** | `gradlew --version` |

Summary markers:

```text
ANDROID_BUILD_HOST_QUALIFICATION_FAILS=0
ANDROID_BUILD_HOST_QUALIFIED=yes
VERIFY_HOST_EXIT=0
```

---

## 4. Build command and exit code

**Command executed:**

```bash
source "$HOME/.config/mdb-android/build-env.sh"
npm run build:android:bundle:validation
# expands to: node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync
```

| Field | Observed value |
|-------|----------------|
| Exit code | **1** (`VALIDATION_BUILD_EXIT=1`) |
| Prerequisite gate | **Passed** (`native_bundle_build_ok=true`, `available_modes=validation-bundle,cap-sync-android`) |
| Build mode | `validation-only (unsigned or debug-signed by Gradle — NOT Play-submission-ready)` |
| Capacitor sync | `CAP_SYNC=skipped` (per `--skip-cap-sync` in `package.json`) |
| Gradle invocation | `bash android/gradlew bundleRelease` — failed during `:app` script configuration in 1m 24s |

**Observed Gradle failure (exact):**

```text
FAILURE: Build failed with an exception.

* Where:
Script '.../android/app/capacitor.build.gradle' line: 10

* What went wrong:
A problem occurred evaluating script.
> Could not read script '.../android/capacitor-cordova-android-plugins/cordova.variables.gradle' as it does not exist.

BUILD FAILED in 1m 24s
gradlew bundleRelease failed (exit 1)
```

Execution stopped immediately at this first genuine blocker per phase safeguards.

---

## 5. AAB artifact & bundle structure validation

| Item | Result |
|------|--------|
| Expected path | `android/app/build/outputs/bundle/release/app-release.aab` |
| Produced? | **No** (`AAB: NOT PRODUCED`) |
| File size | **N/A** |
| SHA-256 | **N/A** |
| Bundle ZIP / `BundleConfig.pb` / `bundletool` checks | **Not run** — build failed at Gradle configuration before packaging; `verify:android-release-pipeline` confirms `not built in this environment` |

---

## 6. Signing status

- **Signing credentials used:** **None.**
- **Environment presence check (values never read):**
  - `MDB_ANDROID_UPLOAD_KEYSTORE_PATH=UNSET`
  - `MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD=UNSET`
  - `MDB_ANDROID_UPLOAD_KEY_ALIAS=UNSET`
  - `MDB_ANDROID_UPLOAD_KEY_PASSWORD=UNSET`
- **Pipeline state:** `upload_signing_ready=false`; `mdb-release-signing.gradle` left `release.signingConfig` unset; no keystore was created, imported, or referenced.

---

## 7. Verification test results

| Command | Exit | Result |
|---------|------|--------|
| `npm run verify:android-build-host` | **0** | `ANDROID_BUILD_HOST_QUALIFICATION_FAILS=0`, `ANDROID_BUILD_HOST_QUALIFIED=yes` |
| `npm run verify:android-release-pipeline` | **0** | `android-release-pipeline.test.mjs PASS`, `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | **0** | `Capacitor Android foundation: PASS (28/28)` (including beta subscription, ringtone, and sponsor lock checks) |

---

## 8. Git working-tree impact

| Category | Before 10S.45 | After 10S.45 | Notes |
|----------|---------------|--------------|-------|
| Modified tracked files | `26` | `26` | Unchanged (`+569 / -253`) |
| Staged files | `0` | `0` | Nothing staged |
| Untracked files (`--untracked-files=all`) | `213` | `214` | Only `docs/audits/phase-10s45-unsigned-android-validation-aab.md` added |
| New gitignored directories | — | `android/.gradle/`, `android/build/` | Created by Gradle daemon/configuration; matched by `android/.gitignore` lines 23–24 (`!!`) |

All pre-existing WIP and untracked files were preserved untouched.

---

## 9. Root-cause diagnosis, remaining blockers, and smallest safe next step

### Blocker 1 (hit immediately — caused exit 1): Capacitor Android sync never run in this clone

- `android/.gitignore` ignores Capacitor-generated directories/files:
  - `android/capacitor-cordova-android-plugins/` (line 93)
  - `android/app/src/main/assets/public` (line 96)
  - `android/app/src/main/assets/capacitor.config.json` & `capacitor.plugins.json` (lines 99–100)
  - `android/app/src/main/res/xml/config.xml` (line 101)
- Because `npm run build:android:bundle:validation` passes `--skip-cap-sync`, `npx cap sync android` was skipped even though Node `v22.23.5` (`cap_sync_ok=true`) and `www/index.html` are present.
- `android/app/capacitor.build.gradle` line 10 (`apply from: "../capacitor-cordova-android-plugins/cordova.variables.gradle"`) therefore failed immediately.

### Blocker 2 (verified ahead of compile): Capacitor 8 targets Java 21 while active `JAVA_HOME` is JDK 17

Read-only inspection of the Capacitor 8.5.2 and plugin Gradle files shows `JavaVersion.VERSION_21` across all native modules:

- `android/app/capacitor.build.gradle` lines 5–6 (`sourceCompatibility JavaVersion.VERSION_21` / `targetCompatibility JavaVersion.VERSION_21`)
- `node_modules/@capacitor/android/capacitor/build.gradle` lines 66–67 (`JavaVersion.VERSION_21`)
- `node_modules/@aparajita/capacitor-biometric-auth/android/build.gradle` lines 41–42 (`JavaVersion.VERSION_21`)
- `node_modules/@aparajita/capacitor-secure-storage/android/build.gradle` lines 39–40 (`JavaVersion.VERSION_21`)

With `JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64` (OpenJDK `17.0.21.1`), `javac` will reject `targetCompatibility = 21` (`invalid target release: 21`) once Gradle advances past `:app` configuration into Java compilation.

### Smallest safe next action (recommended)

1. **Install OpenJDK 21** on the Linux host (per [10S.43 §3.1](./phase-10s43-linux-android-build-host-preparation.md)) and update `$HOME/.config/mdb-android/build-env.sh` so `JAVA_HOME="/usr/lib/jvm/java-21-openjdk-amd64"` (still outside Git, no secrets).
2. **Generate the gitignored Capacitor Android scaffold** before (or during) the validation bundle run—either:
   - Run `npm run cap:sync:android` (`npx cap sync android`, which populates only gitignored paths under `android/` from `www/` + `capacitor.config.ts`) and then re-run `npm run build:android:bundle:validation`, **or**
   - Run `node scripts/build-android-release-bundle.mjs --validation-only` (without `--skip-cap-sync`).
3. **Other release gates (unchanged):** **P0-5** (owner upload keystore outside repo + signed AAB + Play Console package), **Video B5**, and owner live marketplace/entitlement probes (**M1/M2/R1**).

---

## 10. Release status

- **Android public release remains ON HOLD.**
- **P0-1 – P0-4:** **PASS** (unchanged).
- **P0-5:** **BLOCKED** (validation AAB not yet produced; Play signing and Play Console submission remain unauthorized and unexecuted).
