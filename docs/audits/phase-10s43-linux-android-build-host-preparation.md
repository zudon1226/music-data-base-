# Phase 10S.43 — Linux Android build host preparation

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**OS target:** Linux Mint **22.3** (same host as [10S.42](./phase-10s42-linux-android-build-host-qualification.md))  
**Date:** 2026-12-17  

**Scope:** Document owner-run steps only. **No** package installs, machine-wide config changes, signing keys, upload secrets, signed builds, or Production/staging changes were performed in this phase.

**Android public release:** **ON HOLD** until **P0-5** and all other mandatory gates pass.

---

## 1. Prior qualification snapshot

[10S.42](./phase-10s42-linux-android-build-host-qualification.md): JDK **MISSING**, SDK **MISSING**, Node default **20** (22 installed via nvm), disk **PASS**, signing env **MISSING**.

---

## 2. Node 22 — activation and project verification

### 2.1 Why Node 22

`lib/android-release-pipeline.mjs` requires **Node ≥ 22** for `npx cap sync android` on the release path. JDK/SDK are separate requirements for Gradle `bundleRelease`.

### 2.2 Activation (every new shell)

This host already has **v22.23.5** under nvm. Default nvm alias is still **20** — activate 22 explicitly for Android work:

```bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"

nvm use 22
node -v    # expect v22.x
npm -v
```

**Optional (owner choice, user-wide):** persist default for interactive shells:

```bash
nvm alias default 22
```

Or add only to Android build sessions via a private env file (see §5), not committed to the repo.

### 2.3 Verified under Node 22 (10S.43 — no JDK/SDK yet)

Executed on this machine after `nvm use 22`:

| Command | Exit | Result |
|---------|------|--------|
| `assessNodeForCapacitorSync()` | — | `ok=true`, `major=22`, `version=v22.23.5` |
| `npm run verify:android-release-pipeline` | **0** | `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | **0** | **28/28 PASS** |
| `node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync` | **3** | `cap_sync_ok=true`, `NATIVE_BUILD=BLOCKED` (JDK/SDK only) |
| `available_modes` (with Node 22) | — | `cap-sync-android` (not yet `validation-bundle`) |

**Conclusion:** Repo scripts and Capacitor **foundation** checks pass under Node 22. Native bundle build remains blocked until OpenJDK + SDK are installed and env vars are set.

---

## 3. Owner-run installation — Linux Mint 22.3

**Layout policy (required):**

| Asset | Location | In repo? |
|-------|----------|----------|
| Android SDK | e.g. `$HOME/Android/Sdk` | **No** |
| Upload keystore (later) | e.g. `$HOME/secure/mdb-android/upload.keystore` | **No** |
| Private env file | e.g. `$HOME/secure/mdb-android/build-env.sh` | **No** |
| Node (nvm) | `$HOME/.nvm` | **No** |

Do **not** place SDK or keystores inside the git clone. Pipeline rejects keystore paths inside the repo root.

### 3.1 OpenJDK 21

```bash
sudo apt update
sudo apt install -y openjdk-21-jdk
```

Confirm:

```bash
java -version
javac -version
dirname "$(readlink -f "$(which java)")"
# Typical JAVA_HOME on Mint/Ubuntu amd64:
# /usr/lib/jvm/java-21-openjdk-amd64
```

### 3.2 Android command-line tools + SDK packages

Install SDK root **outside** the repository:

```bash
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}"
mkdir -p "$ANDROID_SDK_ROOT/cmdline-tools"

cd /tmp
wget -O commandlinetools-linux.zip \
  https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
unzip -q commandlinetools-linux.zip
rm -rf "$ANDROID_SDK_ROOT/cmdline-tools/latest"
mv cmdline-tools "$ANDROID_SDK_ROOT/cmdline-tools/latest"
rm -f commandlinetools-linux.zip
```

Install packages required by this project (**platform 36**, **build-tools for AGP 8.13**, **platform-tools**):

```bash
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}"
export ANDROID_HOME="$ANDROID_SDK_ROOT"
export PATH="$ANDROID_SDK_ROOT/cmdline-tools/latest/bin:$ANDROID_SDK_ROOT/platform-tools:$PATH"

yes | sdkmanager --licenses

sdkmanager \
  "platform-tools" \
  "platforms;android-36" \
  "build-tools;35.0.0"
```

**Build-tools note:** AGP **8.13.0** with `compileSdk 36` is satisfied by **build-tools 35.0.0** (minimum stable line for current AGP 8.x). If `sdkmanager --list` shows **build-tools;36.0.0** (or newer stable 36.x), you may install that **instead of or in addition to** 35.0.0; Gradle uses the newest compatible installed version.

Verify installed trees:

```bash
ls "$ANDROID_SDK_ROOT/platforms"
ls "$ANDROID_SDK_ROOT/build-tools"
test -x "$ANDROID_SDK_ROOT/platform-tools/adb" && echo "platform-tools OK"
```

### 3.3 Optional — bundletool (post-AAB only)

Not required for `bundleRelease`. Install outside repo when you want structural validation:

```bash
mkdir -p "$HOME/Android/tools"
cd "$HOME/Android/tools"
wget -O bundletool.jar \
  https://github.com/google/bundletool/releases/latest/download/bundletool-all.jar
# Run: java -jar "$HOME/Android/tools/bundletool.jar" validate --bundle=/path/to/app-release.aab
```

---

## 4. Environment configuration (private file)

Create **`$HOME/secure/mdb-android/build-env.sh`** (paths are examples — adjust for your user):

```bash
#!/usr/bin/env bash
# MDB Android native build — DO NOT commit. DO NOT source in CI logs.

export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
nvm use 22

export JAVA_HOME="/usr/lib/jvm/java-21-openjdk-amd64"
export PATH="$JAVA_HOME/bin:$PATH"

export ANDROID_SDK_ROOT="$HOME/Android/Sdk"
export ANDROID_HOME="$ANDROID_SDK_ROOT"
export PATH="$ANDROID_SDK_ROOT/cmdline-tools/latest/bin:$ANDROID_SDK_ROOT/platform-tools:$PATH"

# Upload signing — set ONLY when running Play-signed build (10S.43 does NOT set these):
# export MDB_ANDROID_UPLOAD_KEYSTORE_PATH="$HOME/secure/mdb-android/upload.keystore"
# export MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD='…'
# export MDB_ANDROID_UPLOAD_KEY_ALIAS='…'
# export MDB_ANDROID_UPLOAD_KEY_PASSWORD='…'   # optional; defaults to store password
```

```bash
chmod 700 "$HOME/secure/mdb-android"
chmod 600 "$HOME/secure/mdb-android/build-env.sh"
```

**Per build session:**

```bash
source "$HOME/secure/mdb-android/build-env.sh"
cd <repo>
```

---

## 5. Verification commands (after owner installs §3–4)

Run in order. Expect **exit 0** only when JDK + SDK are correct. Still **no** signed Play build in this phase.

```bash
source "$HOME/secure/mdb-android/build-env.sh"

# Toolchain
node -v          # v22.x
java -version    # openjdk 21
echo "JAVA_HOME=$JAVA_HOME"
echo "ANDROID_SDK_ROOT=$ANDROID_SDK_ROOT"
test -d "$ANDROID_SDK_ROOT/platforms/android-36" && echo "platform-36 OK"
test -d "$ANDROID_SDK_ROOT/build-tools/35.0.0" && echo "build-tools-35.0.0 OK"

cd <repo>

npm run verify:android-release-pipeline
npm run verify:capacitor-android

# Prereq report — expect native_bundle_build_ok=true when JDK+SDK OK
node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync
# Target: exit 0 (not 3). Still NOT Play-submission-ready until upload signing.

# Optional: Gradle wrapper version (downloads Gradle 8.14.3 first time; needs network)
cd android && bash ./gradlew --version && cd ..
```

**Optional hygiene (owner-approved repo change only):** `chmod +x android/gradlew` — build driver already uses `bash gradlew`.

### 5.1 Validation AAB (owner phase after re-qualification — not 10S.43)

When prerequisites pass and you explicitly authorize a **validation-only** native build (unsigned / not Play-upload-ready):

```bash
source "$HOME/secure/mdb-android/build-env.sh"
cd <repo>
npm run build:android:bundle:validation
```

Record artifact path: `android/app/build/outputs/bundle/release/app-release.aab`.

**Do not** run `npm run build:android:bundle` until upload-key env is configured on a secure path **outside** the clone — that path produces a Play-signed bundle and is out of scope for preparation-only.

---

## 6. Re-qualification checklist (Phase 10S.44+)

After owner completes §3–5, re-run the [10S.42](./phase-10s42-linux-android-build-host-qualification.md) matrix and update statuses:

| # | Target status |
|---|----------------|
| 2 Node active ≥ 22 | **PASS** |
| 3 JDK + `JAVA_HOME` | **PASS** |
| 4 SDK env + directories | **PASS** |
| 5 `android-36` + build-tools | **PASS** |
| 6 Gradle wrapper runs | **PASS** |
| 9 `cap_sync_ok` + `native_bundle_build_ok` | **PASS** |
| 10 Signing env | **MISSING** until P0-5 owner sets vars (no keys in 10S.43) |

**P0-5** remains **BLOCKED** until signed AAB + Play Console evidence exists.

---

## 7. Safety (unchanged)

- **Beta payment / release locks:** not modified.
- **Production / staging:** no writes, deploys, or migrations.
- **Signing:** no keystore creation; no `MDB_ANDROID_UPLOAD_*` values in git or this doc.

---

*Preparation documented in-repo; execution is owner-run on the Linux Mint host.*