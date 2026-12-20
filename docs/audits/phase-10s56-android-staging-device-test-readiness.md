# Phase 10S.56 — Android Staging Device-Test Readiness (Samsung Galaxy A32 5G)

**Date:** 2026-12-18 (local, -0500)
**Branch / HEAD:** `fix/phase-10r-private-media-delivery` @ `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`
**Device:** Samsung Galaxy A32 5G (SM-A326U, per Phase 9D record). Not attached during this phase.
**Android public release:** remains **ON HOLD**.

## 0. Outcome

The host toolchain is ready for a staging-only device test, but the test **cannot start yet**. Five owner decisions or actions are outstanding:

1. **No staging test accounts exist on record.** Provisioning listener and creator accounts with `profiles` rows is a staging write and needs separate authorization.
2. **`android/gradlew` is not executable** (mode 664). `npx cap run` calls `./gradlew` directly, so it fails without the exec bit.
3. **No debug keystore exists.** The first `assembleDebug`, which `cap run` triggers, creates `~/.android/debug.keystore`. That needs explicit authorization.
4. **No Chrome or Chromium is installed on the host.** `chrome://inspect` therefore can't be used for the required pre-authentication WebView network check.
5. **Two host-side telemetry channels would contact third parties** unless disabled first:
   - Next.js telemetry is **Enabled**; its endpoint is Vercel-operated, which is on the stop list.
   - Capacitor CLI telemetry is opt-out and would be auto-enabled by the first interactive `cap run`.

USB access is likely to work without a custom udev rule (see §2). That's inferred from the installed rules, not tested with the phone attached.

**Android Studio is not installed.** The command-line SDK and JDK are sufficient for this test.

## 1. Boundaries observed

| Boundary | Status |
|---|---|
| No network requests | Held. All Node commands ran under the `<scratch>` import. Shell checks read local files only. |
| No staging or Production server launch | Held. The preflight ran in check-only mode. |
| No device build or installation | Held. No Gradle task ran. |
| No `gradlew` permission change | Held. Index mode 100644, filesystem mode 664, unchanged. |
| No debug keystore creation | Held. `~/.android/debug.keystore` is still absent. |
| No credentials or tokens output | Held. Env key **names** only; 0 secret-pattern hits in verifier logs. |
| No Supabase writes, migrations, or Auth changes | Held. |
| No signing, deployment, or Play Console | Held. |
| Preserve WIP; no stage or commit | Held (see §11). |
| No device identifiers | Held. No serial, IMEI, or `adb devices` id was printed. Only entry counts and states were read. |

**Side effect (disclosed):**

- What happened: counting adb entries with `adb devices` auto-started the local adb daemon. The daemon listens on loopback port 5037 only.
- On first start, adb created its **host authentication key pair**, `~/.android/adbkey` and `adbkey.pub` (00:10:44).
- What it is: the key the phone's "Allow USB debugging?" RSA prompt will fingerprint. It is **not** a signing key or debug keystore, and it contains no device data.
- Action taken: the daemon was stopped with `adb kill-server` (0 adb processes afterwards). The key files were left in place, because adb regenerates them on any future use anyway.

## 2. USB and device readiness

| Item | Status | Evidence |
|---|---|---|
| adb available | **VERIFIED** | `~/Android/Sdk/platform-tools/adb`: Android Debug Bridge 1.0.41, platform-tools 37.0.3-16887417 |
| Device attached now | **NO** | 0 `adb devices` entries; 0 USB devices with Samsung vendor `04e8` on the bus |
| `51-android.rules` / `android-sdk-platform-tools-common` | **NOT INSTALLED** | No such rule in `/etc/udev/rules.d` or `/lib/udev/rules.d`; package absent from `dpkg -l` |
| Samsung `04e8` udev hits | Not relevant | Only `40-usb_modeswitch.rules` (modem dongle products 680c, 689a, f000) |
| Seat access via systemd `uaccess` | **VERIFIED (rule chain)** | systemd 255; `70-uaccess.rules:72` has `SUBSYSTEM=="usb", ENV{ID_MEDIA_PLAYER}=="?*", TAG+="uaccess"`. The compiled hwdb for `usb:v04E8p6860` (Galaxy, MTP mode) yields `ID_MEDIA_PLAYER=1`. |
| Effect on a real A32 | **UNVERIFIED** | Requires the phone attached in File transfer mode with USB debugging on |
| User in `plugdev` | **VERIFIED** | `id -nG` includes `plugdev` |
| Host OS | Linux Mint 22.3, kernel 7.0.0-44-generic | |

**Interpretation:** when the A32 is connected in **File transfer (MTP)** mode with USB debugging enabled, it enumerates as `04e8:6860`. The `uaccess` tag should then give the logged-in desktop user an ACL on the USB node, so adb works without root or a custom rule. In "Charging only" mode the product ID may differ, so the rule may not match.

**Remaining setup steps:**

1. Phone: Settings → About phone → Software information → tap **Build number** 7 times to enable Developer options.
2. Phone: Settings → Developer options → enable **USB debugging**.
3. Connect by USB. In the USB notification, choose **File transfer / Android Auto**.
4. Host: run `adb devices` locally. **Do not paste the output into chat or docs**, because it contains the serial.
   - Expected state: `unauthorized`, then `device` after step 5.
5. Phone: accept **"Allow USB debugging?"**. The RSA fingerprint belongs to the host key from §1.
6. **Only if** the state shows `no permissions` (owner action; needs sudo and package download):
   - Option A: install the Ubuntu-signed package with `sudo apt install android-sdk-platform-tools-common`.
   - Option B: add `/etc/udev/rules.d/51-android.rules` containing `SUBSYSTEM=="usb", ATTR{idVendor}=="04e8", MODE="0660", GROUP="plugdev", TAG+="uaccess"`.
   - Then run `sudo udevadm control --reload-rules && sudo udevadm trigger`, and replug the phone.
7. Non-identifying pre-checks to run with the phone attached:
   - `adb shell getprop ro.build.version.release`: the Android version is **not recorded** anywhere and determines which backup rule set applies (§9).
   - `adb shell pm list packages com.digitalmusicdatabase.app`: expect **no output**. If an MDB package is present, **stop**. A debug-signed install cannot replace a differently signed install, and uninstalling it erases that install's data, so the owner must decide.

## 3. Staging authentication

### 3.1 Verified locally

- **Staging env file:**
  - Resolved by `findStagingEnvFile` to the **app-root** `.env.staging.local`, which is the file the preflight checks.
    - *Correction (10S.58):* this section originally said `../.env.staging.local`. Both files exist and share the same 13 key names. The parent copy differs only in `NEXT_PUBLIC_SUPABASE_URL` (the staging host with a stale `/rest/v1/` path, so it fails the strict URL rule) and is not used.
  - Mode **600**, 13 assignments.
  - Key names: `DATABASE_URL`, `MDB_LOCAL_SUPABASE_STAGING`, `MDB_PREVIEW_SUPABASE_ENABLED`, `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED`, `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `PGDATABASE`, `PGHOST`, `PGPASSWORD`, `PGPORT`, `PGUSER`, `SUPABASE_SERVICE_ROLE_KEY`.
  - The `DATABASE_URL` and `PG*` keys are server-side only (not `NEXT_PUBLIC_`). They are covered by the preflight's no-Production-ref scan.
- **Preflight:** `npm run verify:android-staging-preflight` passes **18/18**.
  - Staging ref `jzlegcbotqfzevtczwhx` for the URL, anon JWT, and service JWT.
  - Loopback bind `127.0.0.1:3010`.
  - Both resolvers select `preview-staging`.
  - No Production refs, provider keys, or disabled payment locks.
- **No site-URL key** is in the staging file (`NEXT_PUBLIC_SITE_URL` is unset). There is no `supabase/config.toml`; the `supabase/` directory holds only migrations. The hosted staging Auth configuration therefore **cannot be read locally**.
- **How the auth code uses redirects:**

  | Flow | Code | Redirect used | Needed for this test? |
  |---|---|---|---|
  | Password login | `app/page.tsx:17356` `signInWithPassword({ email, password })` | **None** | Yes. Does not depend on the Redirect URLs list. |
  | Sign-up | `app/page.tsx:17341` `signUp({ email, password, options: { data } })` | None passed, so Supabase uses the project **Site URL** | **No.** Avoid: it sends email, and founding-beta signup is invite-gated. |
  | Password reset | `app/page.tsx:17177` `resetPasswordForEmail(email, { redirectTo: resolvePasswordRecoveryRedirectUrl() })` | `NEXT_PUBLIC_SITE_URL`, else `window.location.origin`, which is **`http://localhost:3010`** in this run | **No.** Avoid: it sends email, and the link opens in the system browser, not the app. |

- On a wrong password, `previewStagingLoginHintForAuthError` (`lib/auth-preview-staging-notice.ts`) shows a staging-only notice naming `jzlegcbotqfzevtczwhx`. That's a useful in-app isolation signal.
- **Test accounts:**
  - None are documented or provisioned in the repo.
  - No script or env file references a staging test identity (no `STAGING_*EMAIL/PASSWORD/USER` names).
  - 10S.51 and 10S.52 list staging accounts as **owner to confirm**.
  - 10S.3 used a disposable `@probe.local` user and **deleted** it.
  - Founding-access gating (`lib/founding-api-access-server.ts`) returns a waitlist **403** for a user without a `profiles` row. Any test account therefore needs a `profiles` row (listener; creator for creator checks).

### 3.2 Requires owner or dashboard confirmation (unverified)

| Item | Why it can't be verified here | Needed? |
|---|---|---|
| Staging Auth **Redirect URLs** include `http://localhost:3010` | Hosted dashboard setting; reading it would be a network request | Only if recovery or sign-up is ever tested on device. **Not needed** for password login. |
| Staging Auth **Site URL** value | Same | Not needed for password login |
| Staging test accounts exist (listener, creator) with `profiles` rows | Reading staging Auth or DB is a network request; creating them is a staging write | **Required.** Blocker. |
| Staging catalog has playable songs and video plus a downloadable (free) ringtone | Staging DB read | Required for the media and download checks; otherwise record N/A |
| Supabase hosted API CORS accepts origin `http://localhost:3010` for anon-key requests | Expected for Supabase hosted APIs (not governed by the Redirect URLs list), but unconfirmed for this project | Confirmed implicitly at the login step |

## 4. Android build prerequisites

| Item | Status | Evidence |
|---|---|---|
| `android/gradlew` mode | **NOT EXECUTABLE** | Index `100644`; HEAD tree `100644`; filesystem `664 -rw-rw-r--`; `core.fileMode=true` |
| Android Studio | **NOT INSTALLED** | Absent from `/opt/android-studio`, `~/android-studio`, `/usr/local/android-studio`, JetBrains Toolbox apps, `/snap/android-studio`, snap and flatpak lists, desktop entries, `~/.config/Google/AndroidStudio*`; no `studio.sh` on `PATH`. Not required for this test. |
| JDK | **VERIFIED** | `JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64`, OpenJDK 21.0.13.1 (JDK 17 also present) |
| Android SDK | **VERIFIED** | `ANDROID_HOME=~/Android/Sdk`: `platforms/android-36`, `build-tools/35.0.0`, `platform-tools`, `cmdline-tools`, `licenses` |
| adb | **VERIFIED** | §2 |
| Gradle | **VERIFIED (cached)** | Wrapper distribution `~/.gradle/wrapper/dists/gradle-8.14.3-all` present. No dynamic dependency versions in `android/build.gradle` or `android/app/build.gradle`. |
| Debug keystore | **ABSENT** | `~/.android/` holds only `adb.5037`, `adbkey(.pub)`, `analytics.settings`, `bin`, `cache`, `cli` |
| WebView debugging in debug builds | **VERIFIED (code)** | `CapConfig.java:286` defaults `android.webContentsDebuggingEnabled` to `FLAG_DEBUGGABLE`, and `capacitor.config.ts` does not override it. Debug builds are inspectable; release builds are not. |

### 4.1 Why `gradlew` matters and the minimal change

`@capacitor/cli/dist/android/run.js` builds with `runCommand('./gradlew', ['assembleDebug'], { cwd: android/ })`. On `EACCES` it throws "gradlew file does not have executable permissions … run `chmod +x ./android/gradlew`".

`cap run` has **no option to skip the build** (its options are `--list`, `--target`, `--target-name`, `--no-sync`, `--forwardPorts`, `-l`, `--host`, `--port`, `--https`, `--flavor`, `--scheme`, `--configuration`). The release pipeline avoids the problem by calling `bash android/gradlew`, but `cap run` cannot.

| Option | Effect | Git impact |
|---|---|---|
| **`chmod u+x android/gradlew`** (minimal) | Sets the filesystem exec bit, which is what `cap run` needs | With `core.fileMode=true`, Git shows `old mode 100644 → new mode 100755` as an **unstaged** modification (modified count 35 → 36). Nothing is staged. Reverse with `chmod u-x android/gradlew`. |
| `git update-index --chmod=+x android/gradlew` | Changes the **index** mode only; the filesystem stays 664 | **Stages** a change, which this branch's rules forbid without authorization. Doesn't fix `cap run` on its own. |
| Permanent fix | Both of the above, then a commit | A future authorized commit only |

**Recommendation:** owner authorizes `chmod u+x android/gradlew` for the duration of the device test. Either revert it afterwards or keep it as a known unstaged mode change until a commit phase.

### 4.2 Debug keystore behavior and the authorization needed

- `cap run` → `./gradlew assembleDebug` → the AGP task `validateSigningDebug`. When the default debug signing config's store is missing, this task **creates `~/.android/debug.keystore`**:
  - store and key password `android`, alias `androiddebugkey`;
  - self-signed certificate `CN=Android Debug,O=Android,C=US`.
- `processDebugManifest` and `processDebugResources` (used in earlier phases) do **not** create it.
- The project's `mdb-release-signing.gradle` affects only the **release** build type, and only when `MDB_ANDROID_UPLOAD_KEYSTORE_*` is set (currently unset). It has no effect on debug signing.
- The debug keystore is **not** a Play upload or signing key and must never be used for release. It is a per-machine development credential, and it determines the signature of the debug APK on the phone.
- **Authorization needed (owner, explicit):** "Authorize creation of `~/.android/debug.keystore` by the first Android debug build on this host, for staging device testing only."
  - Optional cleanup decision afterwards: keep it (reusing it lets later debug installs update in place) or delete it.

## 5. Host-side traffic findings (must be fixed before launch)

The device allowlist (§8) covers WebView traffic. Host processes can also contact third parties:

| Source | Finding | Mitigation (no code change) |
|---|---|---|
| Next.js dev server telemetry | `next telemetry status` → **Enabled**. `NEXT_TELEMETRY_DISABLED` is unset in the shell, the staging file, and the launcher. Endpoint `telemetry.nextjs.org` is Vercel-operated, which is a **stop-list class**. | Launch as `NEXT_TELEMETRY_DISABLED=1 node scripts/run-staging-dev.mjs`. `buildStagingLaunchPlan` passes the parent env through (`{ ...processEnv, ...fileEnv, … }`, `lib/android-staging-isolation.mjs:242`). |
| Capacitor CLI telemetry | No `~/.config/capacitor/sysconfig.json` exists. `telemetry.js:59-66`: on the first **interactive** command, telemetry is set to `true` and a metric is sent to Ionic. Earlier pipeline runs were non-interactive, so this never triggered. | Run `npx cap telemetry off` once beforehand. It uses `wrapAction`, not `telemetryAction`, so it writes the local sysconfig only and sends nothing. |
| Gradle | Wrapper 8.14.3 is cached and debug dependencies resolved in earlier phases. On a cache miss, Gradle contacts Google and Maven repositories (not stop-list hosts). | Optionally run the first build as `(cd android && ./gradlew assembleDebug --offline)` so a cache miss fails instead of downloading. This also creates the debug keystore, so it needs the same §4.2 authorization. |
| Dev server to Supabase | Server-side calls go to the staging project only (preflight resolver checks) | None |
| Client bundle | No Google Fonts, Vercel Analytics or Speed Insights, Sentry, Stripe.js, push, or email SDKs. No `remotePatterns`. No client `fetch` to a hard-coded Production origin. The `app/layout.tsx` fallback is `http://localhost`. `public/sw.js` is a same-origin pass-through. | None |

**Recommended later hardening (separate phase, code change):** add `NEXT_TELEMETRY_DISABLED=1` to the staging launch plan, and have the preflight fail if Capacitor telemetry is not explicitly `false`.

## 6. Network inspection tooling

- No Chrome, Chromium, Brave, or Edge binary, snap, or flatpak is installed. Firefox is present but **cannot** inspect an Android WebView.
- Two options, both owner decisions:
  - **A (simplest):** install Chromium or Google Chrome from a verified, signed source (Mint/Ubuntu apt repository or Google's signed `.deb`). Then use `chrome://inspect/#devices` → `com.digitalmusicdatabase.app` WebView → **inspect** → **Network**.
  - **B (no browser install):** a small Node 22 Chrome DevTools Protocol (CDP) client using the built-in `WebSocket` (present, `node v22.23.5`). It would connect via `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>` and log the host of every `Network.requestWillBeSent` and `Network.webSocketCreated` against the allowlist, stopping on any violation. This needs a separately authorized implementation phase; it is **not** written here.
- **Important:** DevTools records only after it attaches. The initial page load happens before that, so after attaching, enable **Preserve log**, then **reload** the page from DevTools before judging the host list.

## 7. Payment-lock, download, and biometric expectations (from code)

| Lock | Env (unset = locked) | Expected user-visible result |
|---|---|---|
| Subscriptions | `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED` | "Subscriptions coming at full launch." |
| Ringtone purchases | `…_PAID_RINGTONE_PURCHASES_LOCKED` | "Purchases coming at full launch." (API 403) |
| Sales checkout | `…_PAID_SALES_CHECKOUT_LOCKED` | "Purchases coming at full launch." (code `SALES_CHECKOUT_LOCKED`) |
| Sponsor checkout | `…_SPONSOR_CHECKOUT_LOCKED` | "Sponsor payment activation is coming at full launch." |
| Payout requests | `…_PAYOUT_REQUESTS_LOCKED` | "Payout requests are paused until full launch." (403, `PAYOUT_REQUESTS_LOCKED`) |

None of the five is set in the staging file (preflight: "no public beta payment lock disabled"). In every case the pass criterion is: lock message shown, **no** request to any `stripe.com` host, and no navigation away from `localhost:3010`.

**Downloads:**

- `lib/blob-download.ts` clicks an `<a download>` link and then, on Android, calls `window.open(blobUrl)`.
- The app has no native download plugin or `DownloadListener`, so whether the A32 WebView saves a file, plays inline, or does nothing is **unknown**. Record the observed behavior; do not assume PASS.
- The 9D ringtone PASS was in **Chrome on the Production website**, not the app shell.

**Biometric mismatch:**

- The "Biometric unlock unavailable here" notice appears only when the **same app install** holds an enrollment written under a **different Supabase project**.
- A fresh staging debug install starts with scope `none`. Producing a foreign enrollment would require enrolling against Production (forbidden) or a second non-Production project (none is configured).
- Under staging-only rules, the mismatch notice is therefore **not reproducible on device**. It stays covered offline by `verify:biometric-session` (passes).
- On device, check the reachable states: none → password login; enroll on staging → scope `active` (and **no** mismatch notice); unlock, cancel → password fallback, and lockout.

## 8. Safe test sequence (run only after §10 actions 1–7)

**Allowlist** (WebView, any scheme):

- `http://localhost:3010` and `ws://localhost:3010` (dev and live-reload websocket);
- `https://jzlegcbotqfzevtczwhx.supabase.co` and `wss://jzlegcbotqfzevtczwhx.supabase.co`;
- `https://jzlegcbotqfzevtczwhx.storage.supabase.co`;
- non-network `blob:` and `data:` URLs.

**STOP immediately** on any other host, and specifically on:

- `aehuszoadgqtbkxsliyy` (Production project), `digitalmusicdatabase.com`, `music-data-base.vercel.app`, `*.vercel.app`, `vercel.com`, `telemetry.nextjs.org`;
- `stripe.com`, `js.stripe.com`, `checkout.stripe.com`, `api.stripe.com`;
- any email provider (Resend, SendGrid, Postmark, Mailgun, SES, SMTP);
- push providers (`fcm.googleapis.com`, OneSignal, APNs).

**STOP procedure:**

1. Ctrl+C the `cap run` terminal. SIGINT reverts the live-reload config and manifest.
2. Run `adb shell am force-stop com.digitalmusicdatabase.app`.
3. Ctrl+C the staging launcher.
4. Run cleanup step C1–C8.
5. Record the offending host, request path class, and screen. Do not retry until reviewed.

### P — Pre-flight (host, offline)

| # | Command / action | Pass criterion |
|---|---|---|
| P1 | `git status --porcelain android capacitor.config.ts > <scratch>` | Snapshot saved (currently only ` M android/app/src/main/AndroidManifest.xml`) |
| P2 | `source "$HOME/.config/mdb-android/build-env.sh"` | `JAVA_HOME` and `ANDROID_HOME` set |
| P3 | `npm run verify:android-staging-preflight` | `ANDROID_STAGING_PREFLIGHT=PASS` (18/18) |
| P4 | `npm run verify:android-release-pipeline` | `FAILS=0`; generated config is Production (baseline) |
| P5 | `npx cap telemetry off` | "opted out" or "already off" |
| P6 | Phone attached; `adb devices` read locally only | One entry, state `device` |
| P7 | `adb shell pm list packages com.digitalmusicdatabase.app` | No output. Otherwise **stop** (see §2 step 7). |
| P8 | `adb shell getprop ro.build.version.release` | Record the Android version |

### L — Launch (staging only)

| # | Command / action | Pass criterion |
|---|---|---|
| L1 | Terminal A: `NEXT_TELEMETRY_DISABLED=1 node scripts/run-staging-dev.mjs` | Preflight PASS is printed, then Next "Ready" on `127.0.0.1:3010` |
| L2 | `ss -ltn 'sport = :3010'` | Listener is `127.0.0.1:3010` only, not `0.0.0.0` |
| L3 | (Optional, authorized) `(cd android && ./gradlew assembleDebug --offline)` | Builds offline; creates the debug keystore |
| L4 | Terminal B: `npx cap run android --live-reload --host localhost --port 3010 --forwardPorts 3010:3010 --target <device-id>` | APK built, installed, `adb reverse tcp:3010` set, "App running with live reload listing for: http://localhost:3010" |

For L4, either pick the device from the interactive prompt or use `--target-name`. **Do not paste the device id into chat or docs.**

### N — Network check before authentication

| # | Action | Pass criterion |
|---|---|---|
| N1 | Attach DevTools (§6 A or B); enable Preserve log and Disable cache | Attached to `com.digitalmusicdatabase.app` WebView |
| N2 | Reload from DevTools; wait for the home page to load fully | Page renders from `localhost:3010` |
| N3 | Review every request host (Domain column), including websockets and the service worker target | **Only** allowlist hosts. Anything else → STOP. |
| N4 | Browse 2–3 public screens without signing in | Still allowlist-only |

### A — Authentication (staging accounts only)

| # | Action | Pass criterion |
|---|---|---|
| A1 | Sign in with the **staging listener** test account (password) | Auth requests go only to `jzlegcbotqfzevtczwhx.supabase.co`; signed in |
| A2 | (Negative) Wrong password once | Staging login hint naming `jzlegcbotqfzevtczwhx` |
| A3 | Do **not** use sign-up, password reset, magic links, or Production credentials | These trigger staging email sending and Site URL redirects |

### B — Biometric

| # | Action | Pass criterion |
|---|---|---|
| B1 | Fresh install, before enrollment | No biometric unlock prompt and no mismatch notice |
| B2 | Settings → enable biometric unlock (staging account) | Enrollment succeeds; scope `active`; Enable/Disable visible; **no** "other environment" note |
| B3 | Background → foreground / relaunch | Biometric prompt; unlock restores the session |
| B4 | Cancel the prompt | Password sign-in path offered; no silent sign-in |
| B5 | Repeated failures | Lockout handled; password path still available |
| B6 | Mismatch notice | **Not reproducible staging-only** (§7). Record "covered by `verify:biometric-session`; on-device N/A". |

### M — Media

| # | Action | Pass criterion |
|---|---|---|
| M1 | Play a staging song | Audio plays; media requests go to `localhost:3010` or `jzlegcbotqfzevtczwhx.storage.supabase.co` only |
| M2 | Play a staging video (if one exists) | Same |
| M3 | Global player pause, seek, and next; background audio | Behaves; no new hosts |

### D — Downloads

| # | Action | Pass criterion |
|---|---|---|
| D1 | Free ringtone or download on a staging item (if available) | Record the observed outcome truthfully: saved file (Samsung Files → Downloads, name and size), inline playback, or nothing |
| D2 | Paid item download without entitlement | Denied (no file) |

### L$ — Payment locks

| # | Action | Pass criterion |
|---|---|---|
| L$1 | Subscription plan "upgrade" | "Subscriptions coming at full launch."; no Stripe request |
| L$2 | Ringtone purchase | "Purchases coming at full launch." |
| L$3 | Song or beat sales checkout | "Purchases coming at full launch." |
| L$4 | Sponsor payment (creator account, if provisioned) | "Sponsor payment activation is coming at full launch." |
| L$5 | Payout request (creator account, if provisioned) | "Payout requests are paused until full launch." |

### C — Cleanup (always, including after a STOP)

| # | Command / action | Pass criterion |
|---|---|---|
| C1 | Sign out in the app (optional; C3 wipes the data anyway) | Signed out |
| C2 | Ctrl+C terminal B (`cap run`) | SIGINT handler reverts `capacitor.config.json` and the Cordova manifest |
| C3 | `adb uninstall com.digitalmusicdatabase.app` | `Success`. Removes the debug app with its staging session, SecureStorage enrollment, and caches. |
| C4 | `adb reverse --remove tcp:3010` then `adb kill-server` | Reverse removed; daemon stopped |
| C5 | Ctrl+C terminal A (staging launcher) | `ss -ltn 'sport = :3010'` empty |
| C6 | `grep -c localhost android/app/src/main/assets/capacitor.config.json` | `0`. If the `cap run` process died without SIGINT, the localhost config remains; the release guard (exit 7) would block a bundle, but fix it with `npx cap sync android` and re-check. |
| C7 | `git status --porcelain android capacitor.config.ts \| diff <scratch> -` | No difference, apart from the authorized `gradlew` mode change if kept |
| C8 | `npm run verify:android-release-pipeline` | `FAILS=0` (generated config back to Production) |
| C9 | Owner decisions: revert `chmod u-x android/gradlew`? Keep or delete `~/.android/debug.keystore`? Delete `android/app/build/outputs/apk/debug/` (gitignored)? Turn off USB debugging and revoke authorizations on the phone? | Recorded |

## 9. Backup policy

**Verified offline (this phase):**

- The current unsigned AAB is **unchanged since 10S.55**:
  - path: `android/app/build/outputs/bundle/release/app-release.aab`;
  - size 17,973,313 bytes; mtime `2026-12-18 00:06:16.618690916 -0500`;
  - SHA-256 `de67597e62d29dc7e49d4a16bced584e755c34b833cd95d2bb0e32e1404bf284`;
  - 0 signature entries.
- `npm run verify:android-backup-policy` → `ANDROID_BACKUP_POLICY=PASS`:
  - source manifest: `allowBackup=false`, `@xml/data_extraction_rules`, `@xml/backup_rules`;
  - `cloud-backup` and `device-transfer` each exclude all 9 domains;
  - full-backup-content excludes all 9;
  - both merged debug and both merged release manifests keep the policy;
  - **the AAB's compiled manifest has `allowBackup=false` and both rule references, its compiled rules match the source, and it is unsigned.**

**Not verifiable without a real device backup and restore (not tested, not claimed):**

- Whether Android cloud backup (`adb shell bmgr backupnow …`, which needs a backup transport and Google account) actually stores nothing for the app.
- Whether Samsung **Smart Switch** or Android device-to-device transfer honors `<device-transfer>` exclusions on this OEM build.
- The restore outcome: a freshly restored or transferred install should have no session, no SecureStorage enrollment, and require password sign-in.
- Which rule set applies:
  - Android 12+ uses `dataExtractionRules`;
  - Android 11 and below uses `fullBackupContent`;
  - the A32's Android version is unrecorded (P8 records it).
- The device test installs a **debug APK** built by `cap run`, not the AAB. The merged debug manifest carries the policy (verified). The installed APK itself is not separately inspected.

A backup and restore test would need its own authorized phase, a disposable staging account, and possibly Google-account and backup traffic from the device (outside the app WebView).

## 10. Exact next actions (in order)

| # | Owner / agent | Action | Authorization |
|---|---|---|---|
| 1 | Owner | Provision staging **listener** and **creator** test accounts with `profiles` rows in `jzlegcbotqfzevtczwhx`. Store credentials outside the repo and chat. | **Staging write.** Separate phase. |
| 2 | Owner | (Read-only) In the staging dashboard, note Auth Site URL and Redirect URLs. Add `http://localhost:3010` only if recovery or sign-up testing is ever planned. | Dashboard; not needed for password login |
| 3 | Owner | Confirm staging has playable songs, video, and a free ringtone, or accept N/A for M2 and D1 | Read-only |
| 4 | Owner | Authorize `chmod u+x android/gradlew` (unstaged mode change) | Explicit |
| 5 | Owner | Authorize creation of `~/.android/debug.keystore` by the first debug build | Explicit |
| 6 | Owner | Install Chromium or Chrome from a verified signed source (§6 A), **or** authorize a CDP-allowlist helper phase (§6 B) | Package install (network) or code phase |
| 7 | Owner / agent | `npx cap telemetry off` (local write); always launch with `NEXT_TELEMETRY_DISABLED=1` | Low risk |
| 8 | Owner | Phone: Developer options, USB debugging, File transfer mode, accept the RSA prompt. Apply the §2 step 6 fallback only on `no permissions`. | Phone-side; sudo only for the fallback |
| 9 | Owner | Accept that the on-device biometric mismatch check is N/A under staging-only rules (§7), or authorize a second non-Production project approach | Decision |
| 10 | Owner + agent | Run §8 P → L → N → A → B → M → D → L$ → C, and record results in a new audit | After 1–9 |

## 11. Verification evidence (this phase)

Run under `NODE_OPTIONS="--import <scratch>"`:

| Command | Exit | Key result |
|---|---|---|
| `npm run verify:android-staging-preflight` | 0 | 18/18 PASS; `STAGING_SERVER=http://127.0.0.1:3010` |
| `npm run verify:android-staging-isolation` | 0 | PASS |
| `npm run verify:android-backup-policy` | 0 | `ANDROID_BACKUP_POLICY=PASS` incl. AAB |
| `npm run verify:android-release-pipeline` | 0 | `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0` |
| `npm run verify:capacitor-android` | 0 | 28/28 |
| `npm run verify:public-beta-locks` | 0 | PASS |
| `npm run verify:biometric-session` | 0 | PASS (includes mismatch UX tests) |
| `npx --no-install next telemetry status` | 0 | `Status: Enabled` (finding, §5) |

## 12. Git impact

| | Before 10S.56 | After 10S.56 |
|---|---|---|
| HEAD | `0f788aa` | `0f788aa` (unchanged) |
| Modified (tracked) | 35 | 35 |
| Staged | 0 | 0 |
| Untracked | 239 | **240** (this document) |

- No source, config, manifest, or permission changes.
- Nothing staged or committed.
- Outside the repo:
  - `~/.android/adbkey` and `adbkey.pub` were created by the adb daemon start (§1);
  - verifier logs are in `<scratch>`.
