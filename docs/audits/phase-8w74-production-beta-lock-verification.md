# Phase 8W.74 — Production beta-lock verification (Vercel)

**Verified (UTC):** 2026-12-16  
**Project:** `music-data-base` (Vercel Production)  
**Deployed RC:** `fe26aa86524f046c6eff4df9c8dc820e3e67d60a`  
**Methods:** `npx vercel env ls --environment production` (names/scopes only); `lib/public-beta-*.ts` semantics; read-only scan of Production **client** JS for public lock copy. **No** `vercel env pull`, no `.env` dumps, no checkout/payout POST, no env edits, no dashboard value copy (Vercel UI session not available in this phase).

---

## Overall verdict: **PASS WITH LIMITATIONS**

**PASS** is not issued: decrypted Production values for several `NEXT_PUBLIC_*` locks were **not** confirmed in this phase.  
**FAIL** is not issued: nothing indicates locks are explicitly **unlocked** (`false` / `0` / `off`).  
Limitations: CLI shows encrypted `Config` entries without cleartext; two route-level lock env vars are **absent** from the Production list (defaults still **lock** per source).

---

## 1. Source-of-truth lock variables

From `lib/public-beta-*.ts`, `lib/public-beta-authenticated-lock-routes.test.mjs`, and Connect/payout paths (not inferred from 8W.23 alone).

| User concern | Environment variable | Module | **Required locked state** |
|--------------|----------------------|--------|---------------------------|
| Paid subscription checkout | `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED` | `lib/public-beta-subscription-checkout.ts` | `true` / `1` / `yes` / `on` / **unset** → locked |
| Paid catalog purchases (songs/albums/beats) | `NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED` | `lib/public-beta-sales-checkout.ts` | `true` / … / **unset** / empty / unrecognized → locked |
| Paid ringtone purchases | `NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED` | `lib/public-beta-ringtone-purchase.ts` | `true` / … / **unset** → locked |
| Sponsor checkout (paid) | `NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED` | `lib/public-beta-sponsor-checkout.ts` | `true` / … / **unset** → locked |
| Creator payout requests | `NEXT_PUBLIC_PUBLIC_BETA_PAYOUT_REQUESTS_LOCKED` | `lib/public-beta-payout-requests.ts` | `true` / … / **unset** / empty / unrecognized → locked |
| Stripe Connect onboarding (operational) | *(no `PUBLIC_BETA_*` Connect flag)* | `lib/stripe-connect.ts`, `lib/billing/stripe-safety.ts` | Connect creation/sync calls `assertStripeTestModeOnly` (**blocks `sk_live_` / `rk_live_`**) and `isStripeLiveConfigured()` (**requires valid `STRIPE_SECRET_KEY` + `STRIPE_WEBHOOK_SECRET`**); otherwise returns `STRIPE_NOT_CONFIGURED` / 503 |

**Note:** `NEXT_PUBLIC_FOUNDING_BETA_LOCKED` is on Production (8W.23) but is **founding onboarding**, not a paid-checkout lock; listed for completeness only.

**Stripe server secrets (Production scope, names only):** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_MARKETPLACE_WEBHOOK_SECRET` — **Hidden** in CLI; not payout/subscription lock flags but gate Connect/marketplace webhooks.

---

## 2. Production-scope verification (`vercel env ls --environment production`)

**Evidence source:** Vercel CLI, authenticated link to `music-data-base`, 2026-12-16.  
**Recorded fields:** name, scope column **Production**, existence; **not** secret values (CLI shows `Hidden` or encrypted `eyJ…` tokens only).

| Variable | Exists on **Production** | Value matches locked expectation | Result | Evidence |
|----------|--------------------------|-----------------------------------|--------|----------|
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED` | **Yes** (`Config`, Production) | **NOT_VERIFIED** (encrypted in CLI) | **NOT_VERIFIED** | CLI name + scope; indirect: deployed client chunk contains string `Subscriptions coming at full launch` (`_next/static/chunks/0qe69go2ofd8m.js`) consistent with locked subscription UX |
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED` | **Yes** (`Config`, Production) | **NOT_VERIFIED** (encrypted in CLI) | **NOT_VERIFIED** | CLI name + scope only |
| `NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED` | **Yes** (`Config`, Production) | **NOT_VERIFIED** (encrypted in CLI) | **NOT_VERIFIED** | CLI + client chunk contains `Sponsor payment activation is coming at full launch` (`0qe69go2ofd8m.js`) |
| `NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED` | **No** (not listed for Production) | **Locked by unset default** (source); explicit var **not confirmed** on Vercel | **NOT_VERIFIED** | Absence on Production list → at build/runtime `isPublicBetaPaidSalesCheckoutLocked()` treats unset as **locked** per `public-beta-sales-checkout.ts`; no decrypted value |
| `NEXT_PUBLIC_PUBLIC_BETA_PAYOUT_REQUESTS_LOCKED` | **No** (not listed for Production) | **Locked by unset default** (source); explicit var **not confirmed** on Vercel | **NOT_VERIFIED** | Same as sales — `isPublicBetaPayoutRequestsLocked()` defaults locked when unset |
| `STRIPE_SECRET_KEY` (Connect / live guard) | **Yes** (`Secret`, Production) | **NOT_VERIFIED** (must not be `sk_live_` for test-only Connect paths; cannot read) | **NOT_VERIFIED** | Name + scope; `assertStripeTestModeOnly` in repo blocks live keys when Connect runs |
| `STRIPE_WEBHOOK_SECRET` | **Yes** (`Secret`, Production) | **NOT_VERIFIED** | **NOT_VERIFIED** | Required with secret key for `isStripeLiveConfigured()` |

**Preview / Development:** Not used as substitute; all checks scoped to **Production** column in CLI output.

---

## 3. Phase 8W.23 cross-check (names only)

8W.23 (2026-12-15) listed on Production: ringtone, subscription, sponsor, founding locks — **consistent** with 8W.74 CLI names. 8W.23 did **not** list sales or payout lock vars; 8W.74 confirms they remain **absent** from Production env list.

---

## 4. Per-check PASS / FAIL / NOT_VERIFIED summary

| Check | Result |
|-------|--------|
| Subscription lock var on Production | **PASS** (exists, Production scope) |
| Subscription lock **value** locked | **NOT_VERIFIED** |
| Sales lock var on Production | **NOT_VERIFIED** (absent; default locked in code) |
| Ringtone lock var on Production | **PASS** (exists) |
| Ringtone lock **value** locked | **NOT_VERIFIED** |
| Sponsor lock var on Production | **PASS** (exists) |
| Sponsor lock **value** locked | **NOT_VERIFIED** |
| Payout lock var on Production | **NOT_VERIFIED** (absent; default locked in code) |
| Connect onboarding restrictions (code + secrets present) | **NOT_VERIFIED** (secret values) |
| Explicit unlock (`false`/`off`) observed | **PASS** (negative — no evidence of unlock) |

---

## 5. Gaps and owner follow-up (no config changes in this phase)

1. **Vercel dashboard** (Production → Environment Variables): for each `NEXT_PUBLIC_PUBLIC_BETA_*_LOCKED` entry, confirm value is `true` (or equivalent), **not** `false` / `off`. Do not paste values into tickets.
2. **Optional consistency:** add explicit Production entries for `NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED` and `NEXT_PUBLIC_PUBLIC_BETA_PAYOUT_REQUESTS_LOCKED` set to `true` (owner change — **out of scope** here).
3. **Stripe:** confirm `STRIPE_SECRET_KEY` is **test** (`sk_test_…`) on Production if Connect must remain non-live per `assertStripeTestModeOnly`.

---

## 6. Safety

No environment-variable edits, checkouts, payouts, database writes, migrations, commits, pushes, or deployments. Local WIP and untracked files preserved.