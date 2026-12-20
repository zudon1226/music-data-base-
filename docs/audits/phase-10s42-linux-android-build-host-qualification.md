# Phase 10S.42 — Linux Android build host qualification

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**Host:** Linux Mint **22.3** (Ubuntu 24.04 base), kernel `7.0.0-44-generic`, x86_64  
**Date:** 2026-12-17  

**Scope:** Read-only inspection. No package installs, no env changes, no signed build, no Production/staging changes.

---

## 1. Prerequisite matrix

| # | Check | Status | Evidence |
|---|--------|--------|----------|
| 1 | Linux distro / version | **PASS** | `PRETTY_NAME=Linux Mint 22.3` |
| 2 | Node.js / npm (active shell) | **BLOCKED** | Active **v20.20.2**, npm **10.8.2** (nvm default → 20). **v22.23.5** installed via nvm but not active in default shell. |
| 3 | JDK / `JAVA_HOME` | **MISSING** | `java` / `javac` not on PATH; `JAVA_HOME` unset; no OpenJDK under `/usr/lib/jvm` on scan. |
| 4 | Android SDK / env | **MISSING** | `ANDROID_HOME` and `ANDROID_SDK_ROOT` unset; no SDK at `~/Android/Sdk` or other common paths. |
| 5 | Platform 36 + build-tools (AGP 8.13) | **BLOCKED** | Project `compileSdk` / `targetSdk` **36** (`android/variables.gradle`). AGP **8.13.0**, Gradle wrapper **8.14.3**. Packages cannot be verified until SDK root exists. |
| 6 | Gradle wrapper | **PASS** (file) / **BLOCKED** (run) | `android/gradlew` present; not executable (`+x` off). `bash gradlew --version` fails: no Java. Build driver uses `bash gradlew`. |
| 7 | bundletool | **MISSING** | Not on PATH; no `bundletool.jar` on standard paths. Optional post-AAB validation only. |
| 8 | Disk space | **PASS** | Root/home: **~788 GB** free on **916 GB** (~10% used). |
| 9 | Capacitor Android sync (host) | **BLOCKED** | `cap_sync_ok=false` with Node 20. Repo static `verify:capacitor-android` → **28/28 PASS** (project config only). |
| 10 | Upload-signing env (presence) | **MISSING** | `MDB_ANDROID_UPLOAD_KEYSTORE_PATH` **UNSET** · `MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD` **UNSET** · `MDB_ANDROID_UPLOAD_KEY_ALIAS` **UNSET** · `MDB_ANDROID_UPLOAD_KEY_PASSWORD` **UNSET** |

No secret values were read or logged.

---

## 2. Pipeline probe (executed)

```text
node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync
```

| Field | Value |
|-------|--------|
| Exit | **3** |
| `native_bundle_build_ok` | **false** |
| `available_modes` | **none** (with Node 20 active) |
| `NATIVE_BUILD` | **BLOCKED** — JDK + SDK |

Gradle **not** invoked. No AAB produced. No signed build attempted.

---

## 3. Project Android targets (reference)

| Setting | Value |
|---------|--------|
| `applicationId` | `com.digitalmusicdatabase.app` |
| `minSdk` | 24 |
| `compileSdk` / `targetSdk` | **36** |
| Android Gradle Plugin | **8.13.0** |
| Gradle wrapper | **8.14.3** |
| Capacitor sync Node floor | **≥ 22** (`lib/android-release-pipeline.mjs`) |

---

## 4. Verdict

| Goal | Result |
|------|--------|
| Validation AAB on this host | **BLOCKED** — JDK + SDK |
| Play upload-signed AAB | **BLOCKED** — JDK + SDK + signing env + Node 22 for full cap-sync path |
| **P0-5** native evidence | **Not achievable** until host prepared |

**Android public release:** **ON HOLD** (unchanged).

---

## 5. Follow-up

Owner-run preparation and re-qualification procedure: [Phase 10S.43](./phase-10s43-linux-android-build-host-preparation.md).

---

*Inspection only. Do not treat this document as evidence of a successful AAB build.*