# Phase 10S.59 — Android SDK Detection and Staging Device Launch

**Date:** 2026-12-18 (local, -0500)
**Branch / HEAD:** `fix/phase-10r-private-media-delivery` @ `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`
**Scope:** local workstation and the owner's USB-connected test phone; staging target only.
**Android public release:** remains **ON HOLD**.

## 0. Outcome

- **SDK detection: RESOLVED, with no file changes.** The fix is to source `~/.config/mdb-android/build-env.sh` in the shell that runs `cap run`.
- **Staging preflight:** `ANDROID_STAGING_PREFLIGHT=PASS`.
- **Device launch: COMPLETED (side-by-side staging install).**
  - First attempt: held, because the phone already has the **Google Play build** of MDB and native-run would have **silently uninstalled it** (§3).
  - Side-by-side install was then implemented, uncommitted (§7). Debug builds install as `com.digitalmusicdatabase.app.staging` alongside the untouched Play Store app.
  - Earlier launch attempts (§7.3–§7.5) exposed a host EHCI `swiotlb` bulk-transfer drop (mitigated by `ADB_LIBUSB=1`) and a hard-coded `images.unsplash.com` request (**`NETWORK_WATCH_RESULT=STOP`**).
- **Unauthenticated network watch (§7.6): `NETWORK_WATCH_RESULT=PASS`** after replacing the entry/default Unsplash URLs with local assets (`156/156` adb `device` samples).
- **Authenticated network watch (§7.7): `NETWORK_WATCH_RESULT=PASS`** across 37m 26s of uninterrupted visibility (`1117/1117` adb `device` samples, 0 USB errors). Only `localhost:3010` and `jzlegcbotqfzevtczwhx.supabase.co` (`http`/`ws` + `https`/`wss`) were contacted; zero Production, payment, or unrelated third-party requests.
- **Independent staging playback defect (`DEF-10S59-01`, §7.8): FAIL (Client defect).** A clean network watch does **not** mean video playback passed: tapping Play on `"MDB Staging Video Test"` failed in client `playVideo()` (`app/page.tsx:15450–15465`), which rejects empty `video_url` synchronously before the private-bucket signed-playback resolver can run, even though staging DB metadata, private Storage MP4 objects, and `POST /api/videos/[id]/playback` all pass.
- **No commit.** Author identity is not configured on this host, and the owner did not authorize a commit (§8).

## 1. Root cause of `ERR_SDK_NOT_FOUND`

| Item | New terminal (`~/.bashrc` only) | After `source build-env.sh` |
|---|---|---|
| `ANDROID_HOME` / `ANDROID_SDK_ROOT` | unset | `$ANDROID_HOME` |
| `adb` on `PATH` | no | `Android/Sdk/platform-tools/adb` (37.0.3) |
| `JAVA_HOME` / `java` | `java-17-openjdk` / 17.0.21 | `java-21-openjdk` / 21.0.13 |
| Node | default | v22.23.5 (nvm) |

- **Why detection failed.**
  - `~/.bashrc` sets only `JAVA_HOME` (Java 17) and `PATH`. `build-env.sh` is not sourced automatically.
  - native-run (`node_modules/native-run/dist/android/utils/sdk/index.js`) checks `$ANDROID_HOME`, then `$ANDROID_SDK_ROOT`, then the Linux default `~/Android/sdk` (**lowercase**).
  - The installed SDK is at `~/Android/Sdk`, so `cap run` reported `ERR_SDK_NOT_FOUND`.
- **A second failure was hidden behind the first.** Capacitor 8 compiles with `JavaVersion.VERSION_21` (`android/app/capacitor.build.gradle`). The Java 17 from `.bashrc` would have failed the Gradle step even with the SDK found.
- **Correction applied:** none to files. The launch shell must run `source ~/.config/mdb-android/build-env.sh`.
  - `~/.bashrc` was not edited because it is unrelated configuration, and the owner did not choose a persistent change.
  - The SDK was not reinstalled.
  - `android/local.properties` was not created. It is not needed while `ANDROID_HOME` is set.

## 2. Checks performed (with `build-env.sh` sourced)

| Check | Result |
|---|---|
| native-run SDK detection (`native-run android --list --json`, identifiers redacted) | 1 device: samsung SM-A326U, SDK 33; 0 emulators |
| `adb get-state` | `device` (authorized) |
| Java | OpenJDK 21.0.13.1 |
| Gradle (`android/gradlew --version --offline`) | Gradle 8.14.3, Kotlin 2.0.21 |
| `verify:android-staging-preflight` (under the 10S.49 network guard) | PASS; `STAGING_SERVER=http://127.0.0.1:3010`; env file `.env.staging.local` (app root) |
| Running staging server: `GET /api/launch/supabase-server-identity` (loopback) | 200, `serverProjectRef=jzlegcbotqfzevtczwhx`, `mode=preview-staging` |
| Running staging server process environment | `NEXT_TELEMETRY_DISABLED=1`; `NODE_OPTIONS` absent (the guard is not inherited) |
| Capacitor telemetry (`~/.config/capacitor/sysconfig.json`) | `telemetry=false` |
| `verify:android-release-pipeline` | **Not run.** The agent's auto-review blocked it. It is not needed for SDK detection; run it after the device session (§5). |

The device serial is intentionally not recorded.

## 3. Stop condition: existing Google Play install

The 10S.56 pre-check (installed-package check) found `com.digitalmusicdatabase.app` already on the phone. Read-only inspection (`dumpsys package`, plus a pulled `base.apk` checked with `apksigner` and `aapt2`):

| Property | Value |
|---|---|
| Installer | `com.android.vending` (Google Play) |
| Installed | 2026-12-09 10:19:12 (never updated) |
| Version | `1.0.0` (versionCode 1), targetSdk 36 |
| Signer | Google Play app-signing certificate (`CN=Android, O=Google Inc.`); does **not** match `~/.android/debug.keystore` |
| `server.url` | `https://www.digitalmusicdatabase.com` (Production) |
| `allowBackup` | `true` (a pre-10S.54 build) |

**Why this blocks the launch.** `native-run` (`dist/android/utils/run.js`, `installApkToDevice`) catches `ERR_INCOMPATIBLE_UPDATE` and `ERR_VERSION_DOWNGRADE` and **uninstalls the existing app, then retries, with no prompt**.

- A debug APK signed with the local debug key cannot update a Play-signed install.
- So `cap run` would have deleted the Play install's local data: any Production session, biometric enrollment, and app-stored files.
- Server-side account data would not be affected.
- The launch was stopped before `cap run`, and the device was not modified.
- The pulled APK copy is in `<scratch>/`, outside the repo.

**Owner decision:** keep the Play app; plan a separate, reviewed phase for side-by-side install.

## 4. Input for the side-by-side phase (not implemented)

- **Debug build type.** Add a `debug` build type in `android/app/build.gradle` with `applicationIdSuffix ".staging"` and a distinct app label.
  - `release` keeps `com.digitalmusicdatabase.app` unchanged.
  - That file already carries uncommitted WIP; edit it surgically.
- **`cap run` needs no change.** Capacitor passes `--app <apk>` to native-run (`@capacitor/cli/dist/android/run.js`), and native-run reads the package from the APK. Install and launch follow the suffixed ID automatically.
- **Watcher.** `lib/android-webview-network-watch.mjs` hard-codes `ANDROID_APP_ID`, which it uses for `pidof`, the DevTools socket match, and force-stop.
  - It needs an explicit, validated app-ID option restricted to the base ID or the `.staging` variant, with tests.
- **Verifiers to re-run.** These reference the base app ID and must keep asserting it for release:
  - `lib/android-release-pipeline.mjs`
  - `scripts/verify-capacitor-android-foundation.mjs`
  - `scripts/verify-play-console-repo-readiness.mjs`
  - `scripts/verify-capacitor-ios-foundation.mjs` (also references the base ID)
- **Not affected.** Per-package storage (Preferences, the Keystore-backed biometric session) is separate per application ID. The staging install cannot read the Play install's data.

## 5. Remaining items

- **Generated files after a failed `cap run`: resolved.** Capacitor's error paths do not reliably undo live-reload edits (§7.3).
  - Both generated files (`android/app/src/main/assets/capacitor.config.json` and the plugin `AndroidManifest.xml`) were regenerated from the committed Production config. The `cap sync android` ran offline under the network guard.
  - Run `verify:android-release-pipeline` after any interrupted or failed `cap run`, and before any release build. It now reports **0 failures**.
- **New terminals.** Run `source ~/.config/mdb-android/build-env.sh` before `cap run`, in every new terminal.
- **Device launch and watcher** are still pending: reconnect the phone and re-authorize USB debugging (§7.3).

## 6. Files (SDK detection, §1–§3)

- **Changed:** none. SDK detection needed no file changes.
- **Created:** this document.
- **No Production requests, signing, database writes, commits, pushes, merges, or deployments.**

## 7. Side-by-side staging install (implemented after the owner's choice; uncommitted)

### 7.1 Changes

| File | Change |
|---|---|
| `android/app/build.gradle` | New `debug { applicationIdSuffix ".staging" }` build type. `defaultConfig.applicationId` and `release` are unchanged. Existing uncommitted WIP in this file was preserved. |
| `android/app/src/debug/res/values/strings.xml` (new) | Debug-only overrides: label **MDB Staging**; `package_name` and `custom_url_scheme` set to `com.digitalmusicdatabase.app.staging`, so the staging app does not claim the Play build's URL scheme. |
| `lib/android-release-pipeline.mjs` | `STAGING_DEBUG_APPLICATION_ID_SUFFIX` plus `assessApplicationIdSuffixPlacement()`. Enforced by `assessReleaseGradleConfiguration`: a suffix must appear only in the `debug` block, must equal `.staging`, and the assignment form (`applicationIdSuffix =`) is rejected. |
| `lib/android-release-pipeline.test.mjs` | Fixtures: valid, missing debug suffix, suffix on `release`, suffix on `defaultConfig`, wrong suffix, and assignment form. |
| `lib/android-webview-network-watch.mjs` | New `STAGING_DEBUG_APP_ID`, now the default. `runNetworkWatch` refuses any other app ID **before calling adb**, so the watcher can never `pidof` or force-stop the Play/Production app. |
| `lib/android-webview-network-watch.test.mjs` | Fakes use the staging ID. New test: the Play ID is refused with zero adb calls. The violation test also asserts the Play ID is never force-stopped. |

The watcher's documented command is unchanged: `npm run -s watch:android-webview-network -- --port 3010 --devtools-port 9333`.

### 7.2 Verification

| Check | Result |
|---|---|
| `android-webview-network-watch.test.mjs`, `android-release-pipeline.test.mjs` | PASS |
| `verify:capacitor-android`, `verify:android-staging-isolation`, `verify:android-backup-policy`, `verify:staging-device-test-accounts` | exit 0 |
| `verify-play-console-repo-readiness` | `FAILS=0`; still asserts `applicationId "com.digitalmusicdatabase.app"` |
| `verify:android-release-pipeline` | `FAILS=0` after regeneration. Before regeneration its only failure was the pre-existing generated-manifest cleartext, which it correctly caught. |
| ESLint on the four changed JS files | clean |
| Offline `./gradlew assembleDebug` + `aapt2 dump badging` | `package: com.digitalmusicdatabase.app.staging`, label `MDB Staging`, `application-debuggable` |
| native-run install target | `dist/android/run.js` takes `appId` from the APK (`getApkInfo`) for install, its uninstall-and-retry fallback, start, and close. Only `.staging` can be affected. |

### 7.3 Second launch attempt

- **Pre-launch checks, seconds before:**
  - staging server identity `jzlegcbotqfzevtczwhx` / `preview-staging`;
  - `adb get-state` = `device`;
  - staging package not installed;
  - Play package present.
- **Launch:** `npx cap run android --live-reload --host localhost --port 3010 --forwardPorts 3010:3010 --target <device>`, run from a `build-env.sh` shell without `NODE_OPTIONS`.
- **Result:** `adb` reported `no devices/emulators found`, and `cap run` exited with `No devices found` after its `sync` step. It built nothing, installed nothing, and left no processes or adb reverse rules.
- **Generated files left behind.** That exit path left the generated `capacitor.config.json` at `http://localhost:3010` and the plugin manifest with cleartext on.
  - Both were regenerated to Production (`https://www.digitalmusicdatabase.com`, `cleartext=false`, no cleartext attribute) with an offline `cap sync android`.
  - The release-pipeline verifier then reported **0 failures**.
- **To resume:**
  1. Reconnect the phone, unlock it, and accept the USB debugging prompt.
  2. Confirm `adb get-state` prints `device`.
  3. Re-run the launch.
  4. After "MDB Staging" opens, start the watcher.

### 7.4 Third launch attempt and network watch (15:34–15:50)

- **Pre-checks:**
  - `adb get-state` = `device`;
  - Java 21 and `ANDROID_HOME` set;
  - staging identity `jzlegcbotqfzevtczwhx` / `preview-staging`;
  - staging server without `NODE_OPTIONS`;
  - generated files Production;
  - Play package present.
- **First try:** Gradle built in 5.7s, then the install failed with `ERR_UNKNOWN` (adb exit 1). A direct `adb install` then reported `device offline`. `adb reconnect offline` restored `device`.
- **Retry: LAUNCHED.** Built in 3.6s, deployed `app-debug.apk` (`com.digitalmusicdatabase.app.staging`) in 7.8s, then `App running with live reload listing for: http://localhost:3010`.
- **Watcher run 1:** exited 2 with a precondition failure, because adb was offline again. After a reconnect it attached.
  - It reloaded the page and captured one request, `http://localhost:3010`. The page title was **"Webpage not available"**.
  - Cause: the adb reconnect had dropped the `adb reverse tcp:3010` rule (`adb reverse --list` was empty).
  - Stopped with SIGINT: `NETWORK_WATCH_RESULT=PASS` (localhost only).
- **Watcher run 2:** the reverse rule was restored and the screen woken (`KEYCODE_WAKEUP`). The watcher attached and reloaded; the staging site loaded.
  - `ALLOW http://localhost:3010` (48 requests: Document, Fetch, Image, Other, Script, Stylesheet).
  - `ALLOW ws://localhost:3010` (1 WebSocket, live reload).
  - Then `VISIBILITY LOST` gave `NETWORK_WATCH_RESULT=INCOMPLETE` (exit 4). adb was offline again.
  - **No disallowed origin was observed in any run.** No Supabase request occurred in the observed window, because nobody signed in.
- **Root cause of the drops: USB hardware link.** The kernel log shows `usb 3-1.3: device descriptor read/all, error -71` and repeated `reset high-speed USB device` on the phone's port, behind an EHCI (USB 2.0) hub.
  - USB autosuspend is not involved (`power/control=on`).
  - Each drop also clears the adb reverse and forward rules.
  - Likely the cable or the port/hub. It needs a physical change: a known-good data cable plugged directly into another port.
- **Cleanup:**
  - `cap run` ended with SIGINT. The generated files reverted to Production with no cleartext.
  - `verify:android-release-pipeline` reported `FAILS=0`.
  - adb reverse rules were removed.
  - The Play app is intact (installed 2026-12-09 10:19:12), and "MDB Staging" remains installed beside it.

### 7.5 Fourth launch attempt: network watch STOP (16:24–16:30)

- **Link check:** the new cable and direct port gave `device` for 30 of 30 samples over 60 seconds. The only kernel USB event was the cable-swap disconnect and re-enumeration.
- **First launch:** Gradle built in 4.1s, then the install failed with adb offline.
  - The kernel logged `ehci-pci 0000:00:1a.7: swiotlb buffer is full (sz: 1047552 bytes)`.
  - **Actual cause of every drop:** adb's roughly 1 MiB bulk transfers exceed the host's swiotlb bounce-buffer mapping limit on this EHCI controller.
  - This is host-side, not a cable fault, and explains why the drops happen under load rather than at idle.
- **Workaround:** the local adb server was restarted with `ADB_LIBUSB=1` (libusb backend). This is process-only, with no config or kernel change, and `adb reconnect offline` restored `device`.
- **Relaunch: LAUNCHED.** Built in 3.0s, deployed in 7.5s, live reload on `http://localhost:3010`, `adb reverse tcp:3010 tcp:3010` present, app running.
- **Watcher run 3** (attached 16:28:19, with page reload and force-stop on violation):
  - `ALLOW http://localhost:3010` (48 requests: Document, Fetch, Image, Other, Script, Stylesheet)
  - `ALLOW ws://localhost:3010` (1 WebSocket)
  - **`STOP https://images.unsplash.com category=unexpected type=Image`**: the app was force-stopped automatically.
  - **`NETWORK_WATCH_RESULT=STOP`**.
  - adb stayed `device` for the whole run (21 of 21 samples), so the result is not a connection artifact.
- **Source of the request:** hard-coded Unsplash images in tracked app code, which ships to Production as well:
  - `components/founding-member-gate.tsx:146` (founding gate background);
  - `components/public-beta/mdb-public-entry.css:9` and `app/page.tsx:27596` (entry background);
  - `app/page.tsx:1396` (default cover) and `:1400` (`DEFAULT_ARTIST_BANNER`);
  - `app/api/upload-audio/route.ts:26` (server-side default cover URL).
- **What this means:** no Production backend, credential, or payment host was contacted; Unsplash is a public image CDN. Still, the app sends the device's IP address and user agent to a third party that is not in the staging allowlist and is not disclosed as such.
- **Next step (owner decision, nothing changed):** either self-host these images, which is a UI-asset change subject to the responsive stability lock, or explicitly add `images.unsplash.com` to the watcher allowlist as an accepted third party.
- **Testing stopped per the stop rule.** No navigation or sign-in was performed after the STOP.
- **Cleanup:**
  - `cap run` ended with SIGINT; the watcher and monitor ended; adb reverse and forward rules were removed.
  - Generated files are Production with no cleartext; `verify:android-release-pipeline` reports `FAILS=0`.
  - The Play app is intact (installed 2026-12-09 10:19:12).
  - The adb server is still running with `ADB_LIBUSB=1`.
- **Redaction slip:** one tool output during this run showed the device serial before the redaction filter was fixed. It is not recorded in this document or any repo file.

### 7.6 Unsplash replacement and final network watch: PASS (16:31–16:50)

**Owner decision (option A):** replace the Unsplash requests found by the watcher with locally served assets, limited to background and default images. Layout, styling, dimensions, and image content are unchanged.

| File:line | Before | After |
|---|---|---|
| `components/founding-member-gate.tsx:146` | `url("https://images.unsplash.com/photo-1516280440614-37939bbacd81?auto=format&fit=crop&w=1600&q=80")` | `url("/images/mdb-entry-background.jpg")` |
| `components/public-beta/mdb-public-entry.css:9` | same URL | `url("/images/mdb-entry-background.jpg")` |
| `app/page.tsx:27596` (`.hero`) | same URL | `url("/images/mdb-entry-background.jpg")` |
| `app/page.tsx:1400` (`DEFAULT_ARTIST_BANNER`) | `https://images.unsplash.com/photo-1501386761578-eac5c94b800a?auto=format&fit=crop&w=1600&q=80` | `/images/mdb-default-artist-banner.jpg` |

- **New assets:**
  - `public/images/mdb-entry-background.jpg`: 210,835 B, JPEG, 1600×1067.
  - `public/images/mdb-default-artist-banner.jpg`: 233,924 B, JPEG, 1600×1067.
  - Each is the exact rendition the app requested, downloaded once from those URLs under the Unsplash License. No new dependency or provider was added.
- **Intentionally unchanged:**
  - `REMOVED_PLACEHOLDER_IMAGES` in `app/page.tsx:1396` and `app/api/upload-audio/route.ts:26`. These are comparison lists that filter stored values and issue no request.
  - The old `app/page-v*` and `backups/` copies, which are not routes or imports.
  - Existing database rows that may store Unsplash URLs. Changing them would need a data change, and no database writes were made.

**Checks:**
- **Diff:** exactly 4 changed lines in 3 files, URL only.
- **Staging server:** serves both assets with HTTP 200 `image/jpeg`, byte-identical to the files.
- **Fresh staging bundles:** contain the local paths. Neither replaced photo ID appears.
- **ESLint:** `app/page.tsx` has 24 errors and 77 warnings both at HEAD and in the working tree; `founding-member-gate.tsx` has 0. Nothing new.
- **`verify:layout`:** 4 pre-existing failures (sidebar width, Home recommendation grid and list geometry, discovery scope). They are identical on a clean HEAD export and unrelated to backgrounds.
- **Desktop visual (staging, `localhost:3010`):**
  - The entry page renders with the background photo behind the gradient.
  - Computed style is `url("http://localhost:3010/images/mdb-entry-background.jpg")`.
  - The only resource origin is `http://localhost:3010`.
  - Both assets decode at 1600×1067.
- **Device visual:** a phone screenshot of the entry page shows a normal render, and the WebView computed background is the local asset.
- **Not visually verified:** the founding gate, the signed-in `.hero`, and the default artist banner render only after sign-in. Typing the staging credentials through automation would have exposed them, so these were verified through compiled bundles only.

**Final device run:**
- **Link:** 60s pre-check gave 30 of 30 `device` samples with 0 kernel USB errors; the libusb adb server was still running.
- **Launch:** Gradle 4.3s, deploy 6.5s, reverse `tcp:3010` present.
- **Watcher:** attached 16:44:06 and reloaded for the initial load.
  - Navigation via DevTools: `/legal`, `/privacy-policy`, `/account-deletion`, `/`.
  - Then a 3-minute idle window and a clean SIGINT stop.
- **Result: `NETWORK_WATCH_RESULT=PASS`.**
  - `ALLOW http://localhost:3010`: 169 requests (Document, Fetch, Font, Image, Other, Script, Stylesheet).
  - `ALLOW ws://localhost:3010`: 5 WebSocket connections.
  - **No other destination was observed.**
- **Visibility:** adb was `device` for 156 of 156 samples (16:44:06–16:49:18), with no kernel USB errors and no visibility loss.
- **Coverage limit:** nobody signed in, and the pages visited are public, so no staging Supabase request occurred. The authenticated paths are not covered by this run.
- **Cleanup:**
  - `cap run` ended with SIGINT; watcher and monitor ended; adb reverse and forward rules were removed.
  - Generated config is Production (`cleartext=false`, no cleartext attribute), and `capacitor.config.ts` is unchanged.
  - `verify:android-release-pipeline` reports `FAILS=0`.
  - The Play app is intact (installed 2026-12-09 10:19:12).

### 7.7 Authenticated staging network watch: PASS (16:55:45–17:33:12)

- **Setup:**
  - Staging identity `jzlegcbotqfzevtczwhx` / `preview-staging`; staging preflight PASS; `NEXT_TELEMETRY_DISABLED=1`; no network-guard `NODE_OPTIONS` on the server.
  - The libusb adb server (`ADB_LIBUSB=1`) passed a 30s pre-check (`15/15` `device` samples, 0 kernel USB errors).
  - Launch: Gradle 3.64s, deploy 7.21s; live reload on `http://localhost:3010`; `adb reverse tcp:3010 tcp:3010` active.
- **Manual sign-in:** watcher attached at 16:55:45 *before* authentication. The owner signed in manually on "MDB Staging" with the dedicated staging listener account (`Listener` role) and browsed authenticated views. No password or token was requested, entered, captured, or logged.
- **Final watcher result (`SIGINT` clean stop at 17:33:12): `NETWORK_WATCH_RESULT=PASS`, exit status `0` (`EXIT_OK`).** The watcher prints `PASS` only for `EXIT_OK`; a violation prints `STOP` (exit 3) and lost visibility prints `INCOMPLETE` (exit 4). The final log has no `STOP` or `VISIBILITY LOST` lines.

| Origin | Verdict | Category | Requests | Resource types |
|---|---|---|---:|---|
| `http://localhost:3010` | `ALLOW` | `allowlist` | 207 | `Document,Fetch,Font,Image,Media,Other,Script,Stylesheet` |
| `ws://localhost:3010` | `ALLOW` | `allowlist` | 1 | `WebSocket` |
| `https://jzlegcbotqfzevtczwhx.supabase.co` | `ALLOW` | `allowlist` | 16 | `Fetch,Media,Other` |
| `wss://jzlegcbotqfzevtczwhx.supabase.co` | `ALLOW` | `allowlist` | 1 | `WebSocket` |

- **Negative confirmation:** zero requests to Production (`www.digitalmusicdatabase.com`, `aehuszoadgqtbkxsliyy.supabase.co`), Stripe/PayPal, Unsplash, or any other external host.
- **Device visibility:** uninterrupted across the entire 37m 26s window — `1117/1117` 2-second `adb get-state` samples returned `device` (16:55:46–17:33:12), no sampling gap longer than 4 seconds, and kernel USB error count was `0`.
- **Uncovered routes / flows:**
  - Creator-only surfaces (upload/studio/payout panels) were not exercised in this Listener session.
  - Checkout, sponsorship, and payout flows remained locked and untested per beta safety rules.
  - Interactive user-initiated video stream playback did not execute because `playVideo()` aborted locally (`DEF-10S59-01`, §7.8; the `Media` request on `jzlegcbotqfzevtczwhx.supabase.co` came from passive initial-load metadata prefetch on `databaseVideos[0]`, not user tap-to-play).
- **Post-session cleanup:**
  - `cap run`, watcher, and adb monitor stopped cleanly (`0` processes remaining); `adb reverse` and `adb forward` rules removed.
  - Generated `android/app/src/main/assets/capacitor.config.json` reverted to `https://www.digitalmusicdatabase.com` (`cleartext=false`), plugin manifest has no `usesCleartextTraffic` attribute, `capacitor.config.ts` is unchanged, and `verify:android-release-pipeline` passed (`FAILS=0`).
  - Installed Google Play app (`com.digitalmusicdatabase.app`, `firstInstallTime=2026-12-09 10:19:12`) is untouched.

### 7.8 Defect `DEF-10S59-01` — `"MDB Staging Video Test"` missing playable URL

Kept strictly independent from the network-watch PASS: **video playback on staging FAILED** with Next.js console error `[video play] missing playable URL` / toast `Video file URL missing`.

#### Classification: **Client defect** (`app/page.tsx` `playVideo()`)

Staging database metadata, private Storage objects, RLS/access policy, and the signed-playback API all succeeded in read-only verification:

1. **Staging database metadata (`public.videos`, read-only):**
   - Bucket `videos`: `public = false` (`file_size_limit = 2147483648`).
   - Two clear catalog rows exist with title `"MDB Staging Video Test"`, both owned by `07fdeef9-ed27-463c-82a1-9ce7aa5e0f8b` (`MDB Test Artist`), `moderation_state = "clear"`, `video_codec = "h264"`, `audio_codec = "aac"`, `mobile_compatible = true`:
     - `d04872f4-4428-4572-9aac-73564426d952`: `storage_path` present (`<owner-id>/<redacted>.mp4`), `created_at = 2026-11-17T16:54:58Z`
     - `d515c819-e1a1-4332-98f4-bf9c99989fbc`: `storage_path` present (`<owner-id>/<redacted>.mp4`), `created_at = 2026-11-17T14:00:42Z`
   - Both rows store a legacy `/storage/v1/object/public/videos/...` string in `videos.video_url`.
   - Staging `platform_errors` recorded 4 `media_url` rows during the phone test (22:24:32Z, 22:25:10Z, 22:30:20Z, 22:30:23Z) for `videoId = d515c819-e1a1-4332-98f4-bf9c99989fbc`, `sourceSection = "Discovery Video"`, `accountRole = "Listener"`, `message = "Video file URL missing"`.
2. **Staging storage objects (`videos` bucket, read-only, no URLs printed):**
   - Both referenced MP4 objects exist at exactly the stored `storage_path` keys (`1,176,853` bytes each, `video/mp4`).
   - Service-role byte-range `0–15` returned `206 video/mp4` with valid ISO BMFF header `ftypisom`.
   - Anonymous `/storage/v1/object/public/videos/...` returned `400` (private bucket enforced).
3. **Catalog & signed-playback APIs (`127.0.0.1:3010`, read-only, signed URLs redacted):**
   - `GET /api/videos` (`app/api/videos/route.ts:270`) returns HTTP `200` with `video_url: ""` and intact `storage_path` for both rows. This is **intentional** under `lib/video-private-bucket-policy.ts` (`isPrivateVideosBucketPlaybackRequired() === true` blocks legacy `/object/public/videos/` URLs and public URL synthesis in `lib/canonical-video.ts:165,226`).
   - `POST /api/videos/{id}/playback` (`app/api/videos/[id]/playback/route.ts`) returns HTTP `200` (`ok: true`, `accessMode: "public_catalog"`, `expiresIn: 3600`, non-empty `signedUrl` on `https://jzlegcbotqfzevtczwhx.supabase.co/storage/v1/object/sign/videos/...`) for **both** IDs, and a `Range: bytes=0-15` probe against each signed URL returned `206 video/mp4` (`bytes 0-15/1176853`, `ftypisom`).
4. **Client `playVideo()` trace (`app/page.tsx`) vs private-bucket contract:**
   - On catalog load (`reloadVideoLibraryFromSupabase`, `app/page.tsx:7195–7209`), `mapVideoRowToVideoItem` normalizes both videos with `videoUrl: ""` and `playableUrl: ""` (and passively sets `activeVideo` to `databaseVideos[0]`, `d04872f4`, which triggered the single background signed-URL metadata fetch seen by the watcher).
   - When the user tapped Play in Discovery (`openDiscoveryItem` → `playVideo(video, "Discovery Video")`, `app/page.tsx:16146`), `playVideo()` (`app/page.tsx:15436–15465`):
     1. Cleared `forcedQueuePlayableUrl` (`line 15437`).
     2. Evaluated `const videoUrl = incomingPlayableUrl || getVideoPlaybackUrl(playableVideo)` (`line 15450`), which is `""` for every private-bucket catalog video.
     3. Hit `if (!videoUrl)` (`line 15451`), logged `console.error("[video play] missing playable URL:", ...)`, wrote `platform_errors` (`play-video-missing-url`), showed toast `"Video file URL missing"`, cleared `activeVideo`, and **returned early at line 15465** — before `setActiveVideo(nextActiveVideo)` (`line 15527`) and `setVideoAutoplayRequestId(playableVideo.id)` (`line 15538`) could run.
   - Because `fetchStagingCatalogVideoSignedPlaybackUrl(activeVideo.id)` is only invoked inside a `useEffect` watching `activeVideo?.id` (`app/page.tsx:8787–8809`, paired with `autoplayEffect` at `lines 8994–9029` which already waits on `if (!activeVideoPlaybackUrl) return`), **the early return in `playVideo()` deadlocks private-bucket catalog playback**: `POST /api/videos/{id}/playback` is never called on tap-to-play.
#### Findings by cause category

| Category | Finding | Evidence |
|---|---|---|
| Missing or incomplete staging test data | **Not the cause.** Both rows are complete (clear, owner set, H.264/AAC, `storage_path` set). The legacy public `video_url` value is stale but ignored by design under the private-bucket policy. | Read-only service-role select |
| Missing storage object | **Not the cause.** Both objects exist at the stored keys and start with a valid `ftypisom` header. | Service-role list and 16-byte range read |
| Playback endpoint failure | **Not the cause.** `POST /api/videos/{id}/playback` returns 200 with a signed URL that serves `206 video/mp4`. | Local staging server probe, URL redacted |
| Client-side URL handling | **Confirmed cause.** `playVideo()` returns at `app/page.tsx:15465` when the synchronous URL is empty, so the signed-URL effect (`8787–8809`) never runs for the tapped video. | Code trace; 4 `platform_errors` rows (`play-video-missing-url`, `Discovery Video`) at the times of the owner's taps |
| Other | **Regression interaction.** The early return dates from the initial deployment (`cf6a9ed`, 2026-06-09). Commit `12f8ed4` (2026-12-14, on `main`) made the resolver return `""` for private-bucket rows and added the signed fetch only after `playVideo()` succeeds. | `git log -S` |

#### Scope

- **General, not record-specific.** For the staging ref, `/api/videos` sets `video_url` to `""` for every catalog row, and the offline resolver check under staging configuration returns `missing_playable_url` for any row that has only a `storage_path`. All 17 `playVideo()` call sites (Discovery, cards, marketplace, playlists, albums, recently played, sponsored, shared queue) depend on that same resolution; none passes `options.playableUrl` except podcast playback. Both staging videos are affected; there are no other video rows to compare.
- **Production exposure:** `PRIVATE_VIDEOS_BUCKET_PROJECT_REFS` also lists the Production ref, so the same failure would occur on Production with this code once Production has video rows. The last Production deploy SHA recorded in these audits (`6535636`) does **not** contain `12f8ed4`.

#### What remains unknown

- **Live Production SHA:** whether `12f8ed4` is deployed now was not checked, because Production access is out of scope.
- **Staging server request log:** the server writes to the owner's own terminal, which the agent cannot read, so whether any `POST /api/videos/{id}/playback` occurred during the phone session is not directly confirmed. The code path shows it is not issued on tap.
- **Phone browser console:** not captured beyond the owner's report and the `platform_errors` rows; the watcher records origins only.
- **The single `Media` request to staging Supabase** during the watch is consistent with the passive `activeVideo` prefetch for `databaseVideos[0]`, but the watcher does not record paths, so this attribution is inferred.

5. **Proposed staging-only correction (not applied):**
   - **Strict staging-only code guard in `app/page.tsx` (zero Production behavior change, zero DB/storage writes):**
     - Define `canDeferToStagingSignedPlayback = !podcastEpisode && isPreviewStagingBrowserAuth() && isSignedCatalogVideoPlaybackClientEnabled() && isUuid(playableVideo.id) && Boolean(playableVideo.storagePath || playableVideo.storage_path)`.
     - In `playVideo()` (`app/page.tsx:15451`), only enter the `missing playable URL` error branch when `!videoUrl && !canDeferToStagingSignedPlayback`.
     - When `!videoUrl && canDeferToStagingSignedPlayback`: still open the viewer and commit `setActiveVideo(nextActiveVideo)` + `setVideoAutoplayRequestId(playableVideo.id)`, skip immediate `logVideoPlaybackProbe` / `syncSharedVideoElementSource` / `playVisibleVideo` on `""`, and let the signed-playback `useEffect` (`lines 8787–8809`) resolve `POST /api/videos/{id}/playback` (attaching the current session `Authorization: Bearer` header when present so non-clear owner/admin rows also work) and hand off to `autoplayEffect` (`lines 8994–9029`); if `fetchStagingCatalogVideoSignedPlaybackUrl` returns `""`, then emit the `play-video-missing-url` error and toast.
   - *(Note for future Phase 10S.19 Production `B5` video acceptance: `PRIVATE_VIDEOS_BUCKET_PROJECT_REFS` also includes Production, so once verified on staging, dropping the `isPreviewStagingBrowserAuth()` narrowing in favor of `isSignedCatalogVideoPlaybackClientEnabled()` will prevent the identical regression when Production `videos` transitions to private.)*

## 8. Git state and remaining Git requirement

- **Commit attempt.** An owner-requested commit and push was attempted earlier, and it failed with `Author identity unknown`: no `user.name` or `user.email` is configured.
  - No commit was created, so HEAD is still `0f788aa` (matching `origin/fix/phase-10r-private-media-delivery`).
  - The background `git push` hung without sending anything and was stopped.
- **Owner instruction:** do not configure or guess the identity, do not retry, and no commit is authorized.
- **Complete repository breakdown (all work preserved):**
  - **Staged in index (14 files, `+2862 -0` vs `HEAD`):**
    - `M android/gradlew` (`100644 -> 100755`)
    - `M package.json` (only the 4 device-test script lines staged; remaining WIP unstaged)
    - `A docs/audits/phase-10s56-android-staging-device-test-readiness.md`
    - `A docs/audits/phase-10s57-android-device-test-local-prerequisites.md`
    - `A docs/audits/phase-10s58-staging-device-test-accounts.md`
    - `A docs/audits/phase-10s59-android-sdk-detection-and-device-launch.md` (earlier snapshot staged; §7–§8 updates unstaged)
    - `A lib/android-staging-isolation.mjs` & `A lib/android-staging-isolation.test.mjs`
    - `A lib/android-webview-network-watch.mjs` & `A lib/android-webview-network-watch.test.mjs` (10S.57 snapshot staged; `.staging` app-ID guard unstaged)
    - `A lib/staging-device-test-accounts.mjs` & `A lib/staging-device-test-accounts.test.mjs`
    - `A scripts/provision-staging-device-test-accounts.mjs` & `A scripts/watch-android-webview-network.mjs`
  - **Unstaged modified files (41 files in working tree vs index):**
    - 4 staged files with newer unstaged edits: `docs/audits/phase-10s59-android-sdk-detection-and-device-launch.md`, `lib/android-webview-network-watch.mjs`, `lib/android-webview-network-watch.test.mjs`, `package.json`.
    - 3 files with the §7.6 Unsplash-to-local URL replacements (`+4 -4` lines): `app/page.tsx`, `components/founding-member-gate.tsx`, `components/public-beta/mdb-public-entry.css`.
    - `android/app/build.gradle` (prior release-signing WIP + §7.1 `debug { applicationIdSuffix ".staging" }`).
    - 33 prior branch WIP files untouched by 10S.59 (`.gitignore`, `android/app/capacitor.build.gradle`, `android/app/src/main/AndroidManifest.xml`, `android/capacitor.settings.gradle`, `app/api/albums/items/route.ts`, `app/api/ringtones/marketplace/route.ts`, 11 `components/**` files, `eslint.config.mjs`, 12 `lib/**` files, `next-env.d.ts`, 4 `scripts/**` files).
  - **Untracked files (240 files):**
    - 2 local image assets from §7.6: `public/images/mdb-entry-background.jpg` (`210,835` B) and `public/images/mdb-default-artist-banner.jpg` (`233,924` B).
    - 1 debug label/scheme override from §7.1: `android/app/src/debug/res/values/strings.xml`.
    - 237 prior untracked files preserved (`3` under `android/app/`, `144` under `docs/audits/`, `43` under `docs/research/`, `22` under `lib/`, `21` under `scripts/`, `2` under `supabase/migrations/`, `2` under `supabase/.temp/`).
- **Remaining Git requirement (owner action):** before any future authorized commit, the owner must set an author identity themselves, for example with `git config user.name` and `git config user.email`, either for this repo or globally.
  - Pushing may additionally require GitHub authentication on this host, such as `gh auth login`. Whether credentials work was not tested.
