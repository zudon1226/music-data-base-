# Phase 9H — Password reset and account activation readiness

**Audited (UTC):** 2026-12-16T08:00:00Z  
**Production:** https://www.digitalmusicdatabase.com  
**Code reference:** `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c` (isolated worktree)  
**Prior:** [phase-9g-production-connect-status-read-only.md](./phase-9g-production-connect-status-read-only.md)

**Legend:** **PASS** | **FAIL** | **NOT_VERIFIED**

**Boundaries:** No Production password reset, no recovery-token use, no new Production users, no Auth dashboard changes, no DB writes. No tokens, emails, or secrets in this report.

---

## Executive summary

| Area | Verdict |
|------|---------|
| Password reset **client flow** (static) | **PASS** — Supabase `resetPasswordForEmail` + hash recovery + `updateUser`; generic success copy |
| Email signup + **activation pipeline** (static + local tests) | **PASS** — `resumeSignupAccountActivation` gates; verifiers pass |
| Dedicated **password-reset automated tests** | **NOT_VERIFIED** — no route/unit test for recovery helpers |
| Supabase Auth **dashboard** (redirect allowlist, templates, SMTP) | **NOT_VERIFIED** — not read in this phase |
| Production **E2E** reset / confirm-email | **NOT_VERIFIED** — intentionally not run (would send mail or consume tokens) |
| Safe Production **HTTP** probes (unauthenticated) | **PASS** — repair route disabled; resume route rejects empty body |
| Production **site URL** for redirects (runtime) | **PASS** — `https://digitalmusicdatabase.com` via launch status |

---

## 1. Route and flow map

### 1.1 Client-only (Supabase Auth JS on `app/page.tsx`)

| Flow | Entry | Mechanism | Server route |
|------|--------|-----------|--------------|
| **Login** | Auth form `authMode === "login"` | `signInWithPassword` | — |
| **Signup** | Auth form `authMode === "signup"` | `signUp` + `buildSignupUserMetadata` | Pre-check `POST /api/legal/validate-signup` |
| **Forgot password** | `authCredentialView === "forgot"` | `resetPasswordForEmail(email, { redirectTo })` | — |
| **Reset password** | `authCredentialView === "reset"` or `#type=recovery` | `getSession` → `updateUser({ password })` → `signOut` | — |
| **Post-login activation** | Auth bootstrap | `resumeSignupAccountActivationClient` → `POST /api/signup/resume-activation` | See below |

**Recovery UI triggers:**

- URL hash: `isSupabasePasswordRecoveryUrl()` (`type=recovery` in fragment) → initial view `"reset"`.
- `onAuthStateChange` event `PASSWORD_RECOVERY` → switch to reset view.

**Helpers:** `lib/auth-password-recovery-flow.ts` — `resolvePasswordRecoveryRedirectUrl()` uses `NEXT_PUBLIC_SITE_URL` (trimmed) or `window.location.origin`.

### 1.2 Server API routes (activation & metadata)

| Route | Methods | Auth | Purpose |
|-------|---------|------|---------|
| `app/api/signup/resume-activation/route.ts` | **POST** | `requireMatchingUserId` | Promote account type after email + legal + invite gates |
| `app/api/legal/acceptances/route.ts` | GET, POST | `requireMatchingUserId` | Record policies; POST may call `resumeSignupAccountActivation` |
| `app/api/legal/validate-signup/route.ts` | POST | Unauthenticated validation body | Legal acceptance shape before `signUp` |
| `app/api/auth/repair-metadata/route.ts` | GET, POST | **Disabled** (410) | Former public metadata repair — closed |
| `app/api/account/delete/route.ts` | POST | `requireMatchingUserId` + confirm text | Account deletion (not password reset) |

**No** dedicated `app/api/auth/callback` route — Supabase handles confirm/recovery via **client** `detectSessionInUrl` (`lib/supabase-auth-client.ts`) and hash fragments.

### 1.3 Activation state machine (`lib/signup-account-activation.ts`)

Ordered gates in `resumeSignupAccountActivation`:

1. **Owner email** → `owner_bypass` (no grants).
2. Invite redeem / creator escalation / pending creator request.
3. Founding **rejected** / **pending_approval**.
4. **`needs_email_confirmation`** if `email_confirmed_at` / `confirmed_at` absent.
5. **`needs_legal`** if policies incomplete.
6. Else **`applySignupAccountTypeGrants`** → `activated` / `listener` / `legacy_preserved`.

Email verification is enforced **server-side** before role promotion — metadata alone cannot activate creator roles.

---

## 2. Supabase Auth configuration and callbacks (static)

| Topic | Implementation | Verdict |
|-------|----------------|--------|
| Auth host | Browser client targets `*.supabase.co` directly (`lib/supabase-auth-client.ts`) | **PASS** (static) |
| Session in URL | `detectSessionInUrl: true` (browser) | Recovery/confirm via hash |
| Token refresh | `autoRefreshToken: false` on desktop browser client | Limits refresh replay surface; recovery session depends on GoTrue |
| Email confirm on signup | `signUp` **without** `emailRedirectTo` in client | **NOT_VERIFIED** — relies on Supabase project **Site URL** / template defaults |
| Password reset redirect | `redirectTo = resolvePasswordRecoveryRedirectUrl()` | **PASS** (code); Production must allow URL in Supabase **Redirect URLs** — **NOT_VERIFIED** dashboard |
| Public metadata repair | `/api/auth/repair-metadata` → **410** | **PASS** (anti-abuse) |

---

## 3. Redirect URLs and production domain

| Check | Source | Result |
|-------|--------|--------|
| `NEXT_PUBLIC_SITE_URL` on Production | `GET /api/launch/status` → `env.siteUrl` | **`https://digitalmusicdatabase.com`** |
| `usesLocalhost` | Same | **`false`** |
| Recovery helper fallback | `resolvePasswordRecoveryRedirectUrl()` | Uses configured site URL when set at build time |
| Signup confirm link target | Client `signUp` options | **NOT_VERIFIED** — no explicit `emailRedirectTo`; confirm in Supabase Auth URL config |

**Risk:** If Supabase **Redirect URLs** omit `https://www.digitalmusicdatabase.com` and bare `https://digitalmusicdatabase.com`, recovery or confirm links may fail at click-time — **NOT_VERIFIED** without dashboard read.

---

## 4. Token validation, expiration, replay, sessions

| Control | Location | Notes |
|---------|----------|--------|
| API auth | `requireMatchingUserId` / `verifyAccessTokenUserIdStrict` | Bearer must match `userId` |
| Oversized JWT rejection | `isOversizedBearerToken` (>8192) | Prevents proxy 494 / bloated metadata tokens |
| Recovery completion | `updateUser({ password })` after `getSession()` | Invalid/expired JWT → user-facing `passwordResetInvalidLink` / `passwordResetSessionMissing` |
| Post-reset | `signOut()` after successful password change | Avoids leaving recovery session active |
| URL fragment cleanup | `clearSupabaseAuthFragmentFromUrl()` after reset | Reduces fragment replay in history |
| Refresh token header | `SUPABASE_REFRESH_TOKEN_HEADER` on selective routes | Resume-activation accepts body tokens |

**Replay:** Supabase GoTrue owns single-use semantics for recovery tokens — **not** independently verified in-repo. **NOT_VERIFIED** at MDB layer.

---

## 5. Local automated tests (this run)

| Test | Type | Exit | Verdict |
|------|------|------|---------|
| `scripts/verify-signup-account-activation.mjs` | Static wiring | **0** | **PASS** |
| `lib/signup-resume-needs-legal-route.test.mjs` | Harness POST resume-activation | **0** | **PASS** — `needs_legal`, no creator role writes |
| `scripts/verify-signup-role-auth.mjs` | Static + harness | **0** | **PASS** |
| `scripts/verify-auth-login-submit.mjs` | Static login surface | **0** | **PASS** |
| `lib/signup-account-activation.test.mjs` | Static file asserts | **1** | **NOT_VERIFIED** — asserts `isCreatorSelfSignupEnabled` string; source uses `isSelfServeCreatorSignupType` (test drift) |
| Password recovery unit/integration | — | — | **NOT_VERIFIED** — **no** `auth-password-recovery-flow` test file |

---

## 6. Production verification (safe only)

**Performed (no mail, no tokens, no password change):**

| Probe | HTTP | Result | Verdict |
|-------|------|--------|---------|
| `GET /api/auth/repair-metadata` | **410** | `disabled: true`, script hint only | **PASS** — public repair closed |
| `POST /api/signup/resume-activation` `{}` | **401** | `Valid userId is required.` | **PASS** — rejects anonymous activation |
| `GET /api/launch/status` | **200** | `siteUrl: https://digitalmusicdatabase.com` | **PASS** — production domain configured |

**Not performed (per safety):**

| Action | Why |
|--------|-----|
| `resetPasswordForEmail` on Production (any email) | Sends mail / may rate-limit; could affect owner |
| Open recovery link / `#type=recovery` | Consumes or invalidates token |
| Owner-authenticated `POST /api/signup/resume-activation` | Would verify `owner_bypass` only; skipped to avoid session handling in automation |
| New signup or email confirmation click | Creates users / consumes confirm tokens |
| Supabase Dashboard Auth settings read | Out of repo scope |

**Owner-safe verification conclusion:** **Partial** — deployment config and API hardening are probeable without credentials; **password reset and email activation success paths remain NOT_VERIFIED on Production** until owner runs a **disposable non-production** or **owner-consented** mail test.

---

## 7. Missing checks (gaps)

| Gap | Classification |
|-----|----------------|
| Supabase **Redirect URLs** allowlist vs `digitalmusicdatabase.com` / `www` | **NOT_VERIFIED** |
| Email **templates** (reset, confirm signup) content/branding | **NOT_VERIFIED** |
| SMTP / deliverability (bounce, spam) | **NOT_VERIFIED** |
| `signUp` **`emailRedirectTo`** alignment with Production domain | **NOT_VERIFIED** (client omits explicit redirect) |
| Automated test for `auth-password-recovery-flow.ts` | **Missing** |
| E2E Playwright/browser reset flow | **NOT_VERIFIED** |
| Rate limiting on forgot-password (app layer) | **None** — relies on Supabase Auth rate limits (**NOT_VERIFIED**) |

---

## 8. Account recovery security review

| Topic | Finding | Verdict |
|-------|---------|--------|
| **User enumeration (forgot password)** | Success path always shows `passwordResetEmailSent` (“If an account exists…”) | **PASS** (UX) |
| **User enumeration (errors)** | Supabase `error.message` surfaced on forgot-password failure | **NOT_VERIFIED** — may leak existence depending on Supabase responses |
| **User enumeration (login)** | `invalid_credentials` shows generic invalid login message; staging adds extra hint when preview staging | **PASS** on Production domain (no staging hint) |
| **Unauthorized password change** | Reset requires GoTrue recovery session; API routes do not accept password in body | **PASS** (static) |
| **Unauthorized activation** | `resumeSignupAccountActivation` requires matching user JWT + server gates | **PASS** (static + harness) |
| **Metadata self-repair** | Public repair **410** | **PASS** |
| **Privilege escalation on signup** | Trusted resolver + email verify + legal gates; harness blocks grants on `needs_legal` | **PASS** |

---

## 9. Overall readiness

| Stream | Verdict |
|--------|---------|
| Password reset (code + copy) | **PASS** static; **NOT_VERIFIED** Production E2E |
| Email activation / resume | **PASS** static + local tests |
| Production safe probes | **PASS** |
| Dashboard / email delivery | **NOT_VERIFIED** |
| Master audit §2 upgrade | **Partial** — static/harness **PASS**; Production E2E remains **NOT_VERIFIED** |

---

## 10. Recommended next steps (owner, safe)

1. In **Supabase Auth** (read-only review): confirm **Site URL**, **Redirect URLs** for `https://www.digitalmusicdatabase.com` and `https://www.digitalmusicdatabase.com/*`, and reset/confirm templates.
2. Add **`emailRedirectTo`** to client `signUp` matching `resolvePasswordRecoveryRedirectUrl()` (code change — out of scope this phase).
3. Add **`auth-password-recovery-flow.test.mjs`** (static or jsdom) and fix `signup-account-activation.test.mjs` drift.
4. Optional: disposable **staging** reset + confirm mail test (not Production owner).
5. **Do not** run Production forgot-password on the owner account without explicit consent.

---

## 11. Safety confirmation

No Production password changes, recovery tokens, Auth config edits, migrations, commits, pushes, or deployments. Worktree WIP preserved.