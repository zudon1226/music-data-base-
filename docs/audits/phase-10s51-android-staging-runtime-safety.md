# Phase 10S.51 — Android staging runtime safety assessment

**Branch:** `fix/phase-10r-private-media-delivery`  
**HEAD:** `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`  
**Date:** 2026-12-17 (EST, UTC-05:00)  
**Method:** Repository and local file inspection only, plus one **offline** run of the real Supabase project resolver under a network guard (`fetch`/sockets blocked).
- No HTTP requests to Production, Preview, Supabase, Vercel, or Stripe.
- No build, install, `cap sync`, or debug keystore.
- No secret values printed. Keys are reported only as set/unset plus their JWT project ref and role.

**Prior:** [10S.50](./phase-10s50-android-studio-device-readiness.md) (device readiness)

## Verdict

**Safe staging device testing is possible with existing infrastructure, no tracked-file content changes, and one file-mode change (`android/gradlew` executable).** It uses the repo's local staging launcher (`scripts/run-staging-dev.mjs`, staging Supabase `jzlegcbotqfzevtczwhx`) and Capacitor CLI's built-in live-reload override over a USB `adb reverse` tunnel.

It is **not yet executable**: it still needs the 10S.50 host and device prerequisites and owner approval of the debug keystore (§8).

**Vercel Preview is not recommended** for the native app at this time (§5.2).

---

## 1. Capacitor server URL and environment selection

| Item | Finding |
|------|---------|
| App model | **Remote-URL WebView shell.** `webDir: "www"` contains only a "Loading Music Data Base…" placeholder (`www/index.html`). All UI, API calls, auth, and media come from the site in `server.url`. |
| `capacitor.config.ts` | `server.url: "https://www.digitalmusicdatabase.com"`, `cleartext: false`, `androidScheme: "https"`. **Hardcoded; no environment selection.** |
| Generated `android/app/src/main/assets/capacitor.config.json` (gitignored) | Same Production URL (from 10S.47 sync) |
| Generated `res/xml/config.xml` | `<access origin="*" />` (Capacitor default) |
| Native credentials in the app | **None.** No Supabase URL or keys, Stripe keys, or service-role material in `android/`. The backend is decided entirely by the loaded website's build-time and server env. |
| Guards that pin Production | `verify:capacitor-android` (`config.includes("https://www.digitalmusicdatabase.com")`); `assessReleaseCapacitorServer()` in `verify:android-release-pipeline`, the 10S.47 runner test, and `lib/android-release-pipeline.test.mjs`. The latter **fails if `capacitor.config.ts` contains `localhost` or `127.0.0.1` anywhere.** |

**Consequence:** the committed config must stay Production-only. Any staging target must be applied **outside** `capacitor.config.ts`.

## 2. Android debug and release configuration

| Variant | Server | Signing | Notes |
|---------|--------|---------|-------|
| debug | Same `server.url` (Production) unless overridden at sync or run time | AGP debug keystore (not yet created) | Same `applicationId` as release |
| release | Production | Upload key via env only; unsigned otherwise | 10S.47 runner always re-syncs from committed config before Gradle |

There are no product flavors, no `applicationIdSuffix`, and no `buildConfigField` or env-driven URL in Gradle. **Today, building and installing a debug APK would point the phone at live Production.**

## 3. Existing staging infrastructure

### 3.1 Supabase project resolver (`lib/supabase-config.ts`)

- Production ref: `aehuszoadgqtbkxsliyy`.
- Staging is **locked** to `jzlegcbotqfzevtczwhx` (`PREVIEW_STAGING_SUPABASE_PROJECT_REF`).
- Staging requires **all** of the following:
  - `MDB_PREVIEW_SUPABASE_ENABLED=1` and `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED=1`;
  - browser identity `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY=preview-staging`;
  - a staging URL;
  - anon and service-role JWTs whose `ref` matches;
  - either a Vercel `preview` tier, or `local` tier with `MDB_LOCAL_SUPABASE_STAGING=1`.
- Mixed or partial configurations **throw**.

**Offline resolver evidence** (real module, network blocked):

| Environment simulated | Server selection | Browser selection |
|-----------------------|------------------|-------------------|
| Staging launcher env (`.env.staging.local` + `VERCEL_ENV=preview`) | **preview-staging `jzlegcbotqfzevtczwhx`** | **preview-staging `jzlegcbotqfzevtczwhx`** |
| Vercel Preview **without** staging flags | **production `aehuszoadgqtbkxsliyy`** | **production** |
| Production tier with staging flags | **throws** (`…cannot be set on production deployments`) | (build-time identity) |
| Bare env (plain `npm run dev`, no staging file) | **production** | **production** |

**Key hazard:** the resolver **fails toward Production**. A Preview URL, or a plain `npm run dev`, is **not** staging unless the staging flags and identity are present. "It's a Preview" is not proof of isolation.

### 3.2 `.env.staging.local`

Gitignored (`.gitignore:25 .env*`). Values inspected without printing secrets:

| Key | State |
|-----|-------|
| `MDB_LOCAL_SUPABASE_STAGING` | `1` |
| `MDB_PREVIEW_SUPABASE_ENABLED` / `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED` | `1` / `1` |
| `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY` | `preview-staging` |
| `NEXT_PUBLIC_SUPABASE_URL` | ref `jzlegcbotqfzevtczwhx` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | set; JWT ref `jzlegcbotqfzevtczwhx`, role `anon` |
| `SUPABASE_SERVICE_ROLE_KEY` | set; JWT ref `jzlegcbotqfzevtczwhx`, role `service_role` (**server process only**) |
| Stripe, email, SITE_URL, or other provider keys | **none** |
| Any value referencing the Production ref | **none** |

`.env.local` contains only `VERCEL_OIDC_TOKEN` (no Supabase keys).

Next.js 16.2.6 loads `process.env` first, then `.env.$(NODE_ENV).local` → `.env.local` → `.env.$(NODE_ENV)` → `.env` (bundled docs). **It does not read `.env.staging.local` by itself.**

### 3.3 Local staging launcher (`scripts/run-staging-dev.mjs`, tracked, unchanged)

- Reads `.env.staging.local` (app root or parent clone root) and exits 1 if it's missing.
- Sets `VERCEL_ENV=preview`, `VERCEL=1`, `PORT=3010` (default).
- File values **override** inherited env.
- Spawns `npm run dev -- -p 3010`.
- Prior use: [phase 8M](../research/phase-8m-video-security-release-readiness.md) (`http://127.0.0.1:3010`, preview-staging).
- `next dev` binds **`0.0.0.0` by default** (`next dev --help`), so the server is reachable on the LAN unless firewalled.
- `next.config.ts` `allowedDevOrigins` already includes `localhost` and `127.0.0.1`, so no change is needed for a USB-tunneled `localhost` origin.

### 3.4 Vercel hosts

| Host | Role |
|------|------|
| `www.digitalmusicdatabase.com` | Production |
| **`music-data-base.vercel.app`** | **Production alias** (same artifact as `www`, per earlier audits). It looks like a Preview but is **not**. Never use it for staging. |
| `music-data-base-<hash>-zudon1226-5137s-projects.vercel.app` | Per-deployment URLs (Preview or Production). Staging status depends on that deployment's env (§3.1). |

The staging copy in `lib/auth-preview-staging-notice.ts` says "After Vercel Preview login", which indicates **Vercel Deployment Protection** on Preview.

## 4. Authentication, storage, media, downloads, API routing

| Area | Behavior | Staging implication |
|------|----------|---------------------|
| API routing | Relative `/api/...` on `window.location.origin` (e.g. `app/page.tsx` builds URLs from `window.location.origin`) | Follows whatever host the WebView loads |
| Supabase auth (browser) | `resolveBrowserSupabaseProjectSelection()`; build-time identity | Staging host → staging auth |
| Server routes | `resolveServerSupabaseProjectSelection()`; service-role key server-side only | Staging launcher → staging DB and Storage |
| Storage / private media | Bucket policies and signed playback keyed off selection (`song-private-bucket-policy.ts`, `video-private-bucket-policy.ts`, `video-signed-playback-client.ts`) | Staging buckets |
| Downloads | `lib/blob-download.ts` via API-issued URLs | Staging objects |
| `getPublicSiteUrl()` | `NEXT_PUBLIC_SITE_URL` or **`http://localhost:3000`** (unset in staging env) | Used for Stripe return URLs, legal, and launch routes. Checkout is beta-locked and staging has **no Stripe keys**. |
| Password recovery | `resetPasswordForEmail(…, { redirectTo: resolvePasswordRecoveryRedirectUrl() })` | Email links open in the system browser, not the app. Avoid recovery and signup flows; use pre-created staging test accounts. |
| Off-host navigation | Capacitor opens hosts other than `server.url` (and `allowNavigation`, unset) in the **system browser** | Links to `digitalmusicdatabase.com` leave the app. Do not sign in there during staging tests. |

**Hardcoded Production references in runtime code** (non-test):
- `lib/legal-policies.ts` contact email and site label;
- `lib/pwa/mdb-pwa.ts` PWA id;
- `app/page.tsx` URL-parsing fallbacks, used only when `window` is undefined, plus diagnostics labels;
- staging-notice copy.

None route API, auth, or storage traffic to Production. The Production Supabase ref appears only in the resolver constants and in verifier or guard scripts that **block** it.

### 4.1 Cross-environment finding (native secure storage)

- WebView storage (cookies, localStorage, IndexedDB, service worker) is **per origin**. Native `SecureStorage` (`mdb.biometric.enrollment.v1`, `mdb.biometric.session.v1`) is **per app install**.
- Enrollment stores the project ref at enroll time (`biometric-session-settings-panel.tsx:52`).
- `unlockBiometricSession()` (`lib/biometric-session/service.ts:266–310`) checks only that the payload matches the enrollment. It does **not** compare it with the currently selected project before calling `supabase.auth.setSession(...)`.
- Effect: if one install enrolls against Production and is later pointed at staging, unlock sends the **Production refresh token to the staging auth endpoint**, which rejects it, and enrollment is then wiped. The reverse sends staging tokens to Production.
- **Mitigation for testing:** a fresh install, or *Clear storage*, whenever the environment changes; uninstall after staging tests.
- **Code fix:** add a current-project check before `setSession`. This is a production-behavior change and belongs in a separately reviewed phase; it was **not** changed here.

## 5. Options assessed

### 5.1 Option A — Local staging server over a USB tunnel (**recommended**)

| Step | Command / action | Effect |
|------|------------------|--------|
| 1 | `PORT=3010 node scripts/run-staging-dev.mjs` | Next dev with staging env; resolver → `jzlegcbotqfzevtczwhx` (verified offline) |
| 2 | `npx cap run android --live-reload --host localhost --port 3010 --forwardPorts 3010:3010 --target <device-id>` | See below |
| 3 | Host Chrome → `chrome://inspect` → app WebView → Network | **Gate:** only `localhost:3010` and `jzlegcbotqfzevtczwhx.supabase.co` / `.storage.supabase.co`. **Any** `aehuszoadgqtbkxsliyy` or `www.digitalmusicdatabase.com` request → stop. |
| 4 | Sign in with a **staging test account** only | Staging login hint confirms isolation if credentials are wrong |
| 5 | Ctrl+C the `cap run` process when done, then `adb uninstall com.digitalmusicdatabase.app` | Reverts generated config; removes staging install and its secure storage |

What step 2 does (Capacitor CLI 8.5.2 source, `dist/tasks/run.js` and `dist/util/livereload.js`):
1. Runs `cap sync`.
2. Rewrites **only** the generated, gitignored `android/app/src/main/assets/capacitor.config.json` (`server.url = http://localhost:3010`).
3. Writes `android:usesCleartextTraffic="true"` only into the generated plugin manifest.
4. Builds and installs **debug** through native-run/adb, then runs `adb reverse tcp:3010 tcp:3010`.
5. **Reverts** both generated files on Ctrl+C or error.

`capacitor.config.ts` and every tracked file stay untouched, so the release guard stays green.

Why it's safe:
- No credentials are embedded in the APK. The service-role key stays in the host's Node process.
- The staging server binds to the host, and the phone reaches it only through the USB tunnel.
- If the staging server is down, the app shows a load error. It **does not** fall back to Production.
- Staging has no Stripe keys, and beta payment locks default to locked.
- Release and validation builds always re-sync from the committed Production config (10S.47), so a leftover localhost config can't reach a release AAB.

Limitations:
- **`cap run` executes `./gradlew` directly** (`dist/android/run.js`). `android/gradlew` is committed as mode **`100644`** (not executable; `core.fileMode=true`), so step 2 fails with *permission denied* until the wrapper is executable (§7, §8 #8). The repo's own scripts avoid this by calling `bash ./gradlew`.
- `next dev` is not a production build (dev overlay, HMR, slower).
- The staging catalog differs from Production by design.
- Staging Supabase Auth redirect URLs need `http://localhost:3010` only if recovery flows are tested.
- If `cap run` is killed without Ctrl+C, the generated config keeps `localhost` until the next sync. That is harmless but should be checked (§7).

### 5.2 Option B — Vercel Preview with staging env (**not recommended now**)

- **Deployment Protection:** Vercel login redirects to `vercel.com`, which Capacitor opens in the system browser, so the WebView never gets the cookie. Workarounds (protection-bypass secret or share-link token in `server.url`) would **embed an access secret in the APK**, violating this phase's requirements. Disabling protection exposes every staging Preview publicly (owner decision).
- **Fail-toward-Production:** a Preview built without the staging flags uses Production (§3.1). Each Preview URL's identity can't be confirmed without live requests, which this phase prohibited.
- **Alias confusion:** `music-data-base.vercel.app` is Production.

### 5.3 Option C — LAN IP (`http://192.168.x.x:3010`)

Technically allowed (`allowedDevOrigins` lists LAN IPs), but it sends cleartext over Wi-Fi and exposes the staging dev server, which holds the service-role key server-side, to the LAN. Use Option A instead.

## 6. Hardcoded Production URLs in the Android build path

| Location | Tracked | Purpose | Action |
|----------|---------|---------|--------|
| `capacitor.config.ts` `server.url` | yes | Production WebView target | **Keep** (release guard) |
| `android/app/src/main/assets/capacitor.config.json` | no (generated) | Copy of the above | Temporarily overridden by `cap run --live-reload` |
| `lib/android-release-pipeline.mjs` `PRODUCTION_CAPACITOR_HOST` | untracked WIP | Release guard constant | Keep |
| `scripts/verify-capacitor-android-foundation.mjs` (and iOS) | yes | Verifier | Keep |
| `android/` native sources, Gradle, manifest, `strings.xml` | yes | — | **No** URLs |

## 7. Files that would need modification

**Required for Option A: one tracked-file *mode* change, no content changes.**

| File | Change | Why |
|------|--------|-----|
| `android/gradlew` | Mode `100644` → `100755` (`git update-index --chmod=+x android/gradlew`, or a local `chmod +x`, which shows as a tracked mode change) | `npx cap run android` invokes `./gradlew` directly; content unchanged |

Everything else uses existing tracked files and CLI features.

**Recommended hardening** (future phase, owner approval; not done here):

| File | Change | Why |
|------|--------|-----|
| `scripts/run-staging-dev.mjs` | Pass `-H 127.0.0.1` (opt-in flag or default) | Loopback-only bind; `adb reverse` still works; no LAN exposure |
| `scripts/verify-android-staging-runtime.mjs` (new) + `package.json` script `verify:android-staging-runtime` | Offline preflight: staging env resolves to `jzlegcbotqfzevtczwhx`; refuses the Production ref; reports the generated asset `server.url` | Turns §3.1 evidence into a repeatable gate |
| `package.json` | `android:run:staging` → `npx cap run android --live-reload --host localhost --port 3010 --forwardPorts 3010:3010` | One documented command; avoids typos that could target other hosts |
| `lib/android-release-pipeline.mjs` (`runAndroidBundleBuild`) | After sync, assert the generated `assets/capacitor.config.json` `server.url` is Production and cleartext is off | Defense in depth against a stale live-reload config reaching a release AAB |
| `lib/biometric-session/service.ts` (or `components/biometric/biometric-unlock-gate.tsx`) | Compare enrollment `projectRef` with `resolveBrowserSupabaseProjectSelection().projectRef` before `setSession` | §4.1. **Production behavior change**; needs separate review. |

**Must not be modified for staging:**
- `capacitor.config.ts` (a `localhost` literal fails release verification, and it would be a silent substitution);
- `lib/supabase-config*.ts`;
- Vercel Production env;
- `.env.staging.local` contents.

Not recommended: a debug `applicationIdSuffix` in `android/app/build.gradle`. `cap run` launches by `appId`, and per-environment installs are handled by uninstalling.

## 8. Remaining blockers before a staging device run

| # | Blocker | Owner |
|---|---------|-------|
| 1 | **Debug keystore approval.** `cap run` builds debug, and AGP creates `~/.android/debug.keystore`. | Owner |
| 2 | Samsung adb udev rule (`android-sdk-platform-tools-common`) | Owner (10S.50 §7) |
| 3 | A32 USB debugging + RSA authorization; Android version recorded | Owner |
| 4 | **Staging test accounts** exist in `jzlegcbotqfzevtczwhx` (listener, creator; no Production credentials) | Owner to confirm |
| 5 | Approval to run the local staging server (service-role key in the host process; prior precedent in phase 8M) | Owner |
| 6 | Optional: staging Supabase Auth redirect URL `http://localhost:3010` (only for recovery/signup tests) | Owner, staging project only |
| 7 | Android Studio (optional; `chrome://inspect` works without it) | Owner |
| 8 | **`android/gradlew` not executable** (committed `100644`); `cap run` calls `./gradlew` | Owner approval of the mode change (§7) |

## 9. Safety statement

- No live Production, Preview, Supabase, Vercel, or Stripe requests were made. The only executed code was the local resolver under a `fetch`/socket block.
- No secret values were displayed or written.
- No configuration, Production setting, or tracked file was changed.
- No build, install, sync, or keystore.

## 10. Git impact

| Category | Before | After |
|----------|--------|-------|
| HEAD | `0f788aa…` | `0f788aa…` |
| Modified tracked | 29 (+584/−254) | 29, unchanged |
| Untracked | 223 | 224 (+ this document) |
| Staged | 0 | 0 |

**Files changed:** `docs/audits/phase-10s51-android-staging-runtime-safety.md` (new).

The temporary resolver script `<scratch>` was removed after use.

**Android public release remains ON HOLD.**
