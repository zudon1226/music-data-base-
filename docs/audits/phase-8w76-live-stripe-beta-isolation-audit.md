# Phase 8W.76 — Production live-Stripe / beta-isolation audit

**Audited (UTC):** 2026-12-16T01:45:00Z  
**Scope:** Server-side payment, payout, Connect, and webhook entry points vs confirmed Production posture (8W.75): three `NEXT_PUBLIC_PUBLIC_BETA_*` locks **`true`**; Stripe Dashboard **live** (`sk_live`); sales/payout lock vars **unset** on Vercel → **locked by code default**; `assertStripeTestModeOnly` present for Connect paths only.  
**Methods:** Source trace, existing harnesses/tests (no Stripe HTTP, no Production probes, no secrets).  
**Boundaries:** No env edits, DB writes, migrations, deploys, commits, or live API calls.

---

## Overall verdict: **PASS WITH LIMITATIONS**

Under the **confirmed** Production beta-lock configuration, **customer-initiated** paid checkout, paid ringtone Stripe checkout, sponsor Stripe checkout, paid sales Stripe checkout, creator payout requests, and Stripe Connect onboarding **do not reach live Stripe charge/session/Connect-account creation** in normal request flows.

**Limitations:** (1) Checkout/marketplace/subscription **webhooks** are not beta-gated—they can **fulfill** payments if Stripe delivers signed events (e.g. sessions created outside the app). (2) **`assertStripeTestModeOnly` is not applied** to subscription/sales/ringtone/sponsor checkout—isolation there depends on **beta locks**, not key mode. (3) **Admin** subscription refund/cancel can still call Stripe for **existing** provider records (not general-user checkout). (4) Sales/payout lock values on Vercel were **not** re-verified in this phase (defaults assumed locked per `lib/public-beta-*.ts`).

---

## 1. Confirmed Production assumptions (inputs)

| Input | Source |
|-------|--------|
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED` = `true` | 8W.75 Vercel reveal |
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED` = `true` | 8W.75 Vercel reveal |
| `NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED` = `true` | 8W.75 Vercel reveal |
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED` absent → locked | 8W.74 / semantics |
| `NEXT_PUBLIC_PUBLIC_BETA_PAYOUT_REQUESTS_LOCKED` absent → locked | 8W.74 / semantics |
| `STRIPE_SECRET_KEY` mode live (dashboard) | 8W.75 Stripe Dashboard |
| `isStripeLiveConfigured()` likely **true** on Production when key + webhook secrets set | Code gate in `stripe-rest.ts` |

---

## 2. Shared Stripe helpers

| Function / module | Beta lock | Stripe-mode guard | Live financial op if `sk_live` + locks `true` | Result |
|-------------------|-----------|-------------------|-----------------------------------------------|--------|
| `lib/billing/stripe-safety.ts` — `assertStripeTestModeOnly` | N/A | Rejects `sk_live_` / `rk_live_` (throws) | Connect-only consumer | **PASS** (unit harness) |
| `lib/billing/providers/stripe-rest.ts` — `isStripeLiveConfigured()` | N/A | Requires non-placeholder `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET` | Enables REST calls when configured (any key prefix) | **NOT_VERIFIED** alone |
| `lib/billing/providers/stripe-provider.ts` — `createStripeOneTimeCheckoutSession`, subscription checkout | N/A | No test-mode assert; calls `stripeFormPost` when configured | Blocked only if callers gate first | **PASS** via callers when locks on |
| `lib/billing/stripe-customer.ts` — `ensureStripeCustomer` | N/A | No test-mode assert | Used **after** subscription beta gate in `startSubscriptionCheckout` | **PASS** (unreachable when locked) |

**Test evidence:** `npx tsx` harness — `assertStripeTestModeOnly` throws for `sk_live_placeholder` → **connect-live-key-block PASS**.

---

## 3. Entry-point matrix (customer monetization)

| Route / function | Auth | Server beta lock (order) | Stripe-mode / config guard | Live financial operation reachable? | Evidence / test | Result |
|------------------|------|--------------------------|----------------------------|--------------------------------------|-----------------|--------|
| `POST /api/subscriptions/checkout` → `startSubscriptionCheckout` | `requireMatchingUserId` | **`assertPaidSubscriptionCheckoutAllowed`** before DB update / `ensureStripeCustomer` / `createCheckoutSession` | Provider must be configured; no `assertStripeTestModeOnly` | **No** — throws/403 before Stripe | Route harness: 403 `SUBSCRIPTION_CHECKOUT_LOCKED`; `verify-public-beta-subscription-lock.mjs` PASS | **PASS** |
| `POST /api/subscriptions` (`activate_free` only) | `requireMatchingUserId` | Paid plans not activated here | No Stripe for free activation | **No** paid charge | Source: `action !== "activate_free"` rejected | **PASS** |
| `POST /api/subscriptions/cancel` → `cancelSubscriptionRenewal` | `requireMatchingUserId` | No beta gate | May call `provider.cancelSubscription` (Stripe REST) if existing `provider_subscription_id` | **No new charge**; may affect existing live sub | Cancel-at-period-end only | **PASS** (not beta checkout) |
| `POST /api/subscriptions/webhooks/[provider]` | Signature | **No beta gate** | Provider `parseWebhook` + configured check | Can update DB / subscription state on signed events | Ingress separated from checkout; fulfillment not initiation | **PASS WITH LIMITATIONS** |
| `POST /api/sales/checkout` → `startPaidSalesStripeCheckout` | `requireAuthenticatedSalesUser` | **Route + lib** `isPublicBetaPaidSalesCheckoutLocked()` before pending rows / Stripe | Then `isStripeLiveConfigured()` | **No** | Harness: 403 `SALES_CHECKOUT_LOCKED` | **PASS** |
| `POST /api/sales` `action=checkout` | Session user | **`selectCheckoutItemsUnderBetaLock`** — paid lines dropped; 403 if none | No Stripe on legacy path; pending rows only | **No** paid completion without payment path | Source `app/api/sales/route.ts` | **PASS** |
| `POST /api/ringtones/[id]/purchase` (Stripe) → `startRingtoneStripeCheckout` | `requireMatchingUserId` | **`canBuyerStartPaidRingtonePurchase`** (lock → always false bypass) before intent/Stripe | `isStripeLiveConfigured()` checked **before** buyer gate (no Stripe call yet) | **No** | Harness: 503 `PURCHASING_UNAVAILABLE`; `verify-public-beta-ringtone-lock.mjs` PASS | **PASS** |
| `POST /api/ringtones/[id]/purchase` (non-Stripe intent) | Same | **`createRingtonePurchaseIntent`** blocks paid insert when locked | Free acquisitions only when `amount_cents === 0` | **No** paid completion without payment | `confirmRingtonePurchasePayment` also blocks paid when locked | **PASS** |
| `PATCH /api/ringtones/[id]/purchase` (confirm) | Same | **Paid + lock** → 503 before DB `paid` | Test provider needs `RINGTONE_PAYMENTS_TEST_MODE=1` | **No** paid mark when locked | Source `ringtone-purchase.ts` | **PASS** |
| `POST /api/sponsors/checkout` → `startSponsorStripeCheckout` | `requireMatchingUserId` | **`assertSponsorCheckoutAllowed`** first (503 `SPONSOR_CHECKOUT_LOCKED`) | Then configured check | **No** | Harness: 503 `SPONSOR_CHECKOUT_LOCKED` | **PASS** |
| `POST /api/payouts` | `requireMatchingUserId`, creator role | **`isPublicBetaPayoutRequestsLocked()`** first (403) | Eligibility / billing after | **No** row insert when locked (default) | Harness: 403 `PAYOUT_REQUESTS_LOCKED` | **PASS** |
| `POST /api/admin/payouts` | Admin | No beta gate | **No Stripe transfer** — DB status only (`creator-payout-admin.ts`) | **No** Stripe payout execution | `verify-connect-payout-foundation.mjs` static | **PASS** |
| `POST /api/connect/onboard` → `createConnectOnboardingLink` | Creator + session | No beta flag | **`assertStripeTestModeOnly`** then configured; `sk_live` **throws** before `accounts` / `account_links` | **No** Connect account / link with live key | Source + live-key harness | **PASS** |
| `GET /api/connect/refresh` | Session | Same chain | Same | **No** | Source | **PASS** |
| `GET /api/connect/status` → optional sync | Session | N/A | **`syncConnectAccountFromStripe`** calls `assertStripeTestModeOnly`; failures swallowed to cached profile | **No** outbound Connect create | Source | **PASS** |
| `POST /api/marketplace/webhooks/stripe` → `processMarketplaceStripeWebhook` | Stripe signature | **No beta gate** | `STRIPE_MARKETPLACE_WEBHOOK_SECRET`; Connect sync via webhook calls `syncConnectAccountFromStripe` (throws on `sk_live`) | Can **fulfill** sales/ringtone/sponsor on `checkout.session.completed` if event authentic | Does not create Checkout from app when locks on | **PASS WITH LIMITATIONS** |
| `POST /api/admin/subscriptions` refund paths → `adminRefundSubscriptionPayment` | Admin | No beta gate | `refundPayment` → `stripeFormPost` when configured | Refund only (admin); not public checkout | Admin-only | **NOT_VERIFIED** (out of public-beta scope) |

---

## 4. Webhook vs customer-initiated separation

| Path | Role | Beta relevance |
|------|------|----------------|
| Customer checkout routes above | **Initiate** Stripe Checkout / Connect | Beta locks + Connect test guard |
| `/api/subscriptions/webhooks/stripe` | **React** to subscription lifecycle | Signature + idempotency; not blocked by beta |
| `/api/marketplace/webhooks/stripe` | **React** to one-time + Connect events | Separate marketplace webhook secret; fulfillment after payment |

**Risk note:** With locks `true`, the app should not create new Checkout sessions; webhooks could still process **externally created** live sessions if secrets match. Treat as operational residual, not a beta-lock bypass in app code.

---

## 5. Fail-closed checks (summary)

| Check | Outcome |
|-------|---------|
| Beta lock before Stripe on subscription / sponsor / sales Stripe / ringtone paid paths | **PASS** (source order) |
| Payout beta lock before insert | **PASS** |
| Connect paths reject `sk_live` via `assertStripeTestModeOnly` | **PASS** (harness) |
| Missing Stripe config → 503 / errors without charge | **PASS** (source) |
| Denied checkout does not call `stripeFormPost` in locked harness | **PASS** (route test) |
| `assertStripeTestModeOnly` on checkout REST layer | **FAIL** (not implemented — reliance on beta env) |

---

## 6. Tests executed (local, no Stripe API)

| Command | Result | Notes |
|---------|--------|--------|
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-authenticated-lock-routes.test.mjs` with locks `true` + `STRIPE_SECRET_KEY=sk_live_placeholder_*` | **PASS** | All lock codes as expected |
| `npx tsx` `assertStripeTestModeOnly` + `sk_live_placeholder` | **PASS** | Throws before Connect |
| `node scripts/verify-public-beta-subscription-lock.mjs` | **PASS** | |
| `node scripts/verify-public-beta-ringtone-lock.mjs` | **PASS** | |
| `node scripts/verify-connect-payout-foundation.mjs` with `sk_live` in env | **FAILED** `stripe_test_only` | Expected: script flags live key in env; architecture checks still pass |

No new tests added; route + safety harnesses cover the critical gap (locks + live-key Connect block).

---

## 7. Defense-in-depth gap (document only)

Production uses **live** Stripe keys while public beta locks are **true**. Checkout libraries honor locks but **do not** call `assertStripeTestModeOnly`. A mistaken unlock of any `NEXT_PUBLIC_PUBLIC_BETA_*` lock env would allow **live** Checkout session creation without a second key-mode guard. Connect remains protected by `assertStripeTestModeOnly`.

---

## 8. Safety attestation

No Production checkout, webhook injection tests, env changes, database writes, migrations, credential access, commits, pushes, or deployments. Unrelated working-tree files preserved.

---

## 9. References

- Prior confirmations: [phase-8w75-owner-production-lock-confirmation.md](./phase-8w75-owner-production-lock-confirmation.md)
- Vercel name-only pass: [phase-8w74-production-beta-lock-verification.md](./phase-8w74-production-beta-lock-verification.md)