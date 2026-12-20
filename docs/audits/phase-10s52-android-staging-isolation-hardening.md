# Phase 10S.52 — Android Staging Isolation Hardening

| Field | Value |
|---|---|
| Branch | `fix/phase-10r-private-media-delivery` |
| HEAD | `0f788aaa0a3b175d6ce53926ef55d3a1082f0769` (unchanged) |
| Android public release | **ON HOLD** |
| Production requests | **None** (all tests ran under the offline network guard) |
| Staging server launched | **No** (nothing listening on 3010 before or after) |
| Device build / install / signing / keystore | **None** |
| Supabase writes / migrations / Storage | **None** |
| Git staging / commit / push | **None** — all changes unstaged |

## Outcome

The local Android staging workflow now **fails closed**. The staging dev server starts only after an offline preflight proves:

- both the server-side and browser-side Supabase resolvers select the staging project;
- no Production ref, Production site URL, live provider credential, or unlocked payment flag is present;
- the server binds to `127.0.0.1` only.

The release bundle build refuses to start Gradle unless the generated Capacitor config is the committed Production URL with cleartext off.

Biometric unlock now refuses to replay a stored session against a different Supabase project than the one it was enrolled for. On Production builds the refs always match, so Production behavior is unchanged.

## 1. Launcher review (`scripts/run-staging-dev.mjs`)

Before this phase:

| Issue | Risk |
|---|---|
| `npm run dev -- -p PORT` with no `-H` | `next dev` binds `0.0.0.0` by default, so the staging server (holding a staging service-role key) was reachable from the LAN |
| `spawn(..., { shell: true })` with `PORT` interpolated | Shell metacharacters in `PORT` would be interpreted |
| File values overrode `process.env`, including `VERCEL_ENV` | A staging file containing `VERCEL_ENV=production` would flip the resolver tier |
| No validation | Missing flags silently fell back to **Production** Supabase (by resolver design) |

After this phase, the launcher is a thin wrapper:

1. It runs `runStagingPreflight()` from `lib/android-staging-isolation.mjs`.
2. It prints PASS/FAIL lines. Names and refs are printed, **values never are**.
3. It exits 1 without spawning anything on failure.
4. Otherwise it spawns `npm run dev -- -p <port> -H 127.0.0.1`:
   - with no shell on Linux or macOS;
   - with `VERCEL_ENV=preview` and `VERCEL=1` forced **after** the file env, so the file cannot override them.

## 2. Offline preflight (`lib/android-staging-isolation.mjs`)

| Section | Check | Failure condition |
|---|---|---|
| file | `.env.staging.local` exists and is readable (app root, then parent) | Missing, or unreadable (e.g. a directory) |
| env | `MDB_LOCAL_SUPABASE_STAGING`, `MDB_PREVIEW_SUPABASE_ENABLED`, `NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED` all enabled | Any missing or not enabled (partial flags are contradictory) |
| env | `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY=preview-staging` | Missing or `production` |
| env | `NEXT_PUBLIC_SUPABASE_URL` is exactly `https://jzlegcbotqfzevtczwhx.supabase.co` | Missing, a different project, or a path suffix |
| env | Anon key is a JWT with `ref=jzlegcbotqfzevtczwhx` and `role=anon` (decoded without verification; never printed) | Production ref, `service_role` in the anon slot, or not verifiable |
| env | Service-role key is a JWT with the staging ref and `role=service_role` | Production ref or missing |
| env | No `*_PWA_USE_PRODUCTION_SUPABASE` override is enabled | Override enabled |
| env | No value contains `aehuszoadgqtbkxsliyy`, `digitalmusicdatabase.com`, or `music-data-base.vercel.app` | Any match. Only key names are reported |
| env | No non-empty payment or messaging provider key (Stripe, PayPal, Resend, SendGrid, SMTP, Twilio, FCM, APNS, webhooks, …) | Any present |
| env | No `NEXT_PUBLIC_PUBLIC_BETA_*_LOCKED` set to `0/false/no/off` | Any lock disabled |
| env | File does not set `VERCEL_ENV`, `VERCEL`, `PORT`, `HOSTNAME`, or `NODE_ENV` | Any present (the launcher owns them) |
| target | Bind host is `127.0.0.1` | Any other value |
| target | Port is a plain integer from 1024 to 65535 | Injection strings, privileged ports, non-digits |
| target | Capacitor target is `http://localhost:<same port>` with no path | Production, Preview, LAN, `10.0.2.2`, https, a port mismatch, or a path |
| resolver | **Real** `resolveServerSupabaseProjectSelection` and `resolveBrowserSupabaseProjectSelection` both return `preview-staging` / `jzlegcbotqfzevtczwhx` | Production selected, or the resolver throws |

How the resolver check runs:

- It runs in a child `node` process. The child env contains only `PATH`, `HOME`, the file env, and `VERCEL_ENV=preview` / `VERCEL=1`.
- `fetch` and `net.Socket.connect` are disabled inside the child.
- The child outputs only the mode and ref.
- It is skipped (and fails) when the env section has already failed.

Run on this host against the real `.env.staging.local`: **18/18 PASS**, `ANDROID_STAGING_PREFLIGHT=PASS`, `STAGING_SERVER=http://127.0.0.1:3010`. No values were printed.

## 3. Release-build guard

`assessGeneratedCapacitorReleaseConfig(repoRoot)` in `lib/android-release-pipeline.mjs` requires all of the following:

- The committed `capacitor.config.ts` `server.url` equals `https://www.digitalmusicdatabase.com`, which catches drift.
- The generated `android/app/src/main/assets/capacitor.config.json` exists, parses, and has `server.url` equal to that URL, with `cleartext` not `true`.
  - Mismatches are classified as local/dev server, staging/preview host, or unexpected host.
- The generated plugin manifest does not contain `android:usesCleartextTraffic="true"`.

`runAndroidBundleBuild` runs this guard after `cap sync` and plugin registration, **before Gradle**. On failure it prints `RELEASE_CAPACITOR_CONFIG=FAIL — Gradle not started.` and the build exits with **code 7**. The sync-failure test fixture moved from status 7 to 9 so the two exit codes stay distinct.

`scripts/verify-android-release-pipeline.mjs` adds the record "generated Capacitor config is the Production release config". On this host it passes: `https://www.digitalmusicdatabase.com`, cleartext false, manifest clean.

This guard specifically protects against a live-reload session (`npx cap run android --live-reload`) that leaves a localhost or cleartext config behind if it is killed before reverting.

## 4. Biometric session restoration across Supabase projects

**Finding.** Native SecureStorage is scoped per app install, not per Supabase project. The enrollment record stores `projectRef`, but unlock compared the stored payload only with the enrollment, never with the project the running build resolves. On one install that alternates between a Production build and a staging live-reload build, unlock would call `supabase.auth.setSession` with the other project's refresh token:

- Production tokens would be sent to staging Auth, or the reverse.
- A password login on staging could overwrite the stored Production session payload.

**Implemented** in `lib/biometric-session/service.ts`, with no change to auth strength:

- `enrollmentMatchesActiveProject(enrollment)` compares `enrollment.projectRef` with `resolveBrowserSupabaseProjectSelection().projectRef`.
- `unlockBiometricSession` returns `{ ok: false, code: "project_mismatch" }` on a mismatch, **before** the biometric prompt and before any token is read from secure storage.
  - It does not call `setSession`.
  - It does not wipe the other environment's enrollment.
  - The message contains no token material.
- `persistProtectedSessionFromMemory` does nothing on a mismatch, so a staging login never overwrites a Production enrollment's stored session.
- If the active project cannot be resolved (the resolver throws), the check falls through and prior behavior is unchanged. No new lockout path is added.
- On Production builds the active ref is always `aehuszoadgqtbkxsliyy`, which equals Production enrollments, so Production behavior is unchanged. All existing `lib/biometric-session.test.mjs` cases pass unmodified.

`components/biometric/biometric-unlock-gate.tsx` (which already has WIP changes) was **not** modified. It already shows a failure message, and **Use password instead** then disables that enrollment.

**Deferred follow-up (UX only, not security):** On cold start a mismatched enrollment still shows the lock gate. The user must pick **Use password instead**, which disables the foreign enrollment. A gate-level auto-skip would require editing the WIP gate component and is left for an explicit UI task.

## 5. Automated tests

| Test | Covers |
|---|---|
| `lib/android-staging-isolation.test.mjs` (new) | Constants match `supabase-config*.ts`; env parsing; valid fixture passes; **29 failure fixtures**, each asserting the specific failing check; empty provider keys and `LOCKED=true` allowed; reports never contain key material; 12 bad app targets; port injection strings; launch plan forces `-H 127.0.0.1` and `VERCEL_ENV=preview` even when the file sets `VERCEL_ENV=production`; missing or unreadable file fails without running the resolver; resolver disagreement fails; **real resolvers (offline child)**: fake staging env → staging, missing flags → Production → FAIL, Production URL with staging flags → FAIL; launcher source runs the preflight before `spawn` and never uses `0.0.0.0` |
| `lib/biometric-session-project-isolation.test.mjs` (new) | Production↔Production unlock unchanged; Production enrollment on a staging build → `project_mismatch` with no prompt, no `setSession`, enrollment and payload preserved, no token in the result; staging enrollment on a Production build → mismatch; staging↔staging unlock works; a staging password login does not overwrite the Production payload; a matching login still refreshes the payload; an unresolvable project falls through to the existing path |
| `lib/android-bundle-build-runner.test.mjs` (updated WIP) | 10 bad generated configs (localhost, `127.0.0.1`, `10.0.2.2`, LAN, Vercel Preview, Production alias, staging Supabase, http Production, missing url, cleartext) → exit 7 with **zero** Gradle spawns; a sync that writes a localhost config → exit 7 after `cap-sync` only; cleartext manifest fails; committed config drift fails; correct config → Gradle runs; the real repo config passes |

All fixtures use fake, unsigned JWT-shaped strings. No real keys appear in tests.

## 6. Safe staging-test sequence (owner-run; not executed in this phase)

Prerequisites (deferred, see §8): `android/gradlew` executable, a debug keystore, adb udev access, staging-only test accounts, and the staging Supabase Auth redirect URL allowing `http://localhost:3010`.

```bash
cd <repo>
source "$HOME/.config/mdb-android/build-env.sh"

# 1. Offline preflight — must print ANDROID_STAGING_PREFLIGHT=PASS
npm run verify:android-staging-preflight

# 2. Terminal A — staging server on 127.0.0.1:3010 (re-runs the preflight; refuses on FAIL)
node scripts/run-staging-dev.mjs

# 3. Terminal B — device over USB; adb reverse forwards phone:3010 -> host 127.0.0.1:3010
adb devices
npx cap run android --live-reload --host localhost --port 3010 --forwardPorts 3010:3010 --target <device-id>
```

4. **Chrome WebView network inspection (mandatory, before signing in).** Open `chrome://inspect/#devices` on the host, inspect the `com.digitalmusicdatabase.app` WebView, open the **Network** tab with "Preserve log" on, and reload.
   - **Allowed hosts only:** `localhost:3010`, `jzlegcbotqfzevtczwhx.supabase.co`, `jzlegcbotqfzevtczwhx.storage.supabase.co`.
   - **STOP immediately** (Ctrl+C in both terminals, then uninstall per step 6) if **any** request goes to:
     - `aehuszoadgqtbkxsliyy` (any Supabase subdomain);
     - `www.digitalmusicdatabase.com` or `digitalmusicdatabase.com`;
     - `music-data-base.vercel.app`;
     - any `*.vercel.app`;
     - `stripe.com` or `js.stripe.com`;
     - any email or push provider.

     Record the request URL path (no headers or tokens) and do not continue testing.
5. Sign in only with **staging test accounts**. Never use Production credentials on a staging build. Do not enroll biometrics with a Production account on this install.
6. Teardown:
   - Press Ctrl+C in Terminal B; the Capacitor CLI reverts the generated config and manifest.
   - Press Ctrl+C in Terminal A.
   - Run `adb uninstall com.digitalmusicdatabase.app` to remove the WebView storage and SecureStorage of the staging install.
   - Run `adb reverse --remove tcp:3010`.
7. Before any release build, `npm run build:android:bundle` re-syncs and the §3 guard enforces the Production URL with cleartext off (exit 7 otherwise). `npm run verify:android-release-pipeline` reports the generated config state.

## 7. Commands and results (all offline, `NODE_OPTIONS=--import <scratch>`)

| Command | Result |
|---|---|
| `npm run verify:android-staging-isolation` | exit 0 — both new tests PASS |
| `npm run verify:biometric-session` | exit 0 — existing test PASS unmodified, plus project isolation PASS |
| `npm run verify:android-staging-preflight` | exit 0 — 18/18 PASS against the real staging file; no values printed |
| `npm run verify:android-release-pipeline` | exit 0 — `ANDROID_RELEASE_PIPELINE_VERIFY_FAILS=0`; generated-config record PASS |
| `node lib/android-bundle-build-runner.test.mjs` | exit 0 — PASS (included above) |
| `npm run verify:capacitor-android` | exit 0 — 28/28 |
| `npm run verify:public-beta-locks` | exit 0 — all four lock suites pass |
| `npm run verify:android-build-host` | exit 0 — `ANDROID_BUILD_HOST_QUALIFICATION_FAILS=0` |
| `npx tsc --noEmit -p .` | exit 0 — no errors |
| `npx eslint` on all 10S.52 files | exit 0 — 0 errors. One warning (`payloadToSupabaseSession` unused in `service.ts`) is **pre-existing at HEAD** |
| `npm run verify:layout` | exit 1 — 24/28. **Pre-existing**: none of its inputs (`app/globals.css`, `app/page.tsx`, `components/language-selector.tsx`, `components/user-profile-dashboard.tsx`, `lib/desktop-*.ts`, `lib/i18n/i18n-styles.ts`, `lib/ui/responsive-stability-lock.ts`) differ from HEAD. The failures are sidebar 64px token, Home grid/list card geometry, and Home discovery scope. Not touched (layout lock requires an explicit layout task) |

Post-run state:

- `ss -ltn` shows nothing on 3010.
- `android/gradlew` is still index mode `100644`.
- No `~/.android/debug.keystore` and no `android/app/debug.keystore`.
- `capacitor.config.ts` has no diff.
- The generated config is `https://www.digitalmusicdatabase.com` with cleartext false.
- The plugin manifest has no cleartext attribute.

## 8. Deferred: authorization boundaries

| Item | Why deferred |
|---|---|
| `android/gradlew` executable bit | Explicitly out of scope for 10S.52. `npx cap run android` calls `./gradlew` directly and will fail until it is fixed in an authorized phase |
| Debug keystore creation | Prohibited this phase |
| Staging server launch and device live-reload run | Prohibited this phase. Sequence in §6 |
| adb udev rules / `android-sdk-platform-tools-common` package | Requires a system package install (sudo) |
| Staging-only test accounts | Requires Supabase staging writes |
| Staging Supabase Auth redirect URL for `http://localhost:3010` | Supabase dashboard config change |
| Cold-start auto-skip for a `project_mismatch` enrollment | Requires editing the WIP `biometric-unlock-gate.tsx` (UX only; security is enforced in the service) |
| `android:allowBackup` review | Release-manifest policy decision for the owner |
| `verify:layout` 4 failures | Pre-existing at HEAD; layout lock requires an explicit layout task |

## 9. Files

| File | State | Change |
|---|---|---|
| `lib/android-staging-isolation.mjs` | new, untracked | Preflight and isolation checks |
| `lib/android-staging-isolation.test.mjs` | new, untracked | Isolation and failure tests |
| `lib/biometric-session-project-isolation.test.mjs` | new, untracked | Biometric project isolation tests |
| `scripts/verify-android-staging-preflight.mjs` | new, untracked | Offline preflight CLI |
| `scripts/run-staging-dev.mjs` | tracked, modified | Preflight gate, `-H 127.0.0.1`, no shell, launcher-owned tier |
| `lib/biometric-session/service.ts` | tracked, modified | Project identity check (+25/−1) |
| `package.json` | tracked, modified (prior WIP + this phase) | `verify:android-staging-isolation`, `verify:android-staging-preflight`; `verify:biometric-session` chains the new test |
| `lib/android-release-pipeline.mjs` | untracked WIP | `assessGeneratedCapacitorReleaseConfig`; guard before Gradle (exit 7) |
| `lib/android-bundle-build-runner.test.mjs` | untracked WIP | Guard tests; sync-failure fixture 7→9 |
| `scripts/verify-android-release-pipeline.mjs` | untracked WIP | Generated-config record |
| `scripts/build-android-release-bundle.mjs` | untracked WIP | Exit-code header documents 7 |
| `docs/audits/phase-10s52-android-staging-isolation-hardening.md` | new, untracked | This document |

Not changed: `capacitor.config.ts`, `android/gradlew` mode, `components/biometric/*`, `lib/supabase-config*.ts`, all payment and lock code.

## 10. Git impact

| Metric | Before 10S.52 | After 10S.52 |
|---|---|---|
| HEAD | `0f788aa` | `0f788aa` |
| Modified (tracked) | 29 | 31 (`scripts/run-staging-dev.mjs`, `lib/biometric-session/service.ts`) |
| Untracked | 224 | 229 (4 code/test files + this doc) |
| Staged | 0 | 0 |

No staging, commit, push, merge, or deployment.
