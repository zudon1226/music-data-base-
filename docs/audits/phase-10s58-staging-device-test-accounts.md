# Phase 10S.58 — Staging Device-Test Accounts and Beta-Access Verification

**Date:** 2026-12-18 (local, -0500)
**Branch / HEAD:** `fix/phase-10r-private-media-delivery` @ `0f788aaa0a3b175d6ce53926ef55d3a1082f0769`
**Scope:** staging Supabase project `jzlegcbotqfzevtczwhx` only. Owner-authorized: "A separate staging-only phase to create dedicated test accounts and their required profiles, and verify beta access."
**Android public release:** remains **ON HOLD**.

## 0. Outcome

**`STAGING_DEVICE_TEST_ACCOUNTS=PASS`.** Two dedicated staging accounts exist and are activated through the app's own signup activation APIs. The real founding-access gate returned **403 before activation and 200 after** for both.

| Account | Email | Type | Auth user | Result |
|---|---|---|---|---|
| Listener | `mdb-device-listener@test.local` | `listener` | `5476a67e…` | PASS |
| Creator | `mdb-device-creator@test.local` | `artist` | `548e6837…` | PASS |

- **Credentials:** `~/.config/mdb-android/staging-device-test-accounts.env`, outside the repo, mode **600**.
  - Keys: `MDB_STAGING_DEVICE_{LISTENER,CREATOR}_{EMAIL,PASSWORD}`.
  - Passwords are phone-typeable (`Mdb-xxxx-xxxx-xxxx-xxxx-N`, 80 random bits) and were **never printed**, logged, or committed.
- **Production:** no request was made to Production, Vercel, Stripe, email, or push providers.

## 1. Boundaries

| Restriction | How it was honored |
|---|---|
| Staging only | The provisioning process wraps `fetch` so only `https://jzlegcbotqfzevtczwhx.supabase.co` and `http://127.0.0.1:3010` are reachable. Anything else throws `NETWORK_BLOCKED` (unit-tested). The target must pass the 10S.52 staging env rules and the local server must report `serverProjectRef=jzlegcbotqfzevtczwhx`, `mode=preview-staging`. |
| No Production credentials | Not read or used. The biometric cross-environment mismatch stays automated-only (`verify:biometric-session`), per owner decision. |
| Payment locks | Untouched. No checkout, purchase, sponsor, or payout calls. `verify:public-beta-locks` passes. |
| No signing, deployment, Play Store | None. AAB untouched. |
| No emails | Users created with `email_confirm: true`, which sends no confirmation email. No sign-up, recovery, or magic-link flows were used. |
| No stage or commit | Staged 0 |
| No secret output | Logs scanned: 0 JWT or password-pattern hits across provisioning, check-only, and server logs |

**Server launch:**

- The staging launcher (`node scripts/run-staging-dev.mjs`) was started with owner approval through the approval prompt.
  - The first approval request reported "Aborted", but the command had in fact run (process start 08:23:34).
  - A relaunch was approved separately.
- Both runs: preflight PASS, bound to `127.0.0.1:3010`, `NEXT_TELEMETRY_DISABLED=1`.
- The server was stopped afterwards: 0 processes, port 3010 free.

## 2. Design: the app's own activation path

The accounts were not hand-written rows. Provisioning reproduces the real signup sequence from `app/page.tsx` and `lib/signup-account-activation.ts`.

| Step | Call | Purpose |
|---|---|---|
| 1 | Admin `POST /auth/v1/admin/users` | Confirmed user with the signup metadata shape from `buildSignupUserMetadata` (`displayName`, `role: "listener"`, `requestedAccountType`, `pendingInviteCode: ""`), plus inert `app_metadata.mdb_device_test = "phase-10s58"` (no app code reads `app_metadata`) |
| 2 | `POST /auth/v1/token?grant_type=password` | Real password sign-in; token kept in memory only |
| 3 | `GET /api/notifications?userId=…` | **Gate check before activation:** expect 403 with `foundingAccessDenied: true` (`proxy.ts` → `evaluateFoundingApiAccess`) |
| 4 | `POST /api/user-profile` (`action: "ensure"`) | Same as the client's `syncUserAuthProfile` |
| 5 | `POST /api/legal/acceptances` (`context: "signup"`) | Records `terms` and `privacy` (plus `creator_upload` for creators) at `LEGAL_POLICY_VERSION` `2026-09-10`, then runs `resumeSignupAccountActivation` server-side |
| 6 | `POST /api/signup/resume-activation` | Only if step 5 didn't report `activated` (not needed in the final run) |
| 7 | `GET /api/notifications?userId=…` | **Gate check after activation:** expect 200 |
| 8 | Service-role REST reads | `profiles`, `founding_members`, `user_roles`, `legal_acceptances` |
| 9 | `POST /auth/v1/logout?scope=global` | Revokes the session |

Beta access is defined by `lib/founding-access.ts` `resolveOrdinaryAppAccess`:
- a `profiles` row exists;
- the email is confirmed;
- there is no `rejected` or invite-`pending` `founding_members` row.

**Safety rules in the tool:**
- A pre-existing account with one of these emails but **without** the marker is refused and left untouched.
- Reruns reuse stored credentials. Only a marked account with stale or missing stored credentials gets its password rotated.
- `--check-only` never creates, rotates, or activates.

## 3. Results

### 3.1 Final provisioning run

| Check | Listener | Creator |
|---|---|---|
| Password sign-in (staging Auth) | ok | ok |
| Gate denies before activation | **HTTP 403** | **HTTP 403** |
| `/api/user-profile` ensure | HTTP 200 | HTTP 200 |
| `/api/legal/acceptances` (signup) | HTTP 200 | HTTP 200 |
| Signup activation | `activated` | `activated` |
| Gate allows after activation | **HTTP 200** | **HTTP 200** |
| Sign out (global) | HTTP 204 | HTTP 204 |
| `profiles.account_type` | `listener` | `artist` |
| `profiles.is_admin` | `false` | `false` |
| `founding_members.approval_status` | `approved` | `approved` |
| `founding_members.invite_id` | null | null |
| Signup marker (`social_link`) | `mdb_signup_account_type=listener` | `mdb_signup_account_type=artist` |
| Active `user_roles` | none | `artist` |
| Legal acceptances `2026-09-10` | terms, privacy | terms, privacy, creator_upload |

These rows are exactly what the app writes for a real self-serve signup:
- listener access via `ensureListenerOrdinaryAppAccess`;
- artist beta access via `ensureOrdinaryCreatorAppAccess` plus `applySignupAccountTypeGrants` (non-founding `artist` role).

Neither account is a founding-cohort member, an admin, or upload-privileged beyond what a real self-serve artist receives.

### 3.2 Read-only re-verification

`--check-only` returned PASS for both (`action=reused`). The credentials file was unchanged.

### 3.3 Server-side evidence (local dev log, user IDs redacted)

- `GET /api/launch/supabase-server-identity` 200 ×2
- `POST /api/user-profile` 200 ×2
- `POST /api/legal/acceptances` 200 ×2
- `GET /api/notifications` 200 ×4 (after activation, plus check-only)
- The 8 `error: ''` lines are the routes' successful `AUTH VALIDATION` log entries.
- The only external URL in the log is the `nextjs.org` documentation link in Next's workspace-root warning.

## 4. Issues found and fixed along the way

| # | Finding | Impact | Resolution |
|---|---|---|---|
| 1 | The first provisioning attempt failed closed because the shell still exported the offline `/tmp` network guard in `NODE_OPTIONS` | No network contact | Reran with `env -u NODE_OPTIONS`; the script's own staging-only guard still applies |
| 2 | The **first staging server** inherited the same guard, so its server-side token check to staging Auth was blocked (`NETWORK_BLOCKED …/auth/v1/user`), returning 401s | Two confirmed auth users were created, then activation failed. No other writes. The server could not contact anything external. | Stopped the server; relaunched with `env -u NODE_OPTIONS` (approved). The rerun reused both marked accounts and completed activation. |
| 3 | Next.js loads the repo's `.env.local` alongside the launcher's environment | `.env.local` has exactly **one** key, `VERCEL_OIDC_TOKEN`, which is inherited into the staging server. No Production marker, not a provider key, not referenced by app code. | Recorded as a preflight gap. Recommended hardening (separate phase): have the preflight report keys inherited from `.env.local`, or run the staging launcher with an isolated env directory. |
| 4 | Two `.env.staging.local` files exist (app root and parent); 10S.56 named the wrong one | Documentation only. The launcher uses the app-root file (passes all rules); the parent copy has a stale `/rest/v1/` URL path. | 10S.56 §3.1 corrected in place |
| 5 | The Next 16 dev server checks `registry.npmjs.org` for version information when an HMR client connects (`hot-reloader-turbopack.js:1051`). Not covered by `NEXT_TELEMETRY_DISABLED`. | Not triggered here (API-only calls). It **will** fire once when the device WebView connects during the 10S.56 test. Host-side, not a stop-list host, and not visible to the WebView watch. | Documented for the device test |

## 5. Files

| File | Status | Purpose |
|---|---|---|
| `lib/staging-device-test-accounts.mjs` | New (untracked) | Guarded fetch, staging target validation, password generator, credential file format, expected-state evaluation, provisioning flow |
| `lib/staging-device-test-accounts.test.mjs` | New (untracked) | 12 offline tests against a fake staging backend modelled on the app's activation and gate rules |
| `scripts/provision-staging-device-test-accounts.mjs` | New (untracked) | CLI (`--check-only` for read-only verification) |
| `package.json` | Modified (prior WIP preserved) | `verify:staging-device-test-accounts`, `provision:staging-device-test-accounts` |
| `docs/audits/phase-10s56-android-staging-device-test-readiness.md` | Untracked (10S.56) | §3.1 correction |

**Tests:** 12/12 PASS.

**Mutation checks** (each restored byte-identical):

| Mutation | Failing tests |
|---|---|
| Disable marker refusal | 1 |
| `email_confirm: false` | 2 |
| Open the network guard | 1 |

ESLint: 0 problems.

## 6. Regression (offline, network guard on)

| Command | Exit |
|---|---|
| `verify:staging-device-test-accounts` | 0 |
| `verify:android-webview-network-watch` | 0 |
| `verify:android-staging-preflight` | 0 |
| `verify:android-staging-isolation` | 0 |
| `verify:android-release-pipeline` | 0 |
| `verify:capacitor-android` | 0 |
| `verify:public-beta-locks` | 0 |
| `verify:biometric-session` | 0 |
| `verify:android-backup-policy` | 0 |
| `npx tsc --noEmit -p .` | 0 |

## 7. Using the accounts in the device test

- Read the credentials **locally** from `~/.config/mdb-android/staging-device-test-accounts.env`. Never paste them into chat, docs, or commits.
- Use them only on the staging build (live-reload to `localhost:3010`), and only in 10S.56 §8 step A1 and later.
- Re-verify before the test, with the staging launcher running:

  ```bash
  env -u NODE_OPTIONS node scripts/provision-staging-device-test-accounts.mjs --check-only
  ```

- If anything other than the expected rows changes during device testing (for example a creator upload), rerun `--check-only`. Report the drift rather than "fixing" it silently.
- **Removal (owner decision, later):** both accounts use the `test.local` temporary-test domain, so the Platform Control Center test-account cleanup recognizes them. Alternatively, delete them via the staging Admin API in a separately authorized cleanup.

**Launch notes for the device test:**

- Start the staging launcher with `env -u NODE_OPTIONS NEXT_TELEMETRY_DISABLED=1 node scripts/run-staging-dev.mjs`.
- When stopping it, signal the **process group** reported by `ps -o pgid`. The `setsid` wrapper's own PID is not the group leader.

## 8. Git impact

| | Before 10S.58 | After 10S.58 |
|---|---|---|
| HEAD | `0f788aa` | `0f788aa` |
| Modified (tracked) | 36 | 36 (`package.json` already modified) |
| Staged | 0 | 0 |
| Untracked | 244 | **248** (lib, test, CLI, this document) |

- Generated Capacitor config untouched.
- Outside the repo:
  - staging Auth users ×2 and their activation rows (staging only);
  - `~/.config/mdb-android/staging-device-test-accounts.env` (mode 600);
  - logs in `<scratch>`, with no secrets.
- Nothing staged or committed.
