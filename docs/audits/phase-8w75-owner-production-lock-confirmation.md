# Phase 8W.75 — Owner-assisted Production lock confirmation

**Report (UTC):** 2026-12-16T01:32:00Z — Vercel reveal (three locks); **2026-12-16T01:38:00Z** — Stripe Dashboard mode (read-only)  
**Prior phase:** [phase-8w74-production-beta-lock-verification.md](./phase-8w74-production-beta-lock-verification.md)  
**Production deploy (context):** `fe26aa86524f046c6eff4df9c8dc820e3e67d60a` on `music-data-base` (Vercel)  
**Boundaries:** Read-only. No env edits, checkouts, payouts, DB writes, migrations, commits, pushes, or deploys. No secret values recorded.

---

## Overall verdict: **PASS WITH LIMITATIONS**

**Confirmed on Production (Vercel, post-MFA):** All three `NEXT_PUBLIC_PUBLIC_BETA_*` locks present; value **`true`** (**CONFIRMED**).  
**Stripe key mode (Stripe Dashboard only — not Vercel decrypt):** Authenticated **Stripe Dashboard → API keys** for account **Music Data Base** shows **live** credentials in the UI (publishable key display begins with `pk_live`; standard secret entry display begins with **`sk_live`**; only truncated prefixes visible, full secrets not copied or stored).  
**Limitation:** Vercel Production `STRIPE_SECRET_KEY` was **not** byte-matched to that Stripe secret in this phase; mode is attributed from **Stripe Dashboard live context** per owner direction. **Code-level** `assertStripeTestModeOnly` would **block Connect** if Production runtime used `sk_live_`; operators should treat live Stripe + beta locks as intentional only if Connect/payout paths remain gated elsewhere.  
**Code-level** harnesses: **PASS** (local; no Stripe API calls).

---

## 1. Owner-assisted Vercel Dashboard checks (required)

**Instructions given to owner:** Vercel → project **music-data-base** → **Settings** → **Environment Variables** → filter **Production**. For each lock variable, confirm the displayed value is literally `true` (not `false` / `off`). For `STRIPE_SECRET_KEY`, inspect only the Stripe dashboard/secret **prefix indicator** (`sk_test_…` vs `sk_live_…`); do **not** copy or share the full key or any webhook secret.

**Evidence source (read-only):** Cursor authenticated browser →  
`https://vercel.com/zudon1226-5137s-projects/music-data-base/settings/environment-variables`  
**Filters applied:** Environment = **Production**; per-variable **Search** (no env pull, no clipboard copy of secrets).  
**Reveal workflow:** Owner completed Vercel **Verify to Reveal** MFA. Agent used **Reveal Value** per variable (Production filter + search). Observed cleartext for locks only as the literal string `true` (snapshotted in browser; not persisted beyond this audit’s YES/NO fields).

### 1.1 Public beta checkout locks (explicit `true` required)

| Variable | Present in Production | Value explicitly equals `true` | Verification result |
|----------|----------------------|----------------------------------|----------------------|
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED` | **YES** (`Config`, Production; updated Oct 24) | **YES** | **CONFIRMED** |
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED` | **YES** (`Config`, Production; added Sep 23) | **YES** | **CONFIRMED** |
| `NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED` | **YES** (`Config`, Production; added Sep 23) | **YES** | **CONFIRMED** |

**Per-check results**

| Check | Result |
|-------|--------|
| Subscription lock present (Production) | **PASS** |
| Subscription lock value = `true` | **PASS** |
| Subscription lock end-to-end | **CONFIRMED** |
| Ringtone lock present (Production) | **PASS** |
| Ringtone lock value = `true` | **PASS** |
| Ringtone lock end-to-end | **CONFIRMED** |
| Sponsor lock present (Production) | **PASS** |
| Sponsor lock value = `true` | **PASS** |
| Sponsor lock end-to-end | **CONFIRMED** |

### 1.2 `STRIPE_SECRET_KEY` mode (Production / Stripe Dashboard)

| Field | Result |
|-------|--------|
| Present in Vercel Production | **YES** (`Secret`; updated Sep 8) |
| Prefix via Vercel UI | **UNKNOWN / NOT ACCESSIBLE** (write-only secret) |
| Stripe Dashboard mode (read-only) | **Live** — standard secret row shows **`sk_live`** prefix (truncated in UI) |
| Prefix `sk_test` | **NO** (not the active dashboard key class observed) |
| Prefix `sk_live` | **YES** (dashboard API keys list; truncated display only) |
| Verification result | **CONFIRMED** (Stripe Dashboard mode only; Vercel value not revealed) |

**Evidence:** `https://dashboard.stripe.com/acct_1UDDHHPKU7PyOoQA/apikeys` — **Music Data Base** — **API keys** page, 2026-12-16T01:38:00Z. No **Copy** of secret key, no API requests, no full key in this file.

### 1.3 Remaining gap

| Check | Status |
|-------|--------|
| Three beta-lock values = `true` on Production | **Closed** |
| Stripe account key mode (dashboard) | **Closed** — **live** / `sk_live` prefix class |
| Vercel `STRIPE_SECRET_KEY` byte match to dashboard | **Not performed** (optional hardening) |

---

## 2. Code-level Stripe safety and fail-closed behavior

**Evidence:** Repository source review + local harnesses (2026-12-16). No Stripe HTTP calls. No Production secret reads.

### 2.1 `assertStripeTestModeOnly` (`lib/billing/stripe-safety.ts`)

- `isStripeSecretKeyLive()` is true only for `sk_live_` / `rk_live_` prefixes.
- `assertStripeTestModeOnly` throws before any Connect sync/create when a live key is set; no-op when unset or test prefix.
- **Harness:** `npx tsx` isolated run with placeholder prefixes only → **`stripe-safety harness PASS`**.

### 2.2 Stripe Connect onboarding (`lib/stripe-connect.ts`)

- `syncConnectAccountFromStripe`: `assertStripeTestModeOnly` then requires `isStripeLiveConfigured()` or throws `"Stripe is not configured."`.
- `ensureStripeConnectAccount`: same test guard; if not configured → `{ ok: false, status: 503, code: "STRIPE_NOT_CONFIGURED" }` (fail-closed, no account creation).
- Onboarding links use Stripe REST only after passing both guards.

### 2.3 Configuration gate (`lib/billing/providers/stripe-rest.ts`)

- `isStripeLiveConfigured()` requires non-placeholder `STRIPE_SECRET_KEY` **and** `STRIPE_WEBHOOK_SECRET` (name reflects “configured for billing,” not “live mode”).
- Marketplace webhooks use separate `STRIPE_MARKETPLACE_WEBHOOK_SECRET`; no fallback to subscription webhook secret.

### 2.4 Payout restrictions

- **Beta:** `POST /api/payouts` returns 403 with `PAYOUT_REQUESTS_LOCKED` when `isPublicBetaPayoutRequestsLocked()` is true (`lib/public-beta-payout-requests.ts`; unset → locked).
- **Auth / role:** `requireMatchingUserId`, artist/producer-only `creatorType`, subscription withdrawal locks, eligibility evaluation before any balance mutation (`app/api/payouts/route.ts`).
- **Admin:** payout status updates via `requireAdminUserId`; verifier confirms no `stripeFormPost` transfer execution in admin payout path (`scripts/verify-connect-payout-foundation.mjs`).

### 2.5 Automated harness results (local)

| Harness | Outcome | Notes |
|---------|---------|--------|
| `node scripts/verify-connect-refresh-onboarding.mjs` | **PASSED** | Static + auth pattern checks; dev server not probed live |
| `node scripts/verify-connect-payout-foundation.mjs` | **PASSED** | Static architecture, `assertStripeTestModeOnly` wired; local `.env` stripe mode **MISSING** (not Production); DB policy section used local `DATABASE_URL` if present—**not** Production attribution |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-authenticated-lock-routes.test.mjs` | **PASSED** | Locked responses: `SUBSCRIPTION_CHECKOUT_LOCKED`, `SALES_CHECKOUT_LOCKED`, `SPONSOR_CHECKOUT_LOCKED`, `PAYOUT_REQUESTS_LOCKED`, etc. |

**Code-level verdict:** **PASS** — guards and fail-closed paths match beta/Connect policy in source and harnesses.

---

## 3. Gap closure status vs 8W.74

| 8W.74 gap | 8W.75 status |
|-----------|----------------|
| Production presence of three lock vars | **Closed** — dashboard Production filter (8W.75 browser) |
| Cleartext lock values = `true` on Production | **Closed** — dashboard reveal post-MFA |
| `STRIPE_SECRET_KEY` test vs live | **Closed (dashboard)** — live / `sk_live` prefix in Stripe UI; Vercel ciphertext not read |
| Sales / payout lock vars absent from Production env list | **Out of scope** for 8W.75 owner checklist (code defaults remain locked); unchanged from 8W.74 |

---

## 4. Operational note

Production beta locks are **`true`**, while Stripe Dashboard shows **live** (`sk_live`) keys. Confirm runtime Connect/checkout behavior still matches beta policy (`assertStripeTestModeOnly`, payout/subscription locks) before enabling any live money movement.

---

## 5. Safety attestation

No environment-variable edits, checkout or payout attempts, database writes, migrations, commits, pushes, or deployments. Unrelated WIP and audit files preserved.