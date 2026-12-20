# Phase 10S.47 — Reproducible Android bundle build and validation hardening

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**Host:** Linux Mint 22.3, x86_64 · JDK 21.0.13.1 · Node 22.23.5 · Gradle 8.14.3  
**Date:** 2026-12-17 (EST, UTC-05:00) — fresh-state build 21:56:04 – 21:57:13  
**Prior evidence:** [10S.46](./phase-10s46-capacitor-java21-validation.md)

**Result:** `npm run build:android:bundle:validation` now works on a fresh clone. It runs exactly one Capacitor sync before Gradle. A rebuild from a clean state produced an AAB **byte-identical** to the 10S.46 artifact (same SHA-256). The AAB is unsigned and not Play-submission-ready.

---

## 1. Validation build script

### 1.1 Problem

`package.json` hard-coded `--skip-cap-sync` in `build:android:bundle:validation`. On a fresh clone the gitignored Capacitor files don't exist, so Gradle fails ([10S.45](./phase-10s45-unsigned-android-validation-aab.md)).

### 1.2 Change

| File | Change |
|------|--------|
| `package.json` | `build:android:bundle:validation` → `node scripts/build-android-release-bundle.mjs --validation-only` (no `--skip-cap-sync`). `verify:android-release-pipeline` also runs the new runner test. |
| `lib/android-release-pipeline.mjs` | New `runAndroidBundleBuild()` holds the build orchestration so it can be tested with an injected process spawner. New helpers: `assessCapacitorAndroidScaffold`, `assessCapacitorPluginRegistration`, `capacitorGradleProjectName`, `buildGradleChildEnv`. New constants: `CAPACITOR_ANDROID_SCAFFOLD_FILES`, `EXPECTED_NATIVE_ANDROID_PLUGINS`, `ALL_UPLOAD_SIGNING_ENV_KEYS`. |
| `scripts/build-android-release-bundle.mjs` | Thin wrapper: prints `PREREQ` lines, calls the runner, and documents the modes, the skip flag, and the exit codes. |
| `scripts/verify-android-release-pipeline.mjs` | Adds FAIL-capable checks: native plugin registration, and that the validation script syncs (no `--skip-cap-sync`). |

### 1.3 Build order (runner)

1. **Signing gate** (signed mode only) — exit **2** if the upload env is incomplete.
2. **Native prerequisites** (JDK, SDK, Gradle wrapper) — exit **3**.
3. **Capacitor sync**, run once via `npx cap sync android`:
   - Node < 22 → exit **4**.
   - Sync fails or cannot start → its exit code (or **1**). **Gradle is not started.**
   - Sync "succeeds" but the generated files are still missing → exit **5**.
4. **Plugin registration** — exit **6** if any of the 3 native plugins is not registered.
5. **Gradle** `bundleRelease`. In validation mode the child env has **all** `MDB_ANDROID_UPLOAD_*` variables removed.
6. **AAB structure check** — exit **1** on failure.

**No duplicate sync:** the npm script does not call `cap:sync:android`; the driver syncs once. The build log showed exactly one `Sync finished` line. Running `npm run cap:sync:android` beforehand is unnecessary and would just repeat the sync.

### 1.4 Explicit skip (retained, guarded)

`--skip-cap-sync` is available only by calling the script directly (`node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync`). It reuses existing generated files and is **refused with exit 5** when any of these is missing:

- `android/capacitor-cordova-android-plugins/cordova.variables.gradle`
- `android/app/src/main/assets/capacitor.config.json`
- `android/app/src/main/assets/capacitor.plugins.json`
- `android/app/src/main/assets/public/index.html`

The plugin registration check still runs after a skip.

---

## 2. Native plugin registration

The `cap sync` output from 10S.46, kept by owner decision, was reviewed. Both files are unchanged in this phase (checksums verified).

| Plugin (package.json) | Gradle project | `capacitor.settings.gradle` | `capacitor.build.gradle` |
|-----------------------|----------------|-----------------------------|--------------------------|
| `@aparajita/capacitor-biometric-auth` 10.0.0 | `:aparajita-capacitor-biometric-auth` | `include` + `projectDir = ../node_modules/@aparajita/capacitor-biometric-auth/android` | `implementation project(...)` |
| `@aparajita/capacitor-secure-storage` 8.0.1 | `:aparajita-capacitor-secure-storage` | `include` + `projectDir = ../node_modules/@aparajita/capacitor-secure-storage/android` | `implementation project(...)` |
| `@capacitor/app` 8.0.0 | `:capacitor-app` | `include` + `projectDir = ../node_modules/@capacitor/app/android` | `implementation project(...)` |

`assessCapacitorPluginRegistration(repoRoot)` → `ok: true`. The built AAB's `capacitor.plugins.json` lists the same 3 packages.

---

## 3. Automated tests

New file `lib/android-bundle-build-runner.test.mjs` (fake repos in a temp dir plus a fake process spawner; no real sync or Gradle runs):

| Requirement | Test | Result |
|-------------|------|--------|
| Fresh-clone validation build syncs | No generated files → calls are `npx cap sync android` then `bash gradlew bundleRelease`; exit 0 | PASS |
| Sync failure stops before Gradle | Sync exit 7 → exit 7, Gradle never spawned | PASS |
| Sync cannot start | `ENOENT` → exit 1, no Gradle | PASS |
| Sync leaves files missing | exit 5, no Gradle | PASS |
| Explicit skip, fresh clone | exit 5, **no** process spawned | PASS |
| Explicit skip, files present | no sync, Gradle once, exit 0 | PASS |
| Plugin registration discoverable | Missing registration → exit 6, no Gradle. Real repo: 3 plugins registered with the expected project names. | PASS |
| Signing disabled in validation mode | All 4 upload vars set in caller env → none reach Gradle; caller env not mutated; `PATH` preserved | PASS |
| Signing gate in signed mode | Signed mode without signing env → exit 2, no process spawned | PASS |
| Stripped list matches Gradle | Every `System.getenv(...)` in `android/app/mdb-release-signing.gradle` is in `ALL_UPLOAD_SIGNING_ENV_KEYS` | PASS |
| Production host | Validation script has no `--skip-cap-sync`; Capacitor server is `https://www.digitalmusicdatabase.com` | PASS |

**Payment locks:** these are covered by the existing lock suites rather than duplicated here (§6).

ESLint on the 4 changed or new JS files: exit **0**.

---

## 4. Real fresh-state build (end-to-end)

To exercise the corrected path for real, the gitignored generated files and Gradle outputs were **moved** (not deleted) to `<scratch>/`. This includes the 10S.46 AAB, whose SHA-256 was recorded first. Moved paths:

`android/capacitor-cordova-android-plugins/`, `android/app/src/main/assets/{public,capacitor.config.json,capacitor.plugins.json}`, `android/app/src/main/res/xml/config.xml`, `android/app/build/`, `android/build/`, `android/.gradle/`

Each path was checked with `git check-ignore` before moving. The first attempt correctly aborted on `android/app/src/main/assets` (the folder itself is not ignored; only files inside it are), and then only the individually ignored paths were moved. That folder contains no tracked files.

| Command | Exit | Result |
|---------|------|--------|
| `node scripts/build-android-release-bundle.mjs --validation-only --skip-cap-sync` | **5** | `CAP_SYNC=SKIP_REFUSED`, 4 missing files listed, no Gradle output dirs created |
| `npm run build:android:bundle:validation` | **0** | `CAP_SYNC=ok` (1 sync, 3 plugins) → `PLUGIN_REGISTRATION=ok` → `GRADLE_SIGNING_ENV=stripped` → `BUILD SUCCESSFUL in 1m 6s`, 226 tasks executed |

### 4.1 AAB evidence

| Field | Value |
|-------|-------|
| Path | `android/app/build/outputs/bundle/release/app-release.aab` (gitignored) |
| Size | 17,972,201 bytes |
| SHA-256 | **`420e9ea426fbdf59508febc8d80972332ce8f10374747a1b161af174d24ff4ae`** — **identical to 10S.46** |
| Entry CRCs | All 977 identical to the 10S.46 AAB |
| ZIP integrity | `No errors detected` |
| Required entries | `BundleConfig.pb`, `base/manifest/AndroidManifest.xml`, `base/resources.pb`, `base/dex/classes.dex`, `base/dex/classes2.dex`, `base/assets/capacitor.config.json`, `base/assets/capacitor.plugins.json`, `base/assets/public/index.html` — all present |
| Signing | 0 `META-INF/` entries; `jarsigner -verify` → `jar is unsigned.`; driver `AAB_SIGNED=no (validation-only)` |
| Server URL in bundle | `https://www.digitalmusicdatabase.com` |

The regenerated Capacitor files are byte-identical to the pre-test copies. The 80 tracked files under `android/`, `capacitor.config.ts`, `package.json`, and `www/` were unchanged by the build.

`<scratch>/` (166 MB, outside the repo) still holds the moved copies, including the identical 10S.46 AAB. It can be removed at the owner's discretion.

---

## 5. Independent bundle verification (bundletool)

| Check | Result |
|-------|--------|
| `bundletool` on PATH or as a jar | **Not installed** |
| Made a prerequisite? | **No** — the build passes without it; `AAB_BUNDLETOOL=not_run` |

**Official source:** GitHub releases for `google/bundletool`. From the GitHub API release metadata (text only; nothing downloaded):

| Field | Value |
|-------|-------|
| Latest stable | **1.18.3** (published 2025-12-15, not a prerelease) |
| Asset | `bundletool-all-1.18.3.jar`, 32,520,401 bytes |
| GitHub-published SHA-256 | `a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29` |

**Recommended owner-run install** (outside the repo; verify before first use):

```bash
mkdir -p "$HOME/Android/tools" && cd "$HOME/Android/tools"
curl -fL -o bundletool-all-1.18.3.jar \
  https://github.com/google/bundletool/releases/download/1.18.3/bundletool-all-1.18.3.jar
echo "a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29  bundletool-all-1.18.3.jar" | sha256sum -c -
java -jar bundletool-all-1.18.3.jar validate \
  --bundle=/path/to/music-data-base-/android/app/build/outputs/bundle/release/app-release.aab
```

Note: the pipeline's optional `assessAabWithBundletool` calls a `bundletool` command on PATH. Using the jar would need a small wrapper script on PATH, or a later change to the helper. Neither is required now.

---

## 6. Regression results

All run with `$HOME/.config/mdb-android/build-env.sh` sourced.

| Command | Exit | Result |
|---------|------|--------|
| `npm run verify:android-build-host` | **0** | `ANDROID_BUILD_HOST_QUALIFIED=yes` |
| `npm run verify:android-release-pipeline` | **0** | Both unit tests PASS; new plugin and sync checks PASS; `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | **0** | 28/28, including subscription, ringtone, and sponsor lock checks |
| `node lib/android-bundle-build-runner.test.mjs` | **0** | PASS |
| `node scripts/verify-public-beta-subscription-lock.mjs` | **0** | 7 PASS / 0 FAIL |
| `node scripts/verify-public-beta-ringtone-lock.mjs` | **0** | 20 PASS / 0 FAIL |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-ringtone-owner-lock.test.mjs` | **0** | passed |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-payment-freeze.test.mjs` | **1** | **Pre-existing test-harness gap, not caused by this phase** (see below) |

**`public-beta-payment-freeze.test.mjs`:**
- Its `Run:` comment names `scripts/register-cleanup-protection-test.mjs`, which does not exist in the repo (`ERR_MODULE_NOT_FOUND`).
- With the repo's beta-lock loader, the payout and sponsor lock assertions (lines 1–58) run without failure. It then stops at line 66 with `getAccessTokenFromRequest is not a function`, because that loader replaces `lib/request-auth.ts` with a stub (`scripts/beta-lock-route-harness-loader.mjs` line 120).
- The test is not wired into any `package.json` script. None of the involved files were modified in 10S.47.
- Fixing it is out of scope (unrelated file).

---

## 7. Git impact

| Category | Before 10S.47 | After 10S.47 |
|----------|---------------|--------------|
| HEAD | `0f788aa…` | `0f788aa…` |
| Modified tracked | 28 | 28 (`package.json` content changed; `capacitor.build.gradle` / `capacitor.settings.gradle` unchanged since 10S.46) |
| Untracked | 215 | 217 (`+ lib/android-bundle-build-runner.test.mjs`, `+` this document) |
| Staged | 0 | 0 |

**Files changed in this phase:**
- `package.json` (2 script lines)
- `lib/android-release-pipeline.mjs` (untracked WIP; extended)
- `scripts/build-android-release-bundle.mjs` (untracked WIP; reduced to a wrapper)
- `scripts/verify-android-release-pipeline.mjs` (untracked WIP; 2 checks added)
- `lib/android-bundle-build-runner.test.mjs` (new)
- `docs/audits/phase-10s47-reproducible-android-build.md` (new)

Gitignored build outputs and generated Capacitor files were regenerated identically. No commit, push, merge, stage, deploy, signing, keystore, Play Console, Production, or Storage action.

---

## 8. Remaining blockers

| Item | Status |
|------|--------|
| Fresh-clone validation build | **Resolved** |
| Two regenerated Capacitor Gradle files | Uncommitted. A fresh clone at HEAD has the old versions, but the corrected build regenerates them during sync. |
| bundletool validation | Not run; owner install procedure in §5 |
| `public-beta-payment-freeze.test.mjs` harness | Pre-existing; needs a loader that keeps the real `request-auth.ts` |
| Device install test | Not done |
| **P0-5** | **BLOCKED** — owner upload key outside the repo, signed AAB, Play Console listing and Data Safety |

**Android public release remains ON HOLD.** P0-1 – P0-4 PASS; P0-5 BLOCKED. This phase does not authorize signing, upload, Play Console changes, or deployment.
