# Phase 10S.57 — Android Device-Test Local Prerequisites and WebView Network Watch

**Date:** 2026-12-18 (local, -0500)
**Branch / HEAD:** `fix/phase-10r-private-media-delivery` @ `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`
**Android public release:** remains **ON HOLD**.

## 0. Outcome

All three owner-authorized local prerequisites from 10S.56 are complete. No device build, install, server launch, or network request was made.

| Item | Result |
|---|---|
| `android/gradlew` exec bit (`chmod u+x`) | **Done.** Filesystem 664 → 764; Git shows an **unstaged** `mode change 100644 => 100755`; index still `100644`. |
| Standard debug keystore `~/.android/debug.keystore` | **Done.** Created by AGP's own `:app:validateSigningDebug` task, offline. No APK built. |
| WebView network watch (Node/adb, instead of Chromium) | **Done.** `lib/android-webview-network-watch.mjs`, CLI `scripts/watch-android-webview-network.mjs`, 16 offline tests, mutation-checked |
| Cross-environment biometric mismatch | **Accepted as automated coverage only** (`verify:biometric-session`). No Production credentials used or to be used. |

## 1. Authorizations and boundaries

| Owner authorization / restriction | How it was honored |
|---|---|
| `chmod u+x android/gradlew` | Exactly that command; nothing staged |
| Standard local debug keystore only; no Play upload key | `MDB_ANDROID_UPLOAD_KEYSTORE_PATH`, `_PASSWORD`, `_KEY_ALIAS`, and `_KEY_PASSWORD` confirmed **unset**, and additionally removed with `env -u` for the Gradle run. `mdb-release-signing.gradle` reads only those variables and applies only to the release build type. No upload keystore was created, read, or referenced. |
| Production, payment, signing, deployment, Play restrictions | No Production contact, no signing of any artifact, no deployment, no Play Console. AAB unchanged (SHA-256 prefix `de67597e62d29dc7`). |
| No stage or commit | Staged count 0 |

## 2. `android/gradlew`

```text
before: 664 -rw-rw-r--   index 100644
after:  764 -rwxrw-r--   index 100644
git diff --summary: mode change 100644 => 100755 android/gradlew   (unstaged)
```

`npx cap run android` can now invoke `./gradlew`.

- **Revert:** `chmod u-x android/gradlew`.
- **Making it permanent:** a future authorized commit of mode `100755`.

## 3. Debug keystore

**Command** (offline, upload env removed):

```bash
cd android && env -u MDB_ANDROID_UPLOAD_KEYSTORE_PATH -u MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD \
  -u MDB_ANDROID_UPLOAD_KEY_ALIAS -u MDB_ANDROID_UPLOAD_KEY_PASSWORD \
  ./gradlew :app:validateSigningDebug --offline
```

**Result:**

- Gradle output: `preBuild UP-TO-DATE`, `preDebugBuild UP-TO-DATE`, `validateSigningDebug` executed; `BUILD SUCCESSFUL in 3s`.
- No `android/app/build/outputs/apk` directory exists afterwards, so no APK was built.

| Property (from `keytool -list -v`, no key material printed) | Value |
|---|---|
| Path / size | `~/.android/debug.keystore`, 2,618 bytes |
| Type | PKCS12, 1 entry |
| Alias | `androiddebugkey` |
| Owner | `C=US, O=Android, CN=Android Debug` |
| Validity | 2026-12-18 → 2056-12-10 (AGP default, 30 years) |
| Key | 2048-bit RSA, SHA256withRSA |
| Mode | AGP created it as 664; **tightened to 600** because it holds a private key |

This is the standard, well-known Android debug identity, whose password `android` is public. It signs **debug** builds on this host only. It must never be used for release or Play upload, and nothing in the build wires it to the release type. It is the only keystore under `~/.android`.

## 4. WebView network watch

### 4.1 Files

| File | Status | Purpose |
|---|---|---|
| `lib/android-webview-network-watch.mjs` | New (untracked) | Policy, classifier, socket discovery, CDP watch runtime (dependency-injected adb, fetch, and WebSocket) |
| `lib/android-webview-network-watch.test.mjs` | New (untracked) | 16 offline tests with fake adb and fake DevTools sockets |
| `scripts/watch-android-webview-network.mjs` | New (untracked) | CLI |
| `package.json` | Modified (prior WIP preserved) | `verify:android-webview-network-watch`, `watch:android-webview-network` |

### 4.2 Behavior

1. **Preconditions** (fail closed, exit 2, nothing forwarded):
   - `adb get-state` must be `device`, meaning exactly one authorized device (or `ANDROID_SERIAL`);
   - `adb shell pidof com.digitalmusicdatabase.app` must return exactly one PID;
   - `/proc/net/unix` must contain `@webview_devtools_remote_<that PID>`. That socket exists only for debuggable builds; release builds disable WebView debugging (`CapConfig.java:286`).
2. **Forwarding:** `adb forward tcp:9333 localabstract:webview_devtools_remote_<pid>`. Targets are listed from the hard-coded loopback URL `http://127.0.0.1:9333/json/list`.
3. **Attaching:**
   - Polls every 1.5 s and attaches to `page`, `iframe`, `service_worker`, `worker`, and `shared_worker` targets, always over `ws://127.0.0.1:9333/...`.
   - Sends `Network.enable` to each. The **first page** also gets `Page.reload {ignoreCache:true}`, so the initial load is captured; disable with `--no-reload`.
4. **Classifying:** every `Network.requestWillBeSent` and `Network.webSocketCreated` URL is classified:
   - **allow:**
     - `http`/`ws` to `localhost` or `127.0.0.1` on **exactly** the staging port (default 3010);
     - `https`/`wss` on the default port to `jzlegcbotqfzevtczwhx.supabase.co` or `jzlegcbotqfzevtczwhx.storage.supabase.co`.
   - **ignore:** `blob:`, `data:`, `about:`, `javascript:`, `chrome-error:`, `devtools:`.
   - **stop** (everything else), labelled by category:
     - `production`: Production project ref, `digitalmusicdatabase.com`, `music-data-base.vercel.app`;
     - `vercel`: `*.vercel.app`, `vercel.com`, Vercel insights/scripts, `nextjs.org` telemetry;
     - `stripe`: `stripe.com`, `stripe.network`, `stripecdn.com`;
     - `email`: Resend, SendGrid, Postmark, Mailgun, SES, Mailchimp/Mandrill, SparkPost;
     - `push`: FCM, Firebase installations/registrations, OneSignal, APNs;
     - otherwise `unexpected`. This includes other localhost ports, `https://localhost`, non-TLS Supabase, non-default ports, other Supabase projects, and look-alike hosts.
5. **On the first stop:**
   - prints `STOP <origin> category=… target=…`;
   - runs `adb shell am force-stop com.digitalmusicdatabase.app` (unless `--no-force-stop`);
   - closes sockets, removes the forward;
   - prints the summary and `NETWORK_WATCH_RESULT=STOP`, then exits 3.
6. **Ctrl+C:** summary, forward removed, `NETWORK_WATCH_RESULT=PASS`, exit 0.
7. **Endpoint unreachable** 4 polls in a row (app closed or restarted, which changes the PID and socket): `VISIBILITY LOST`, `NETWORK_WATCH_RESULT=INCOMPLETE`, exit 4. Pause testing and restart the watch.
8. **Privacy:** only origins (`scheme://host[:port]`) are ever logged, never paths, queries, userinfo, headers, or bodies. Signed media URLs and auth requests carry tokens. adb stdout and stderr are never echoed, because they can contain the device serial.

**Known limits (documented, not hidden):**

- Only WebView traffic is visible. Host processes (Next dev server, Gradle, Capacitor CLI) and phone system services are out of scope; §5 of 10S.56 covers host telemetry.
- Requests made before attachment are recovered only by the automatic reload.
- Targets created and destroyed between polls (under 1.5 s) could be missed. That's unlikely for this app: one page plus `public/sw.js`.

### 4.3 Usage (within the 10S.56 §8 sequence, after step L4)

```bash
source "$HOME/.config/mdb-android/build-env.sh"
npm run -s watch:android-webview-network            # keep running through N, A, B, M, D, L$ steps
# options: -- --port 3010 --devtools-port 9333 --no-reload --no-force-stop
```

This replaces the 10S.56 §6 option A (`chrome://inspect`) for step N1–N4. Exit 3 triggers the STOP procedure.

## 5. Verification

### 5.1 Unit tests (`npm run verify:android-webview-network-watch`, network guard on)

16/16 PASS:

- allowlist;
- ignored local schemes;
- 15 stop-category cases;
- 11 near-miss `unexpected` cases plus unparseable input;
- port exactness;
- origin redaction;
- `/proc/net/unix` parsing;
- origin counting and violation records;
- runtime pass path: page and service-worker attach, reload only on the page, loopback WebSocket URLs, forward added and removed, no force-stop, no path or token in logs;
- `--no-reload`;
- runtime violation: force-stop, cleanup, stops at the first violation, no secrets in logs;
- Production traffic from a service worker;
- `--no-force-stop`;
- 5 precondition failures, which don't forward and don't leak the fake serial;
- visibility lost;
- socket selection.

### 5.2 Mutation checks

Each mutation was applied temporarily; the file was restored byte-identical (`cmp`) and the clean run had 0 failures.

| Mutation | Failing tests |
|---|---|
| Drop the exact-port check from the allowlist | 2 |
| Remove `am force-stop` on violation | 1 |
| Leak path and query into `describeOrigin` | 4 |

### 5.3 CLI smoke (no device attached)

| Invocation | Result |
|---|---|
| `--devtools-port 3010` | `PRECONDITION --devtools-port must differ from the staging port`, exit 2 |
| `--port abc` | `PRECONDITION --port must be a port between 1024 and 65535`, exit 2 |
| No args, no device | `PRECONDITION adb has no single authorized device …`, exit 2 |

The no-device run started the local adb daemon on loopback; it was stopped afterwards (`adb kill-server`, 0 processes).

### 5.4 Regression

All run under `NODE_OPTIONS=--import <scratch>`.

| Command | Exit | Key result |
|---|---|---|
| `verify:android-staging-preflight` | 0 | 18/18 |
| `verify:android-staging-isolation` | 0 | PASS |
| `verify:android-backup-policy` | 0 | PASS incl. AAB |
| `verify:android-release-pipeline` | 0 | `FAILS=0` |
| `verify:capacitor-android` | 0 | 28/28 |
| `verify:public-beta-locks` | 0 | PASS |
| `verify:biometric-session` | 0 | PASS (includes cross-environment mismatch UX) |
| `verify:android-build-host` | 0 | `FAILS=0` (`Gradle wrapper executes`) |
| `verify:android-webview-network-watch` | 0 | 16/16 |
| `npx tsc --noEmit -p .` | 0 | clean |
| `npx eslint` (3 new files) | 0 | clean |

0 secret-pattern hits in all logs.

## 6. Remaining before the device test

1. **10S.58 (authorized, separate):** create the staging listener and creator test accounts with `profiles` rows, and verify beta access.
   - Beta app access per `lib/founding-access.ts` `resolveOrdinaryAppAccess`: a `profiles` row exists, the auth email is confirmed, and there's no `rejected` or invite-`pending` `founding_members` row.
2. **Before launch** (10S.56 §8 P5 and L1):
   - `npx cap telemetry off`;
   - launch with `NEXT_TELEMETRY_DISABLED=1 node scripts/run-staging-dev.mjs`.
3. **Phone setup** (10S.56 §2): Developer options, USB debugging, File transfer mode, RSA prompt.

## 7. Git impact

| | Before 10S.57 | After 10S.57 |
|---|---|---|
| HEAD | `0f788aa` | `0f788aa` |
| Modified (tracked) | 35 | **36** (`android/gradlew` mode; `package.json` was already modified) |
| Staged | 0 | 0 |
| Untracked | 240 | **244** (watch lib, test, CLI, this document) |

- Outside the repo: `~/.android/debug.keystore` (new, mode 600); logs in `<scratch>`.
- Nothing staged or committed.
