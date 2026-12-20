# Phase 10R.7 — Private media verifier reconciliation and commit boundary audit

**Audited (UTC):** 2026-12-17T00:10:00Z  
**Branch:** `fix/phase-10r-private-media-delivery` (no branch switch)  
**Expected HEAD:** `bd95912` (Phase 10R committed)  
**Working tree:** 10R.3–10R.6 + unrelated WIP; 10R.7 verifier/test/doc updates only in this phase.

**Boundary:** No commits, pushes, deploys, or Production/staging mutations. No live Stripe.

---

## 1. Verifier failure — root cause

### Failing assertion (before 10R.7)

`scripts/verify-marketplace-payment-webhook.mjs` contained:

```text
connect handler free of sponsor checkout branch
  → !headWebhook.includes("SPONSOR_CHECKOUT_FLOW") && headWebhook.includes("isConnectStatusSyncEvent")
```

It evaluated **`git show HEAD:lib/marketplace-stripe-webhook.ts`** (i.e. **`bd95912`**), not an obsolete pre-sponsor snapshot.

### Finding: **stale / incorrect expectation**

At **`bd95912`**, the marketplace webhook **already** imports `SPONSOR_CHECKOUT_FLOW`, defines `isSponsorFlowMetadata`, handles sponsor `charge.refunded` via `handleSponsorRefund`, and completes sponsor checkout via `completeSponsorPaymentFromStripeSession`. The assertion required HEAD to be **free** of sponsor wiring — that contradicts the committed baseline.

**Not a regression** from 10R.6 refund work. 10R.6 adds marketplace `revokeCompletedSalesPurchasesForStripeRefund` in the **non-sponsor** `charge.refunded` branch only; sponsor isolation remains structurally correct.

### 10R.7 verifier fix (behavior boundaries, not weakened)

Replaced the HEAD sponsor-absence check with **working-tree** structural checks:

| Check | Intent |
|-------|--------|
| Connect retry idempotency | `isConnectStatusSyncEvent` bypass on duplicate `sales_payment_events` |
| Sponsor before marketplace revoke | `isSponsorFlowMetadata` branch precedes `revokeCompletedSalesPurchasesForStripeRefund` |
| Sponsor refund slice | `handleSponsorRefund` only — no sales revoke/earnings helpers in sponsor slice |
| Sponsor checkout preserved | `completeSponsorPaymentFromStripeSession` + `SPONSOR_CHECKOUT_FLOW` |
| Connect vs refund isolation | Sales revoke appears only after Connect `payout.*` handlers |

Removed unused `execSync` / HEAD webhook read.

### Verifier status after 10R.7

**PASS** — `node scripts/verify-marketplace-payment-webhook.mjs` (24/24 checks).

---

## 2. Refund matching and idempotency

### Implementation (`lib/sales-refund-entitlement-sync.ts`)

| Property | Mechanism | Verdict |
|----------|-----------|---------|
| Payment-intent match | `payment_provider === 'stripe'` and `provider_payment_intent_id === charge.payment_intent`; all **completed** rows with that PI | **PASS** — primary path |
| Metadata fallback | Used when PI path empty; if PI present, meta rows must have **null/unbound** or **matching** `provider_payment_intent_id` | **PASS** — mismatch → `PURCHASE_PAYMENT_MISMATCH` (no revoke) |
| Ambiguous / unmatched | No completed rows → `ignored` / `no_matching_completed_purchases`; partial refund → `skipped` / `partial_refund` | **PASS** — fail-safe |
| Status transition | `UPDATE … status = 'refunded' WHERE status = 'completed'` only | **PASS** |
| Vault scope | `DELETE FROM download_vault WHERE purchase_id IN (revoked ids)` | **PASS** |
| Webhook replay | Second delivery: `revokedIds.length === 0` → `idempotent: true`; no status change | **PASS** |
| Checkout after refund | `completePendingSalesFromStripeSession`: no pending rows; if ids are **refunded** → `blockedRefunded: true`, no grant | **PASS** |
| Earnings reversal | `reverseCreatorEarningsForSource` skips when reversal row exists per creator (`reversal_of_source_id` + `is_reversal`) | **PASS** |

### Sponsor vs marketplace isolation (`lib/marketplace-stripe-webhook.ts`)

- Sponsor metadata on `charge.refunded` → `handleSponsorRefund` + sponsor idempotency; **early return** before dynamic import of sales refund sync.
- Marketplace path → `revokeCompletedSalesPurchasesForStripeRefund` + `reverseSalesEarningsForRefundedPurchases`.
- Ringtone/subscription flows unchanged (static tests in `sales-refund-entitlement-sync.test.mjs`).

### Tests added in 10R.7 (`lib/sales-refund-entitlement-sync.test.mjs`)

- `PURCHASE_PAYMENT_MISMATCH` code assertion  
- Metadata multi-id without PI  
- Meta + unbound PI row  
- **Pending** rows ignored  
- **Refunded** rows excluded from selection (replay shape)  
- Webhook sponsor slice structural assertions (mirrors verifier)

**Schema note:** Multiple completed purchases **sharing one PI** is supported (cart checkout); selection returns all PI-bound completed rows — intentional.

---

## 3. License document access after refund

### Flow

| Step | Component |
|------|-----------|
| Grant | `grantEntitlementsForCompletedPurchases` upserts `license_records` (beats) + `download_vault` |
| Revoke | Refund sync sets `purchase_history.refunded`, deletes **vault** rows only |
| List | `GET /api/licenses` — `license_records` by `user_id`, **no** `purchase_history.status` join |
| PDF | Client `downloadLicensePdf` (in `app/page.tsx`) — generated in-browser; vault UI uses `downloadVaultLicense` → `visibleLicenseRecords` or synthetic record from vault item |

### Gap (document only — no new revocation policy in 10R.7)

**A fully refunded buyer may still list `license_records` and generate a license PDF** while **`GET /api/sales/download`** and vault byte delivery deny access via `purchase_history.status !== 'completed'`.

- `license_records` has **no** `revoked` flag in schema (migrations `202606080003`).
- Refund path does **not** delete license rows (by design in [10R.5](./phase-10r5-consolidated-private-media-release-review.md) / [10R.6](./phase-10r6-marketplace-refund-entitlement-sync.md)).
- **Safe correction** would require schema/product policy (e.g. status column, join gate on API, or delete on refund) — **out of scope** for this audit.

**Bytes vs legal artifact:** Entitlement for **audio/files** is purchase-bound; **PDF listing** is a separate gap.

---

## 4. Consolidated verification results

| Suite | Command | Result |
|-------|---------|--------|
| Refund entitlement | `node lib/sales-refund-entitlement-sync.test.mjs` | **PASS** |
| Sales download entitlement | `node lib/sales-download-entitlement.test.mjs` | **PASS** |
| Vault URL normalization | `node lib/sales-vault-download-url.test.mjs` | **PASS** |
| Producer-beat private delivery | `node lib/producer-beat-private-delivery.test.mjs` | **PASS** |
| Private media bundle | `npm run verify:private-media-delivery` | **PASS** (6 tests) |
| Marketplace webhook | `node scripts/verify-marketplace-payment-webhook.mjs` | **PASS** |
| Sales license auth | `node scripts/verify-sales-license-auth.mjs` | **PASS** (live skipped) |
| Media download | `npm run verify:media-download` | **PASS** |
| TypeScript | `npx tsc --noEmit` | **PASS** |
| ESLint (10R-touched paths) | `npx eslint` on listed routes/libs/scripts | **PASS** (2 **warnings** in `app/api/producers/route.ts` — unused imports, pre-existing/WIP) |

No failures reported as passes.

---

## 5. File-by-file inventory (10R.3–10R.6 vs `bd95912`)

**Baseline:** `bd95912` = committed Phase 10R. **Delta below** = uncommitted 10R.3–10R.6 unless noted.

### 5.1 New files (untracked) — private media / sales download

| Path | Phase | Role |
|------|-------|------|
| `app/api/sales/download/route.ts` | 10R.4 | Purchase-bound byte delivery |
| `lib/catalog-audio-delivery-url.ts` | 10R.3 | Trusted `/api/audio` URLs |
| `lib/catalog-audio-download-client.ts` | 10R.3 | Authenticated download client |
| `lib/producer-beat-audio-metadata.ts` | 10R.3 | Beat ↔ song storage trust |
| `lib/song-audio-storage-download.ts` | 10R.4 | Shared storage download |
| `lib/sales-download-entitlement.ts` | 10R.4 | Purchase gate logic |
| `lib/sales-download-url.ts` | 10R.4 | API URL builder |
| `lib/sales-vault-download-url.ts` | 10R.5 | Vault URL remap |
| `lib/sales-refund-entitlement-sync.ts` | 10R.6 | Refund → status + vault |
| `lib/producer-beat-private-delivery.test.mjs` | 10R.3 | Tests |
| `lib/sales-download-entitlement.test.mjs` | 10R.4 | Tests |
| `lib/sales-vault-download-url.test.mjs` | 10R.5 | Tests |
| `lib/sales-refund-entitlement-sync.test.mjs` | 10R.6/10R.7 | Tests |

### 5.2 Modified — required for 10R.3–10R.6

| Path | Summary |
|------|---------|
| `app/api/audio/route.ts` | Playback-only; shared downloader; drops purchase byte bypass |
| `app/api/producers/route.ts` | Trusted beat audio from linked `songs` row |
| `app/api/sales/route.ts` | Server-side trusted `downloadUrl` / vault remap |
| `app/page.tsx` | **Mixed** — see §5.4 |
| `lib/marketplace-stripe-webhook.ts` | 10R.6 marketplace refund + earnings wrapper |
| `lib/sales-payment-fulfillment.ts` | `blockedRefunded` on checkout retry |
| `lib/sales-catalog.ts` | Sales download API URLs in catalog |
| `lib/private-media-delivery.test.mjs` | Extended assertions |
| `package.json` | **Mixed** — see §5.4 |
| `scripts/verify-marketplace-payment-webhook.mjs` | 10R.6 charge.refunded strings + 10R.7 boundary checks |
| `scripts/verify-sales-license-auth.mjs` | Sales download / vault static checks (10R.4/10R.5) |

### 5.3 Modified — **unrelated WIP** (exclude from 10R commit)

| Path |
|------|
| `.gitignore` |
| `app/api/launch/status/route.ts` |
| `lib/billing/providers/stripe-provider.ts` |
| `lib/billing/stripe-safety.ts` |
| `lib/billing/subscription-service.ts` |
| `lib/founding-access.ts` |
| `lib/legal-acceptance-service.ts` |
| `lib/ringtone-purchase.ts` |
| `lib/ringtone-stripe-checkout.ts` |
| `lib/sponsor-stripe-checkout.ts` |
| `lib/signup-account-activation.test.mjs` |
| `scripts/verify-public-beta-support.mjs` |

### 5.4 Mixed hunks — `app/page.tsx` and `package.json`

**`app/page.tsx`** (all hunks in `git diff bd95912` are **10R.3–10R.5 private-media / sales**):

| Hunk | Content |
|------|---------|
| Imports | `catalog-audio-delivery-url`, `catalog-audio-download-client`, `sales-download-url`, `sales-vault-download-url` |
| Normalizers | `normalizeSalesCartItem`, `normalizePurchaseHistoryItem`, `normalizeDownloadVaultItem` → `resolveTrustedVaultDownloadUrl` |
| `getMarketplaceDownloadUrl` | `buildSalesDownloadApiUrl` for song/beat/album |
| `openDownloadVaultItem` | Async authenticated download via sales URL |
| Beat playback | Synthetic song + `getAudioPlaybackUrl` (private beat path) |

**No unrelated billing/ringtone hunks** in current diff vs `bd95912`. Safe to include **whole file** in private-media commit *if* no other local edits exist outside this diff.

**`package.json`**:

| Hunk | Classification |
|------|----------------|
| `verify:private-media-delivery` adds producer/sales/vault/refund tests | **Required 10R** |
| `verify:public-beta-support` prepends redaction test | **Unrelated WIP** — **cannot split file without manual edit**; omit from 10R commit or stage only `verify:private-media-delivery` line via partial patch |

### 5.5 Audit docs (optional commit groups)

`docs/audits/phase-10r2-producer-beat-and-legacy-song-audit.md` through `phase-10r6-…`, this `phase-10r7-…`, plus master/parity updates.

---

## 6. Recommended narrow commit sequence (do not stage yet)

| # | Scope | Paths |
|---|--------|-------|
| **A** | Sales download + vault (10R.4–10R.5) | `app/api/sales/download/route.ts`, `lib/sales-download-*`, `lib/sales-vault-*`, `app/api/sales/route.ts` (download hunks), `scripts/verify-sales-license-auth.mjs` (download-related assertions), tests |
| **B** | Producer beat + audio route (10R.3) | `lib/catalog-*`, `lib/producer-beat-*`, `lib/song-audio-storage-download.ts`, `app/api/producers/route.ts`, `app/api/audio/route.ts`, `lib/sales-catalog.ts` (delivery URLs), `lib/private-media-delivery.test.mjs`, `lib/producer-beat-private-delivery.test.mjs` |
| **C** | Client surfaces | `app/page.tsx` (entire current diff vs `bd95912`) |
| **D** | Refund sync (10R.6) | `lib/sales-refund-entitlement-sync.ts`, `lib/marketplace-stripe-webhook.ts`, `lib/sales-payment-fulfillment.ts`, `lib/sales-refund-entitlement-sync.test.mjs`, `scripts/verify-marketplace-payment-webhook.mjs` |
| **E** | Tooling | `package.json` — **`verify:private-media-delivery` line only** (interactive patch; skip `verify:public-beta-support` change) |
| **F** | Audits | `docs/audits/phase-10r*.md`, master/parity if desired |

**Order:** B → A → C → D → E → F (dependencies: libs before routes before page; refund after download gate exists).

Alternative: **single commit** `10R.3–10R.6 private media + refund` with paths from A–E excluding unrelated §5.3.

---

## 7. Files changed in Phase 10R.7 only

| Path | Change |
|------|--------|
| `scripts/verify-marketplace-payment-webhook.mjs` | Replaced stale HEAD sponsor assertion; boundary checks |
| `lib/sales-refund-entitlement-sync.test.mjs` | Idempotency/mismatch/sponsor isolation cases |
| `docs/audits/phase-10r7-verifier-and-commit-boundary-audit.md` | This document |
| `docs/audits/public-beta-readiness-master-audit.md` | 10R.7 pointer |
| `docs/audits/staging-production-parity-audit.md` | 10R.7 verifier + commit note |

---

## 8. Remaining Production blockers

| Blocker | Notes |
|---------|--------|
| **Deploy** | Production app `32c1a6e`; **10R.3–10R.6 not deployed** |
| **Bucket privacy** | Still **public** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)); **10S** after deploy |
| **Live Stripe refund E2E** | TEST-mode `charge.refunded` on marketplace purchase **NOT_VERIFIED** |
| **`platform_errors` runtime** | [10N.1](./phase-10n1-platform-errors-production-verification-runbook.md) not executed |
| **License PDF after refund** | Product/schema gap — bytes revoked, PDF list may persist |
| **Unrelated WIP** | Must not ship with 10R commit without explicit review |

**Android / Google Play:** **on hold**.

---

## Safety attestation

10R.7: verifier/test/doc updates only. **No** staging, commits, pushes, merges, deployments, or database/Storage operations.