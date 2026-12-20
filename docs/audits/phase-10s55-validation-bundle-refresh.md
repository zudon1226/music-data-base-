# Phase 10S.55 — Refresh Android Validation Bundle

| Field | Value |
|---|---|
| Branch | `fix/phase-10r-private-media-delivery` |
| HEAD | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` (unchanged) |
| Android public release | **ON HOLD** |
| Bundle | Unsigned validation-only AAB; **not** Play-submission-ready |
| Production / staging requests | **None.** Node ran with the offline network guard; Gradle logged 0 downloads |
| Signing / keystore / install / deploy / Play Console | **None** |
| Database / migrations / Storage | **None** |
| Git staging / commit | **None** — all changes unstaged |

## Outcome

`npm run build:android:bundle:validation` rebuilt `app-release.aab` with the Phase 10S.54 backup policy. Two independent readers confirm the policy in the bundle's compiled manifest and compiled rule resources:

- the Android SDK's `aapt2`;
- the repository's protobuf decoder.

The bundle shows:

- `allowBackup="false"`;
- `@xml/data_extraction_rules` and `@xml/backup_rules` references;
- rule content identical to the source files.

The bundle is unsigned: `jarsigner` reports "jar is unsigned" and it has no `META-INF` entries. All seven required verification commands pass, and the stale-bundle failure recorded in 10S.54 is cleared.

| | Previous AAB (10S.54 blocker) | New AAB |
|---|---|---|
| Path | `android/app/build/outputs/bundle/release/app-release.aab` | same |
| Size | 17,972,201 bytes | **17,973,313 bytes** |
| Modified | 2026-12-17 21:57:13 -0500 | **2026-12-18 00:06:16.618690916 -0500** |
| SHA-256 | `420e9ea426fbdf59508febc8d80972332ce8f10374747a1b161af174d24ff4ae` | **`de67597e62d29dc7e49d4a16bced584e755c34b833cd95d2bb0e32e1404bf284`** |
| Backup policy | `allowBackup` without rule references or rule files | `allowBackup=false`, both references, both rule files |
| Signed | no | **no** |

The hash was re-checked after all verification commands and is unchanged.

## 1. Pre-build checks

- **Git snapshot:** HEAD `0f788aa`, 35 modified tracked files (+736/−315), 238 untracked, 0 staged. The tracked diff, the untracked list, and SHA-256 hashes of the files Capacitor sync can rewrite were saved to `<scratch>/`:
  - `android/app/capacitor.build.gradle`
  - `android/capacitor.settings.gradle`
  - `android/app/build.gradle`
  - `capacitor.config.ts`
  - the manifest and both rule XMLs
- **Source manifest** (`android/app/src/main/AndroidManifest.xml`, lines 4–6):

  ```
  android:allowBackup="false"
  android:dataExtractionRules="@xml/data_extraction_rules"
  android:fullBackupContent="@xml/backup_rules"
  ```

- **Signing inputs:** `MDB_ANDROID_UPLOAD_KEYSTORE_PATH`, `MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD`, `MDB_ANDROID_UPLOAD_KEY_ALIAS`, and `MDB_ANDROID_UPLOAD_KEY_PASSWORD` are all **unset**. Validation mode also strips them from Gradle's environment (`buildGradleChildEnv`). `mdb-release-signing.gradle` attaches a signing config only when a keystore file exists.
- **Debug keystore:** none before or after.
- **Capacitor CLI telemetry:** no sysconfig present (not enabled).

## 2. Build

```bash
source "$HOME/.config/mdb-android/build-env.sh"
NODE_OPTIONS="--import <scratch>" npm run build:android:bundle:validation
```

**Exit 0.** Key output:

```
PREREQ upload_signing_ready=false
PREREQ available_modes=validation-bundle,cap-sync-android
✔ Copying web assets from www to android/app/src/main/assets/public
✔ Creating capacitor.config.json in android/app/src/main/assets
✔ Updating Android plugins
[info] Sync finished in 0.202s
PLUGIN_REGISTRATION=ok (aparajita-capacitor-biometric-auth, aparajita-capacitor-secure-storage, capacitor-app)
RELEASE_CAPACITOR_CONFIG=ok (https://www.digitalmusicdatabase.com, cleartext off)
GRADLE_SIGNING_ENV=stripped (validation mode)
BUILD SUCCESSFUL in 18s
AAB_PATH=android/app/build/outputs/bundle/release/app-release.aab
AAB_BYTES=17973313
AAB_ZIP_SHAPE=pass
AAB_BUNDLETOOL=not_run
AAB_SIGNED=no (validation-only)
PLAY_SUBMISSION_READY=no
```

- The 10S.52 release guard (`RELEASE_CAPACITOR_CONFIG`) passed before Gradle started.
- Gradle ran 271 tasks with 0 dependency downloads.
- AGP always schedules a `signReleaseBundle` task. With no signing config it is a no-op, which §3 confirms.
- **WIP preserved after sync:** the tracked diff is byte-identical to the snapshot, the untracked set is identical, and all watched file hashes are unchanged.

## 3. Bundle verification

### Compiled manifest: SDK `aapt2` (build-tools 35.0.0, `2.19-11948202`)

The base module was repackaged in `/tmp` as a proto-APK (`AndroidManifest.xml`, `resources.pb`, `res/xml/*`), then read with `aapt2 dump xmltree`:

```
E: application (line=24)
  A: http://schemas.android.com/apk/res/android:allowBackup(0x01010280)=false (Raw: "false")
  A: http://schemas.android.com/apk/res/android:dataExtractionRules(0x0101063e)=@xml/data_extraction_rules (Raw: "@xml/data_extraction_rules")
  A: http://schemas.android.com/apk/res/android:fullBackupContent(0x010104eb)=@xml/backup_rules (Raw: "@xml/backup_rules")
```

`allowBackup` is compiled to the boolean `false`, and both references resolve to resources in the bundle.

### Compiled rule resources (`aapt2`)

The bundle contains `base/res/xml/data_extraction_rules.xml` and `base/res/xml/backup_rules.xml`.

- `data-extraction-rules` → `cloud-backup` contains 9 `exclude` elements, and so does `device-transfer`. Each has `path="."` and one domain from: `root`, `file`, `database`, `sharedpref`, `external`, `device_root`, `device_file`, `device_database`, `device_sharedpref`.
- `full-backup-content` → the same 9 excludes.
- No `include` anywhere.

### Repository decoder (repeatable check)

`lib/android-backup-policy.mjs` now decodes aapt2's protobuf XML (`decodeProtoXml`). The bundle is judged by the **same** assessors as the source files:

- compiled manifest: `package=com.digitalmusicdatabase.app`, `versionCode=1`;
- `<application>` `{"android:allowBackup":"false","android:dataExtractionRules":"@xml/data_extraction_rules","android:fullBackupContent":"@xml/backup_rules"}`;
- compiled rules: 18 + 9 rows, **exactly equal** (sorted section/type/domain/path rows) to the source `data_extraction_rules.xml` and `backup_rules.xml`;
- result: `ok=true`, no issues.

### Policy consistency: source, merged, bundle

| Artifact | allowBackup | dataExtractionRules | fullBackupContent | Rules |
|---|---|---|---|---|
| Source `AndroidManifest.xml` | `false` | `@xml/data_extraction_rules` | `@xml/backup_rules` | source XMLs |
| Merged debug (`processDebugMainManifest`, `processDebugManifest`) | `false` | ✓ | ✓ | — |
| Merged release (`processReleaseMainManifest`, `processReleaseManifest`) — inputs to this bundle (UP-TO-DATE in this build) | `false` | ✓ | ✓ | — |
| **AAB compiled manifest** | **`false`** | ✓ | ✓ | **compiled rules = source** |

The debug merged manifests were generated in 10S.54 (23:53:40). Their inputs (the manifest and rule hashes) are unchanged, so they still reflect the policy. This phase built only the release variant.

### Unsigned

- `jarsigner -verify app-release.aab` (JDK 21) prints **`jar is unsigned.`**
- The ZIP has 0 `META-INF/` entries, so there are no `.SF`, `.RSA`, `.DSA`, `.EC`, or `MANIFEST.MF` files.
- The bundle has 979 entries: `base/`, `BundleConfig.pb`, `BUNDLE-METADATA/`.

## 4. Verification commands

All commands ran with `source build-env.sh` and `NODE_OPTIONS=--import <scratch>`.

| Command | Exit | Key result |
|---|---|---|
| `npm run verify:android-backup-policy` | **0** | Test PASS; `ANDROID_BACKUP_POLICY=PASS`; "local release AAB carries the backup policy — compiled manifest allowBackup=false with both rule references; compiled rules match source; unsigned" |
| `npm run verify:android-release-pipeline` | **0** | Pipeline and runner tests PASS; every backup-policy record PASS; "local release AAB artifact — 17973313 bytes aab_bundle_shape"; `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | **0** | `Capacitor Android foundation: PASS (28/28)` |
| `npm run verify:biometric-session` | **0** | `biometric-session`, `project-isolation`, `mismatch-ux` PASS |
| `npm run verify:public-beta-locks` | **0** | Payment-freeze test, subscription lock, ringtone lock, and owner-lock all passed |
| `npm run verify:android-staging-isolation` | **0** | Both tests PASS |
| `npm run verify:android-build-host` | **0** | `ANDROID_BUILD_HOST_QUALIFICATION_FAILS=0` |
| `npx eslint lib/android-backup-policy.mjs lib/android-backup-policy.test.mjs` | **0** | Clean |

## 5. Verifier improvement in this phase

The 10S.54 bundle check only searched the protobuf manifest for attribute **names**, so it could not see the boolean value of `allowBackup`. It now:

- decodes the compiled manifest and both compiled rule files (`decodeProtoXml`);
- applies `assessManifestBackupAttributes`, `assessDataExtractionRules`, and `assessFullBackupContent` to them;
- requires the compiled rules to match the source rules exactly, so editing the source after a build flags the bundle as stale;
- reports signature entries (`signatureEntries`) without judging them, so a future owner-signed upload bundle still passes the policy check.

The tests (`lib/android-backup-policy.test.mjs`) build real protobuf XML fixtures. The encoder includes the source-position, resource-id, and compiled-item fields that the decoder must skip. Cases:

- decoder round-trip;
- truncated and empty protobuf;
- stored and deflated entries;
- a stale pre-policy bundle;
- compiled `allowBackup` true or unset;
- compiled `backupAgent`;
- compiled rules weaker than the source;
- compiled rules equivalent but not identical to the source (`./` vs `.`);
- missing rule or manifest entries;
- non-ZIP and tiny inputs;
- signature entries reported;
- repo aggregation with stale, fresh, and source-edited-after-build bundles.

Mutation check: removing the compiled-manifest assessment makes the test fail. The file was restored byte-identical (`cmp`).

## 6. Boundary confirmation

| Boundary | Evidence |
|---|---|
| No Production or staging requests | Node network guard active for the build and all checks; Gradle 0 downloads; nothing listening on 3000/3010; no server launched |
| No signing | Signing env unset and stripped; `jarsigner`: unsigned; 0 `META-INF` entries |
| No keystore | No `~/.android/debug.keystore`, no `android/app/debug.keystore`, no `*.keystore` / `*.jks` within 3 levels of `$HOME` |
| No installation | `adb devices`: no devices attached; no install command run |
| No deployment / Play Console | None run |
| Production URL unchanged | `capacitor.config.ts` has no diff; generated config is `https://www.digitalmusicdatabase.com`, cleartext false; plugin manifest has no cleartext attribute |
| `gradlew` permissions | Index mode `100644` (the build invokes `bash android/gradlew`) |

## 7. Git impact

| Metric | Before 10S.55 | After 10S.55 |
|---|---|---|
| HEAD | `0f788aa` | `0f788aa` |
| Modified (tracked) | 35 | 35. The tracked diff is byte-identical to the pre-phase snapshot |
| Untracked | 238 | 239 (this document) |
| Staged | 0 | 0 |

Edited pre-existing untracked files: `lib/android-backup-policy.mjs` (protobuf decoder and bundle assessment) and `lib/android-backup-policy.test.mjs`. Build outputs under `android/app/build/` and the regenerated Capacitor files are gitignored.

## 8. Remaining blockers

| Blocker | Owner / authorization needed |
|---|---|
| **Upload-key signed bundle** for Play (`npm run build:android:bundle` with `MDB_ANDROID_UPLOAD_*` env) | Owner-held upload key; signing was out of scope |
| Play Console: upload, Data safety (no app data backed up), store listing | Owner; Play Console operations prohibited |
| On-device verification: backup/restore and D2D (`bmgr backupnow`, restore to a clean device, confirm signed-out state and no biometric enrollment), biometric mismatch notice, staging run | Device install; needs the `gradlew` exec bit and a debug keystore (both out of scope) |
| `bundletool` validation of the AAB (`AAB_BUNDLETOOL=not_run`) | Requires a verified `bundletool` binary, which is not installed; unverified binaries are not downloaded |
| `verify:layout` 4 failures | Pre-existing at HEAD; needs an explicit layout task |
| Cross-platform (iOS) transfer pairing decision | Owner; only relevant for target SDK 36.1+ |
| Android public release | Remains **ON HOLD** |
