# Phase 10S.38 — Android build pipeline audit & validation

**Branch:** `fix/phase-10r-private-media-delivery` @ **`0f788aa`**  
**10S.37 scope:** env signing gradle, build driver, `lib/android-release-pipeline.mjs`, npm scripts.

---

## Audit summary

| Area | Finding | Action |
|------|---------|--------|
| Secret logging | No passwords in scripts/logs | **OK** |
| Keystore in repo | Risk if path inside clone | **Fixed** — `assessUploadKeystorePathSafety` rejects in-repo paths; requires absolute path |
| Weak AAB zip check |任意 ZIP with `manifest/` could pass | **Fixed** — requires `BundleConfig.pb` + base module entries |
| Debug signing on release | Could ship debug | **Checked** — static deny `signingConfigs.debug` on release |
| Prerequisite silence | Failed late on JDK | **Fixed** — `PREREQ` lines + exit **3** before Gradle when JDK/SDK missing |
| Validation vs signed | Conflation risk | **Explicit** `BUILD_MODE` + `PLAY_SUBMISSION_READY=no` for validation |
| Upload env path | Relative paths unsafe | **Fixed** — absolute path only |

**No credentials committed.** Gradle reads env at build time only.

---

## Regression tests (10S.38)

- In-repo keystore path rejected  
- Weak ZIP without `BundleConfig.pb` rejected  
- Valid AAB-shaped buffer accepted  
- Prerequisites / modes helpers  

`npm run verify:android-release-pipeline` → **exit 0**

---

## Environment (agent host)

| Tool | Version / state |
|------|-----------------|
| Node | v20.20.2 — **below** Capacitor sync requirement (≥22) |
| JDK | **Not available** (`JAVA_HOME` unset) |
| Android SDK | **Not available** (`ANDROID_HOME` unset) |
| Upload signing env | **Not set** (expected) |

### Commands & exit codes (this host)

| Command | Exit | Outcome |
|---------|------|---------|
| `npm run verify:android-release-pipeline` | **0** | Static + unit PASS |
| `node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync` | **3** | `NATIVE_BUILD=BLOCKED` (JDK/SDK) — **no AAB** |
| `node scripts/build-android-release-bundle.mjs` | **2** | `PLAY_UPLOAD_SIGNED_BUILD=BLOCKED` (signing env) |

**AAB produced:** **No**  
**AAB signed:** **N/A**  
**bundletool:** Not run (no artifact)

---

## Equipped owner machine — exact commands

```bash
# Prerequisites: Node >= 22, JDK 17+, ANDROID_HOME with platforms + build-tools

cd /path/to/music-data-base-
npm run verify:android-release-pipeline          # expect exit 0

# Validation-only (NOT Play-submission-ready; may be unsigned Gradle output):
npm run build:android:bundle:validation            # exit 0 only if JDK+SDK present

# Play upload key path (owner env; keystore OUTSIDE repo clone):
export MDB_ANDROID_UPLOAD_KEYSTORE_PATH=/secure/path/upload.keystore
export MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD='***'
export MDB_ANDROID_UPLOAD_KEY_ALIAS='upload'
npm run build:android:bundle                       # cap sync + signed bundleRelease

# Optional deeper AAB check if bundletool installed:
bundletool validate --bundle=android/app/build/outputs/bundle/release/app-release.aab
```

---

## P0-5 status

| Layer | Verdict |
|-------|---------|
| Repo pipeline + audit hardening | **Improved** (10S.38) |
| Signed AAB artifact evidence | **NOT_VERIFIED** (no build on this host) |
| Play Console / listing | **BLOCKED** (owner) |

**P0-5 overall:** **BLOCKED** — not upgraded to PASS.

---

*End Phase 10S.38.*