# Phase 9G — Production Connect status (read-only verification)

**Verified (UTC):** 2026-12-16T06:15:00Z  
**Production:** https://www.digitalmusicdatabase.com  
**Release SHA (reference):** `f2244cdf15347b8d9955715f9ca2cdecbb63ab7c`  
**Worktree:** `music-data-base--phase8w79-fe26aa8-isolated`

**Legend:** **PASS** | **FAIL** | **NOT_VERIFIED**

**Boundaries:** `GET /api/connect/status` only. No POST onboard/refresh/payout, no env edits, migrations, commits, pushes, or deployments. No Stripe account IDs, tokens, cookies, or secret values in this report.

---

## Executive summary

| Objective | Verdict |
|-----------|---------|
| Prove `GET /api/connect/status` has no Stripe account create/link/transfer/payout side effects on **Production (live keys)** | **PASS** (static analysis) |
| Owner-authenticated **Production** `GET` after read-only proof | **PASS** (HTTP **200**, safe fields only) |
| Connect onboard / refresh / sync-with-write on live | **NOT_VERIFIED** (not exercised; onboard/refresh still prohibited) |

---

## 1. Route and call chain

**Entry:** `app/api/connect/status/route.ts` — **`GET` only** (no `POST` handler).

```
GET /api/connect/status?userId=&creatorType=
  ├─ requireMatchingUserId(request, …, userId)     [lib/request-auth.ts — JWT verify only]
  ├─ requireCreatorAudienceAccess(userId, type)    [lib/resolved-account-role.ts — profile/role SELECT]
  ├─ getConnectOnboardingStatus(userId, type)      [lib/stripe-connect.ts]
  ├─ getCreatorAvailableBalanceCents(…)              [lib/creator-balance.ts — SELECT earnings_events, payouts]
  └─ evaluateWithdrawalEligibility(…)                [lib/creator-withdrawal-eligibility.ts]
        ├─ getCreatorBillingAccessForUser → getUserSubscription [SELECT subscriptions]
        ├─ getConnectOnboardingStatus (second call — same logic as above)
        └─ getCreatorAvailableBalanceCents (second SELECT pass)
```

**Not invoked by this route:** `createConnectOnboardingLink`, `ensureStripeConnectAccount`, `stripeFormPost("accounts"|"account_links")`, `applyConnectAccountWebhook`, payout routes, or any `POST` handler under `app/api/connect/`.

---

## 2. Read-only proof (static)

### 2.1 Auth and gates

| Step | I/O | Mutations |
|------|-----|-----------|
| `requireMatchingUserId` | Supabase Auth token validation | None |
| `requireCreatorAudienceAccess` | `profiles` / `user_roles` reads via `loadResolvedAccountCapabilities` | None |

### 2.2 `getConnectOnboardingStatus`

| Branch | Behavior on Production (live `STRIPE_SECRET_KEY`) |
|--------|---------------------------------------------------|
| No `creator_payment_profiles` row or no `stripe_connect_account_id` | `getCreatorPaymentProfile` **SELECT** only; returns cached/null profile | **No Stripe HTTP; no DB write** |
| Row has `stripe_connect_account_id` + `isStripeLiveConfigured()` | Calls `syncConnectAccountFromStripe` inside `try/catch` | See below |

### 2.3 `syncConnectAccountFromStripe` (only optional mutator in chain)

```64:92:lib/stripe-connect.ts
export async function syncConnectAccountFromStripe(input: { … }) {
    assertStripeTestModeOnly("Stripe Connect account sync");
    …
    const account = await stripeFormGet(`accounts/${input.stripeAccountId}`);
    …
    await supabase.from("creator_payment_profiles").upsert(…);
}
```

| Guard | Effect on Production |
|-------|----------------------|
| `assertStripeTestModeOnly` (`lib/billing/stripe-safety.ts`) | **Throws** when `STRIPE_SECRET_KEY` is `sk_live_` / `rk_live_` — **before** `stripeFormGet` or `upsert` |
| `catch` in `getConnectOnboardingStatus` | Swallows error → returns **cached** profile from initial **SELECT** |

**Conclusion for Production live deployment:** Status `GET` does **not** create or refresh Stripe accounts, **does not** create account links, **does not** transfer or payout, and **does not** upsert `creator_payment_profiles` (sync never reaches Stripe or DB write).

**Hypothetical non-Production caveat (documented, not probed here):** If a deployment used **test** keys and a stored Connect account id, sync would perform **Stripe GET** + **DB upsert**. That is **not** the Production posture described in [8W.76](./phase-8w76-live-stripe-beta-isolation-audit.md) and [9F](./phase-9f-ringtone-closure-connect-safety-preparation.md).

### 2.4 Balance and eligibility

| Function | Operations |
|----------|------------|
| `getCreatorAvailableBalanceCents` | **SELECT** `earnings_events`, **SELECT** `payouts` — aggregate only |
| `evaluateWithdrawalEligibility` | Read-only composition; **does not** insert payout rows or call Stripe |

**Route response fields:** `connect`, `balance`, `withdrawalPreview` — all derived from reads / in-memory evaluation.

---

## 3. Production HTTP verification

**Method:** Owner browser session already on `www.digitalmusicdatabase.com` (`serverProjectRef` `aehuszoadgqtbkxsliyy`). Same-origin `fetch` with session Bearer — **GET only**; response redacted in-page (no account ids, no tokens logged).

**Identity gate (pre-probe):**

| Field | Value |
|-------|--------|
| `serverProjectRef` | `aehuszoadgqtbkxsliyy` |
| `mode` | `production` |
| `deploymentTier` | `production` |

**Account:** owner `userId` prefix `33564e29` (full UUID not recorded).

### 3.1 `GET /api/connect/status` — `creatorType=artist`

| Field | Value |
|-------|--------|
| HTTP | **200** |
| `ok` | `true` |
| `connect.connectConfigured` | `true` |
| `connect.onboardingComplete` | `false` |
| `connect.payoutsEnabled` | `false` |
| `connect.detailsSubmitted` | `false` |
| `connect.profile` | `null` (no stored payment profile surfaced) |
| `balance.availableCents` | `0` |
| `balance.currency` | `USD` |
| `withdrawalPreview.subscriptionCurrent` | `false` |
| `withdrawalPreview.connectComplete` | `false` |
| `withdrawalPreview.payoutsEnabled` | `false` |
| `withdrawalPreview.availableBalanceCents` | `0` |

### 3.2 `GET /api/connect/status` — `creatorType=producer`

Same as artist probe: HTTP **200**, `ok: true`, Connect not complete, zero balance, `profile: null`.

**Classification:** **PASS** — authenticated read succeeds; fields are consistent with “Connect configured at platform level, owner not onboarded / no cached profile row.”

**Local CLI probe:** **NOT_RUN** — operator `.env.local` targets **staging** Supabase; Production session probe used instead (equivalent to [8W.85](./phase-8w85-owner-authenticated-production-beta-lock-verification.md) browser method).

---

## 4. Prohibited routes (not called)

| Route | Status |
|-------|--------|
| `POST /api/connect/onboard` | **Not called** |
| `GET /api/connect/refresh` | **Not called** |
| `POST /api/payouts` | **Not called** |

---

## 5. Remaining Connect risks

| Risk | Classification | Notes |
|------|----------------|-------|
| Owner **POST onboard** / **GET refresh** on Production | **NOT_VERIFIED** | Would invoke `ensureStripeConnectAccount` / `account_links`; blocked by `assertStripeTestModeOnly` on live keys in code — not live-probed in 9G |
| Connect sync **DB upsert** on test-key deployments | **NOT_APPLICABLE** to Production live | Would only run if live-key guard removed or test keys used |
| Marketplace webhook Connect sync | **PASS** (code, 8W.76) | Ingest-only; separate from status GET |
| Payout **POST** while beta locked | **PASS** (8W.85) | `PAYOUT_REQUESTS_LOCKED` |
| Owner lacks stored Connect profile | Informational | Status GET returned `profile: null` — UI may still offer onboard CTA; **do not** use onboard routes without test-mode authorization |

---

## 6. Tests and evidence

| Evidence | Result |
|----------|--------|
| Static call-chain review @ `f2244cd` tree | **PASS** |
| Production identity + owner `GET` status (artist + producer) | **PASS** |
| `lib/public-beta-ringtone-owner-lock.test.mjs` / Connect POST probes | **Not in scope** (9F) |

---

## 7. Overall verdict

| Area | Verdict |
|------|---------|
| Read-only safety proof | **PASS** |
| Production owner `GET /api/connect/status` | **PASS** |
| Connect onboard/refresh E2E | **NOT_VERIFIED** (unchanged) |

---

## 8. Master audit touchpoint

§9 **Owner-authenticated Connect status read (GET)** elevated to **PASS** with this report. **Onboard/refresh** and **Production Connect onboarding with live Stripe** remain **NOT_VERIFIED**.