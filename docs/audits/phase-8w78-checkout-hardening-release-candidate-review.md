# Phase 8W.78 — Checkout hardening release-candidate review

**Reviewed (UTC):** 2026-12-16T02:35:00Z  
**Basis:** Phase 8W.77 local implementation ([phase-8w77-checkout-defense-in-depth-webhook-safety.md](./phase-8w77-checkout-defense-in-depth-webhook-safety.md))  
**Production:** No env edits, deploys, or Stripe calls in this phase.

---

## Verdict: **READY FOR OWNER RELEASE REVIEW**

Release is **ready for owner review** as an **isolated patch** on top of Production `origin/main` (`fe26aa86524f046c6eff4df9c8dc820e3e67d60a`). **Do not** ship the current working tree `HEAD` (`3b288420…`) as-is: it is **ahead/divergent** from deployed Production and contains **unrelated modified and untracked WIP**.

---

## 1. Implementation review

### 1.1 Changed modules (hardening scope)

| File | Role | Review |
|------|------|--------|
| `lib/billing/stripe-safety.ts` | Shared `isStripeCustomerCheckoutLiveKeyBlocked`, `assertStripeCustomerCheckoutModeSafe`, `stripeCustomerCheckoutLiveBlockedResult`; **`assertStripeTestModeOnly` unchanged** for Connect | **PASS** |
| `lib/billing/subscription-service.ts` | Beta gate then `assertStripeCustomerCheckoutModeSafe` before provider/DB/Stripe customer | **PASS** |
| `lib/ringtone-stripe-checkout.ts` | Beta (`canBuyerStartPaidRingtonePurchase`) then live-key result then config | **PASS** |
| `lib/ringtone-purchase.ts` | Beta on paid confirm; live-key block for `provider=stripe` | **PASS** |
| `lib/sponsor-stripe-checkout.ts` | `assertSponsorCheckoutAllowed` then live-key result | **PASS** |
| `lib/sales-stripe-checkout.ts` | Sales beta lock then live-key result | **PASS** |
| `lib/billing/providers/stripe-provider.ts` | Guards on **both** one-time and subscription `checkout/sessions` creators only | **PASS** |

### 1.2 Guard coverage checklist

| Requirement | Result |
|-------------|--------|
| Beta locks remain **first** denial gate | **PASS** (source order + `stripe-checkout-safety.test.mjs` `assertOrder`) |
| Live keys rejected without `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE` | **PASS** (`parseExplicitAllowEnv`; default blocked when live) |
| Override **off** by default (unset = not allowed) | **PASS** |
| Missing/malformed Stripe config fails closed (`STRIPE_NOT_CONFIGURED`) | **PASS** (sales mock test) |
| Customer Checkout session creation paths guarded | **PASS** (all `createStripeOneTimeCheckoutSession` / subscription `createCheckoutSession` entry) |
| Connect `assertStripeTestModeOnly` intact | **PASS** (`lib/stripe-connect.ts` **unchanged** in diff) |
| Auth/entitlement logic weakened | **FAIL** not observed — route auth unchanged; beta bypass helpers still `false` |

### 1.3 Intentional exclusions (not regressions)

| Path | Notes |
|------|--------|
| `cancelSubscription` / `refundPayment` in `stripe-provider` | Admin/support; no customer-checkout guard (documented 8W.77) |
| `ensureStripeCustomer` | Only reached from `startSubscriptionCheckout` **after** beta + checkout mode guard |
| `stripeFormPost` in `stripe-connect.ts` | Still gated by `assertStripeTestModeOnly` only |

### 1.4 `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE`

- Parsed as explicit `1` / `true` / `yes` / `on` only.
- **Not** documented as a beta enablement step; 8W.77 docs say **do not** set until full launch.

---

## 2. Configuration audit

| Check | Result |
|-------|--------|
| Process env `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE` | **UNSET_OR_EMPTY** (no value printed) |
| `.env.local` key present | **KEY_ABSENT** |
| `.env` file | **ABSENT** |
| Production Vercel modified in this phase | **No** |
| Docs urge override during beta | **No** (only launch caution in 8W.77 audit) |

---

## 3. Tests and build

| Command | Exit | Result |
|---------|------|--------|
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/billing/stripe-checkout-safety.test.mjs` | **0** | PASS |
| `node --import ./scripts/register-beta-lock-route-harness.mjs lib/public-beta-authenticated-lock-routes.test.mjs` | **0** | PASS |
| `node scripts/verify-public-beta-subscription-lock.mjs` | **0** | PASS |
| `node scripts/verify-public-beta-ringtone-lock.mjs` | **0** | PASS |
| `node lib/sponsor-payment-state.test.mjs` | **0** | PASS |
| `node scripts/verify-sponsor-foundation.mjs` | **0** | PASS |
| `node scripts/verify-connect-payout-foundation.mjs` | **1** | **FAIL** `stripe_test_only — LIVE` (local `.env` / env has **live-class** key; **environmental**, not caused by 8W.77 diff) |
| `node scripts/verify-connect-refresh-onboarding.mjs` | **0** | PASS |
| `node scripts/verify-subscription-duplicate-webhook.mjs` | **0** | PASS |
| `node scripts/verify-subscription-checkout-session.mjs` | **0** | PASS |
| `node scripts/verify-sales-stripe-checkout-phase-a.mjs` | **0** | PASS |
| `npx tsc --noEmit` | **0** | PASS |
| `npm run build` | **0** | PASS |

---

## 4. Git review (read-only)

| Item | Value |
|------|--------|
| Branch | `main` |
| **Local HEAD** | `3b288420d8257c8b1ceb8b1125953543c8777930` |
| **`origin/main` (Production RC)** | `fe26aa86524f046c6eff4df9c8dc820e3e67d60a` |
| Relationship | Local `HEAD` is **not** the deployed Production SHA |

### 4.1 Tracked modifications (`git diff --name-only`)

- **Hardening-related:** `lib/billing/stripe-safety.ts`, `lib/billing/subscription-service.ts`, `lib/billing/providers/stripe-provider.ts`, `lib/ringtone-stripe-checkout.ts`, `lib/ringtone-purchase.ts`, `lib/sales-stripe-checkout.ts`, `lib/sponsor-stripe-checkout.ts`
- **Unrelated WIP (do not bundle):** `.gitignore`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/signup-account-activation.test.mjs`, `package.json`, `scripts/verify-public-beta-support.mjs`

### 4.2 Untracked (hardening + audits)

- `lib/billing/stripe-checkout-safety.test.mjs` (**include in RC**)
- `docs/audits/` (include **8W.77** + **8W.78** audit markdown; exclude unrelated audits unless owner wants full audit bundle)
- Large unrelated untracked set: `docs/research/phase-8w*`, support scripts, migrations, tests, `supabase/.temp/`, etc.

### 4.3 Isolation feasibility

**Yes.** Cherry-pick or patch **only** the nine implementation/test files listed in §6 onto `fe26aa8` without staging unrelated tracked edits or research docs.

---

## 5. Owner release checklist (before deploy)

1. Confirm commit contains **only** §6 file list (+ chosen audit docs).  
2. Re-run `stripe-checkout-safety.test.mjs` and `public-beta-authenticated-lock-routes.test.mjs` on the release SHA.  
3. Deploy to Production; **do not** set `STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE` during beta.  
4. Post-deploy: beta locks still `true`; optional smoke that paid checkout returns lock errors (no live session URLs).  
5. Rollback: redeploy prior `fe26aa8` deployment.

---

## 6. Proposed release file list (exact)

**Code + test (9 files)**

1. `lib/billing/stripe-safety.ts`  
2. `lib/billing/subscription-service.ts`  
3. `lib/billing/providers/stripe-provider.ts`  
4. `lib/ringtone-stripe-checkout.ts`  
5. `lib/ringtone-purchase.ts`  
6. `lib/sales-stripe-checkout.ts`  
7. `lib/sponsor-stripe-checkout.ts`  
8. `lib/billing/stripe-checkout-safety.test.mjs`  

**Evidence (recommended)**

9. `docs/audits/phase-8w77-checkout-defense-in-depth-webhook-safety.md`  
10. `docs/audits/phase-8w78-checkout-hardening-release-candidate-review.md`  

**Exclude from this RC:** all other modified tracked files and untracked research/support/migration artifacts.

---

## 7. Safety attestation

No staging, commit, stash, reset, clean, push, Production env change, Stripe API usage, DB writes, or deployments performed in this phase.