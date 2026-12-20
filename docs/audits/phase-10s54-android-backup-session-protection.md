# Phase 10S.54 — Android Backup and Session Protection

| Field | Value |
|---|---|
| Branch | `fix/phase-10r-private-media-delivery` |
| HEAD | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` (unchanged) |
| Android public release | **ON HOLD** |
| Production / staging requests | **None.** The only network access was a read-only fetch of two public developer.android.com documentation pages |
| Device build / install / keystore / signing / Play Console | **None.** Gradle ran offline, for manifest and resource tasks only; no debug keystore was created |
| Server-side data | **Untouched.** No database, Storage, or account changes |
| Git staging / commit | **None** — all changes unstaged |

## Outcome

The Android app now opts out of every app-data transfer path the platform offers:

- cloud backup (Auto Backup / Google Drive);
- Android 12+ device-to-device (D2D) transfer;
- adb backup.

Three changes do this:

1. `android:allowBackup="false"`.
2. Android 12+ `data_extraction_rules.xml`, which excludes every storage domain in **both** `<cloud-backup>` and `<device-transfer>`.
3. Legacy `backup_rules.xml` (`full-backup-content`) with the same exclusions, for Android 11 and lower.

The Gradle manifest merger keeps this policy in both the debug and release merged manifests; no library contributes or overrides a backup attribute. Local data on the device is not deleted or changed.

**Release blocker introduced by design:** the existing local `app-release.aab` (built 2026-12-17 21:57, before this change) still carries `allowBackup` without the rule references. The verifier flags it, and the bundle must be rebuilt before any upload.

## 1. Platform behavior (verified)

App targets: `targetSdkVersion 36`, `compileSdkVersion 36`, `minSdkVersion 24`. AGP 8.13.0, Gradle 8.14.3.

| Mechanism | Controlled by | Source |
|---|---|---|
| Cloud backup, Android 6–11 | `allowBackup`; `fullBackupContent` include/exclude | Auto Backup guide |
| Cloud backup, Android 12+ (target 31+) | `allowBackup`; `dataExtractionRules` `<cloud-backup>`. `fullBackupContent` is **ignored** when `dataExtractionRules` is set | Android 12 behavior changes |
| D2D transfer, Android 12+ (target 31+) | **Only** `dataExtractionRules` `<device-transfer>`. *"On devices from some device manufacturers, specifying `android:allowBackup="false"` … doesn't disable D2D transfers."* The old XML format *"doesn't affect D2D transfers."* | Android 12 behavior changes; Auto Backup guide |
| Missing section | *"If there are no rules for a particular backup mode, such as if the `<device-transfer>` section is missing, that mode is fully enabled for all content except for `no-backup` and `cache` directories."* | Auto Backup guide |
| `<include>` semantics | Any `<include>` switches the section to allow-list mode; `<exclude>` takes precedence | Auto Backup guide |
| adb backup | `allowBackup="false"`: *"no backup or restore … will ever be performed, even by a full-system backup … via adb"* | SDK 36 `attrs_manifest.xml` (local) |
| Cross-platform transfer to iOS (Android 16 QPR2, API 36.1) | `<cross-platform-transfer platform="ios">`. Requires `<platform-specific-params bundleId teamId contentVersion>` to pair with a specific iOS app | Auto Backup guide |

So `allowBackup="false"` alone is **not** sufficient for this app's target SDK; the explicit `<device-transfer>` exclusions are required.

## 2. Local data inventory

| Data | Where | Sensitivity | Needed on this device? | Transfer? |
|---|---|---|---|---|
| Supabase session (`sb-<ref>-auth-token`, refresh and access token) for non-biometric users | WebView localStorage under `app_webview/` (`root` domain) | **High** — silently signs in on another device | Yes | **Never** |
| WebView cookies, IndexedDB, Cache Storage | `app_webview/` | Medium | Yes (cache) | Never |
| Local UI caches: queue, recent, playlists, upload lists (`zmusic-*`, `z-music-v14*`, `z-v1x-uploads`, …), language | WebView localStorage | Low; the server is authoritative | Convenience only | Not needed |
| Biometric enrollment record and session payload | `shared_prefs/WSSecureStorageSharedPreferences.xml`: AES-256-GCM ciphertext | High (ciphertext) | Yes | Never. The Android Keystore key is device-bound; restored ciphertext is undecryptable orphan data |
| Android Keystore AES keys | Keystore (hardware/TEE) | High | Yes | Never transferable (platform) |
| Capacitor runtime prefs: `CapWebViewSettings` (`serverBasePath`, last binary version), `PluginPermStates` | `shared_prefs/` | Low, device-specific | Yes | Not needed |
| Camera capture temp files (`BridgeWebChromeClient`) | `getExternalFilesDir(Pictures)` (`external` domain) | Low to medium | Transient | Not needed |
| Capacitor Preferences plugin | Not installed | — | — | — |
| PWA service worker | Not registered in the native shell (`register-service-worker.tsx` skips Capacitor) | — | — | — |

Retained locally (unchanged by this phase): all of the above. Backup exclusions only control copying **off** the device; they delete nothing.

Durable user data lives server-side and is unaffected: music, purchases and entitlements, uploads, profile, and account. After moving to a new device, the user signs in again (and re-enables biometric unlock). Local queue, recent, and language preferences start fresh.

## 3. Implementation

### `android/app/src/main/AndroidManifest.xml` (tracked)

```diff
-        android:allowBackup="true"
+        android:allowBackup="false"
+        android:dataExtractionRules="@xml/data_extraction_rules"
+        android:fullBackupContent="@xml/backup_rules"
```

No other manifest change. No `tools:replace` was added: if a future library declares a conflicting backup attribute, the merger fails the build (fail-closed), and the merged-manifest check would also catch it.

### `android/app/src/main/res/xml/data_extraction_rules.xml` (new)

`<cloud-backup>` and `<device-transfer>` each contain `<exclude domain="…" path="." />` for all nine domains:

- `root`, `file`, `database`, `sharedpref`, `external`;
- `device_root`, `device_file`, `device_database`, `device_sharedpref`.

It contains no `<include>`. `root` already covers the app data directory (including `app_webview/` and `shared_prefs/`). The explicit sub-domains, `external`, and the device-protected domains make coverage independent of directory layout.

**Cross-platform transfer:** not declared. Pairing requires an Apple `teamId` and `bundleId` in `<platform-specific-params>`, and inventing them would be wrong. With no pairing declared, no iOS app is matched to receive data. The verifier fails if a `<cross-platform-transfer>` section with any `<include>` (or incomplete excludes) is ever added. Revisit this when the target SDK moves to 36.1 or higher.

### `android/app/src/main/res/xml/backup_rules.xml` (new)

`<full-backup-content>` with the same nine exclusions. On Android 6–11, `allowBackup="false"` already disables backup and D2D (both use the backup agent), so this file is defense in depth if `allowBackup` is ever flipped. It is ignored on Android 12+.

### Checks

`lib/android-backup-policy.mjs` (new) contains:

- a strict, comment-aware XML element parser;
- `assessManifestBackupAttributes`: `allowBackup="false"`, both rule references, no `backupAgent`/`fullBackupOnly`/`backupInForeground`, and no `tools:replace`/`tools:remove` overriding a backup attribute;
- `assessDataExtractionRules`: exactly one of each required section, all nine domains excluded at `.`, no `<include>`, and no unknown sections;
- `assessFullBackupContent`;
- merged-manifest checks for **debug and release** (AGP 8 `merged_manifest/<variant>/process<Variant>MainManifest` and `merged_manifests/<variant>/process<Variant>Manifest`);
- `assessReleaseBundleBackupPolicy`: reads `base/manifest/AndroidManifest.xml` from the local AAB with a built-in ZIP reader and requires the rule references.

Wiring:

- `scripts/verify-android-backup-policy.mjs` (new): CLI; `--require-merged` fails when the debug or release merged manifests are absent.
- `scripts/verify-android-release-pipeline.mjs` (untracked WIP): adds every backup-policy check as a record.
- `package.json`: `verify:android-backup-policy`.

## 4. Manifest merger verification (debug and release)

```bash
cd android && source "$HOME/.config/mdb-android/build-env.sh"
bash gradlew --offline -m :app:processDebugManifest :app:processReleaseManifest :app:processDebugResources :app:processReleaseResources   # dry run
bash gradlew --offline    :app:processDebugManifest :app:processReleaseManifest :app:processDebugResources :app:processReleaseResources
```

- **Dry run:** 148 tasks. None of them sign, assemble, bundle, install, or lint, and there is no `validateSigning*` (the task that would create a debug keystore). `package*Resources` is library resource merging.
- **Real run:** `BUILD SUCCESSFUL` offline. `process*Resources` (aapt2 link) succeeded, so `@xml/data_extraction_rules` and `@xml/backup_rules` resolve in both variants.
- **Merged outputs**, all four timestamped 2026-12-17 23:53:40:

  | Variant | Output | allowBackup | dataExtractionRules | fullBackupContent |
  |---|---|---|---|---|
  | debug | `merged_manifest/debug/processDebugMainManifest` | `false` | `@xml/data_extraction_rules` | `@xml/backup_rules` |
  | debug | `merged_manifests/debug/processDebugManifest` | `false` | ✓ | ✓ |
  | release | `merged_manifest/release/processReleaseMainManifest` | `false` | ✓ | ✓ |
  | release | `merged_manifests/release/processReleaseManifest` | `false` | ✓ | ✓ |

- **Merger blame** (`manifest-merger-release-report.txt`): `android:allowBackup`, `android:dataExtractionRules`, and `android:fullBackupContent` are each `ADDED from …/app/src/main/AndroidManifest.xml` only. The plugin manifests checked (`capacitor-android`, `capacitor-app`, `capacitor-secure-storage`, `capacitor-biometric-auth`, and the generated cordova plugins) declare no backup attributes.
- There are no `src/debug` or `src/release` manifest overlays, and `build.gradle` has no backup-related `manifestPlaceholders`, so the debug and release policies are identical by construction.
- **Before this phase**, the release merged manifest from the 21:56 build had `allowBackup="true"` and no rules. The verifier failed on it until the merge was regenerated.

## 5. Tests

`lib/android-backup-policy.test.mjs` (new), run offline:

| Area | Cases |
|---|---|
| Parser | Comments ignored; mismatched, unclosed, or unquoted markup throws |
| Real repo | Manifest, extraction rules, and legacy rules pass; targetSdk ≥ 31 asserted |
| Manifest failures (10) | `allowBackup` true or unset; extraction rules missing or wrong; `fullBackupContent` missing or `true`; `backupAgent`; `fullBackupOnly`; `tools:replace`; `tools:remove`. Also: commented-out compliant markup does not count; duplicate `<application>` fails |
| Extraction-rule failures (15) | Missing `<device-transfer>`; missing `<cloud-backup>`; empty section; `root` only; `external` missing; device-protected domains missing; subpath-only exclude; `<include>` in either section; duplicate section; cross-platform `<include>`; unknown section; wrong root; commented-out rules; malformed XML. `./` is accepted as the documented current-directory form |
| Legacy failures | `<include>`; missing domain; wrong root |
| Merged manifests | Optional by default; `--require-merged` fails without them; release re-enabling backup is caught (debug still passes); debug dropping extraction rules is caught |
| AAB | Stored and deflated ZIP entries; a policy bundle passes; a stale bundle (no rule references) fails with "rebuild before upload"; `backupAgent` flagged; missing manifest entry; non-ZIP input; repo aggregation flags a stale local AAB |

## 6. Commands and results

`NODE_OPTIONS=--import <scratch>` was used for all Node checks.

| Command | Result |
|---|---|
| `node lib/android-backup-policy.test.mjs` | exit 0 — PASS |
| `node scripts/verify-android-backup-policy.mjs --require-merged` | exit 1 — source policy PASS (3/3), merged debug PASS, merged release PASS; **FAIL: local release AAB** lacks `dataExtractionRules` and `fullBackupContent` (stale artifact) |
| `npm run verify:android-release-pipeline` | exit 1 — runner and pipeline tests PASS, all other records PASS; `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=1`, the same stale-AAB record |
| `npm run verify:capacitor-android` | exit 0 — 28/28 |
| `npm run verify:biometric-session` | exit 0 — 3 suites PASS |
| `npm run verify:public-beta-locks` | exit 0 — all four lock suites pass |
| `npm run verify:android-staging-isolation` | exit 0 |
| `npm run verify:android-build-host` | exit 0 — `ANDROID_BUILD_HOST_QUALIFICATION_FAILS=0` |
| Gradle offline manifest and resource tasks (debug and release) | `BUILD SUCCESSFUL` |
| `npx eslint` on the 4 changed `.mjs` files | exit 0 |

The two exit-1 results are expected. They clear once the release bundle is rebuilt (`npm run build:android:bundle:validation` for an unsigned validation AAB), which this phase did not do.

## 7. Tradeoffs

| | Effect |
|---|---|
| Security | Sessions, cookies, biometric ciphertext, and device-specific Capacitor state never leave the device by any platform transfer mechanism. There is no silent sign-in on a restored device, and no orphan secure-storage ciphertext |
| Usability | After a phone change or reinstall, users sign in again, re-enable biometric unlock, and lose local queue, recent, and language preferences. All server-side data is unchanged |
| Play Console | Simplifies the Data safety answers: no app data is backed up |
| Residual risk | OEM migration tools that bypass the platform backup framework (e.g. root-level copies) are outside app control. Cross-platform transfer stays unconfigured (unpaired). The Keystore key is not user-authentication-bound (10S.53 follow-up) |

## 8. Deferred: authorization boundaries

| Item | Why deferred |
|---|---|
| Rebuild the release / validation AAB with the new policy | No bundle build requested; required before any upload (verifier enforces) |
| On-device confirmation (`adb shell bmgr backupnow com.digitalmusicdatabase.app`, D2D restore onto a clean device, confirm signed-out state and no enrollment) | No device install; needs the `gradlew` exec bit and a debug keystore |
| Play Console Data safety update | No Play Console operations |
| `<cross-platform-transfer>` decision | Needs the owner's iOS bundle/team pairing decision; only relevant for target SDK 36.1+ |
| Keystore user-auth binding | Native plugin change (10S.53 follow-up) |

Gradle daemons started by the offline merge may still be idle on the host; they exit on their own. I did not stop them, to avoid interrupting any IDE-owned daemon.

## 9. Files

| File | State | Change |
|---|---|---|
| `android/app/src/main/AndroidManifest.xml` | tracked, modified | `allowBackup="false"` and both rule references |
| `android/app/src/main/res/xml/data_extraction_rules.xml` | **new**, untracked | Android 12+ cloud-backup and device-transfer exclusions |
| `android/app/src/main/res/xml/backup_rules.xml` | **new**, untracked | Android ≤11 full-backup-content exclusions |
| `lib/android-backup-policy.mjs` | **new**, untracked | Policy checks |
| `lib/android-backup-policy.test.mjs` | **new**, untracked | Tests |
| `scripts/verify-android-backup-policy.mjs` | **new**, untracked | CLI |
| `scripts/verify-android-release-pipeline.mjs` | untracked WIP | Backup-policy records |
| `package.json` | tracked, modified (prior WIP) | `verify:android-backup-policy` |
| `docs/audits/phase-10s54-android-backup-session-protection.md` | **new**, untracked | This document |

Gradle regenerated ignored build intermediates under `android/app/build/`; no tracked file changed as a result.

## 10. Git impact and Production configuration

| Metric | Before 10S.54 | After 10S.54 |
|---|---|---|
| HEAD | `0f788aa` | `0f788aa` |
| Modified (tracked) | 34 | 35 (`AndroidManifest.xml`) |
| Untracked | 232 | 238 (two rule XMLs, policy module, test, verifier, this doc) |
| Staged | 0 | 0 |

Production configuration was confirmed unchanged:

- `git diff` is empty for `capacitor.config.ts`, `lib/supabase-config.ts`, `lib/supabase-config-constants.ts`, `next.config.ts`, and `vercel.json`;
- the generated Capacitor config is still `https://www.digitalmusicdatabase.com` with cleartext false;
- `android/gradlew` index mode is still `100644`;
- there is no debug keystore;
- nothing is listening on 3010.

No staging, commit, push, merge, or deployment.
