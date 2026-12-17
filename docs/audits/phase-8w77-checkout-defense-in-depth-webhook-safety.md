# Phase 8W.77 — Checkout defense-in-depth and webhook safety

**Audited (UTC):** 2026-12-16T02:05:00Z  
**Prior:** [phase-8w76-live-stripe-beta-isolation-audit.md](./phase-8w76-live-stripe-beta-isolation-audit.md), [phase-8w75-owner-production-lock-confirmation.md](./phase-8w75-owner-production-lock-confirmation.md)  
**Production runtime:** Unchanged (no deploy, no env edits). Claims below marked **code/test** vs **NOT_VERIFIED (Production runtime)**.

---

## Overall verdict: **PASS (code/test)** — **NOT_VERIFIED (Production runtime)**

Local implementation adds a **second** server-side guard on customer checkout when `STRIPE_SECRET_KEY` is live, without removing beta locks. Webhook and admin paths were reviewed; webhooks remain fulfillment-only with existing signature/idempotency contracts. **Deploy of this code is not part of this phase.**

---

## 1. Checkout hardening (implementation)

### 1.1 Shared helper — `lib/billing/stripe-safety.ts`

| Symbol | Behavior |
|--------|----------|
| `isStripeSecretKeyLive()` | `sk_live_` / `rk_live_` prefix detection |
| `isStripeCustomerCheckoutLiveKeyBlocked()` | Live key **and** `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE` not explicitly true |
| `assertStripeCustomerCheckoutModeSafe()` | Throws before customer checkout Stripe calls |
| `stripeCustomerCheckoutLiveBlockedResult()` | Structured 503 `STRIPE_LIVE_CHECKOUT_BLOCKED` for return-style APIs |
| `assertStripeTestModeOnly()` | **Unchanged** — Connect-only; always blocks live keys (no launch override) |

**Launch note:** Customer checkout with live keys requires **`STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE=true`** in addition to unlocking beta env flags. Production today has **not** been given that variable (not verified on Vercel in this phase).

### 1.2 Entry points (beta first, then live-key guard, then config)

| Entry | Beta gate (first) | Live-key guard | Stripe REST backstop | Result |
|-------|-------------------|----------------|----------------------|--------|
| `startSubscriptionCheckout` | `assertPaidSubscriptionCheckoutAllowed` | `assertStripeCustomerCheckoutModeSafe` | `createCheckoutSession` in `stripe-provider` | **PASS** (code) |
| `startRingtoneStripeCheckout` | `canBuyerStartPaidRingtonePurchase` | `stripeCustomerCheckoutLiveBlockedResult` | `createStripeOneTimeCheckoutSession` | **PASS** (code) |
| `confirmRingtonePurchasePayment` (`provider=stripe`, paid) | `isPublicBetaPaidRingtonePurchaseLocked` | `stripeCustomerCheckoutLiveBlockedResult` | N/A (no session create) | **PASS** (code) |
| `startSponsorStripeCheckout` | `assertSponsorCheckoutAllowed` | `stripeCustomerCheckoutLiveBlockedResult` | one-time session helper | **PASS** (code) |
| `startPaidSalesStripeCheckout` | `isPublicBetaPaidSalesCheckoutLocked` | `stripeCustomerCheckoutLiveBlockedResult` | one-time session helper | **PASS** (code) |
| `createStripeOneTimeCheckoutSession` / subscription `createCheckoutSession` | *(callers)* | `assertStripeCustomerCheckoutModeSafe` at top | — | **PASS** (code) |

**Expected behavior matrix (code/test)**

| Scenario | Outcome |
|----------|---------|
| Beta lock **on** + live key | Deny at beta; **no** Stripe dep calls in sales mock test |
| Beta lock **off** + live key + no `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE` | Deny `STRIPE_LIVE_CHECKOUT_BLOCKED`; **no** insert/Stripe in sales mock |
| Test key + beta **on** | Deny at beta |
| Test key + beta **off** + configured + authorized cart | Sales mock reaches `createStripeSession` once |
| Missing/malformed Stripe config | `STRIPE_NOT_CONFIGURED` after guards |

---

## 2. Webhook safety review (read-only)

### 2.1 Subscription — `POST /api/subscriptions/webhooks/[provider]`

| Check | Finding | Result |
|-------|---------|--------|
| Signature | Stripe: `parseWebhook` → HMAC + timestamp tolerance (`stripe-provider`) | **PASS** (code) |
| Test provider in Production | `isBillingTestProviderAllowed()` → false in production | **PASS** (code) |
| Idempotency | `applySuccessfulPayment` duplicate on `provider_payment_id` + `succeeded` | **PASS** (`verify-subscription-duplicate-webhook.mjs`) |
| Entitlements | Updates existing `subscriptions` row; plan id must be active; server plan price preferred | **PASS** (code) |
| Beta coupling | **None** — signed events can still apply payments / status for **existing** subscriptions | **NOT_VERIFIED** operational impact |
| New checkout creation | **No** — ingress only | **PASS** |

### 2.2 Marketplace — `POST /api/marketplace/webhooks/stripe` → `processMarketplaceStripeWebhook`

| Check | Finding | Result |
|-------|---------|--------|
| Signature | `STRIPE_MARKETPLACE_WEBHOOK_SECRET` only (no subscription secret fallback) | **PASS** (code) |
| Idempotency | `sales_payment_events` insert; sponsor idempotency table; Connect sync events may repeat | **PASS** (code) |
| Fulfillment binding | Sales: requires `flow=sales_pending_checkout` + pending `purchaseIds`; ringtone: `confirmRingtonePurchasePayment` + metadata; sponsor: `applicationId` | **PASS** (code) |
| Live-key guard on ringtone confirm | Webhook calls `confirmRingtonePurchasePayment` with `provider=stripe` → now blocked when live checkout not allowed | **PASS** (code) — reduces accidental fulfillment if session were created outside app |
| Unscoped new access | Cannot complete sales without pending rows; ringtone needs pending purchase id | **PASS** (code) |
| Beta on Production | Fulfillment **not** beta-gated (except ringtone confirm gates above) | **PASS WITH LIMITATIONS** |

---

## 3. Admin operations (existing subscriptions)

| Operation | Route / module | Stripe call | Beta gate | Why kept |
|-----------|----------------|-------------|-----------|----------|
| Cancel at period end | `POST /api/subscriptions/cancel` → `cancelSubscriptionRenewal` | `cancelSubscription` on Stripe when `provider_subscription_id` set | No | Customer support; stops renewals, not new sales |
| Admin refund | `POST /api/admin/subscriptions` → `adminRefundSubscriptionPayment` | `refundPayment` when provider payment id present | No | Admin-only; reverses prior charge |
| Admin payout status | `POST /api/admin/payouts` | **None** (DB only) | No | Review queue without transfers |

**Result:** **PASS** (documented) — admin paths remain available with live keys for **legacy** subscription rows; they do not open public checkout.

---

## 4. Tests (local, mocked)

| Test | Command | Result |
|------|---------|--------|
| Checkout safety matrix | `node --import ./scripts/register-beta-lock-route-harness.mjs lib/billing/stripe-checkout-safety.test.mjs` | **PASS** |
| Beta lock routes (regression) | `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-authenticated-lock-routes.test.mjs` | **PASS** (run after changes) |
| Subscription webhook idempotency | `node scripts/verify-subscription-duplicate-webhook.mjs` | **PASS** |

No Production keys, no Stripe HTTP, no DB writes in tests.

---

## 5. Per-route summary (post-change code evidence)

| Route / function | Beta enforcement | Live-key enforcement | Live financial op reachable (beta on + live key, code) | Test |
|------------------|------------------|----------------------|--------------------------------------------------------|------|
| Subscription checkout | Yes, first | Yes, second | **No** | **PASS** |
| Ringtone Stripe checkout | Yes, first | Yes, second | **No** | **PASS** |
| Ringtone Stripe confirm | Yes (paid) | Yes (`provider=stripe`) | **No** | **PASS** (code) |
| Sponsor checkout | Yes, first | Yes, second | **No** | **PASS** (code) |
| Sales Stripe checkout | Yes, first | Yes, second | **No** | **PASS** |
| Connect onboard | N/A | `assertStripeTestModeOnly` (always) | **No** | **PASS** (unchanged) |
| Subscription webhook | No | No | Fulfill only if signed + matching rows | **PASS** (review) |
| Marketplace webhook | Partial via ringtone confirm | Ringtone stripe confirm blocked | External session + webhook still theoretical | **PASS WITH LIMITATIONS** |
| Admin cancel/refund | No | Uses live API if configured | Refund/cancel only | **NOT_VERIFIED** (by design) |

---

## 6. Remaining risks

1. **Production not running this code yet** — defense-in-depth applies after a future deploy; **NOT_VERIFIED (Production runtime)**.
2. **Webhooks** can still update subscription state or complete **pre-existing** pending purchase rows if Stripe delivers valid events (no beta flag on ingress).
3. **`STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE`** must be set deliberately at full launch together with beta unlock; omitting it blocks live customer checkout even after beta unlock (intentional).
4. **Admin refund/cancel** remains a live Stripe surface for support (scoped to admin + existing records).

---

## 7. Next safe action

1. **Owner review** local diff (stripe-safety + checkout modules + test file only).  
2. **Run** `stripe-checkout-safety.test.mjs` and `public-beta-authenticated-lock-routes.test.mjs` in CI or pre-commit.  
3. **Deploy** to Production only when release gate includes this SHA (separate authorized push).  
4. **Do not** set `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE` or disable beta locks until full launch policy approves.  
5. Optional: add marketplace webhook integration test with forged signature fixture (no live Stripe).

---

## 8. Safety attestation

No Production environment changes, live Stripe requests, checkouts, DB migrations, commits, pushes, or deployments in this phase. Unrelated WIP preserved.

---

## 9. Files touched (local implementation)

- `lib/billing/stripe-safety.ts` — extended customer checkout guards  
- `lib/billing/subscription-service.ts`, `ringtone-stripe-checkout.ts`, `sponsor-stripe-checkout.ts`, `sales-stripe-checkout.ts`, `ringtone-purchase.ts`, `stripe-provider.ts` — ordered guards  
- `lib/billing/stripe-checkout-safety.test.mjs` — new mocked tests  