# Phase 10R.6 — Marketplace refund entitlement synchronization

**Audited (UTC):** 2026-12-16T23:25:00Z  
**Branch:** `fix/phase-10r-private-media-delivery` @ **`bd95912`** + uncommitted 10R.3–10R.6  
**Boundary:** Code + local tests only. **No** Stripe API calls, refunds, DB writes, deploy, or commit.

---

## 1. Problem (10R.5)

`charge.refunded` on the marketplace webhook called `reverseCreatorEarningsForSource` only. **`purchase_history.status`** stayed **`completed`**, so **`GET /api/sales/download`** still granted bytes.

---

## 2. Authoritative Stripe → purchase relationship

| Link | Source | Trust |
|------|--------|-------|
| Checkout completion | `checkout.session.completed` + `metadata.flow=sales_pending_checkout` + `metadata.purchaseIds` | Sets `status=completed`, `provider_payment_intent_id`, `provider_checkout_session_id` |
| Refund event | `charge.refunded` **Charge** object: `payment_intent`, `amount`, `amount_refunded`, `refunded` | Server-side lookup |
| Primary match | `purchase_history.provider_payment_intent_id = charge.payment_intent` AND `payment_provider=stripe` AND `status=completed` | **Trusted** |
| Secondary match | `metadata.purchaseIds` / `purchaseId` on charge **only if** row is `completed` and PI matches when bound | **Trusted** when PI aligns |
| Client IDs | Never used alone without DB row validation | — |

**Multi-line checkout:** Multiple `purchase_history` rows may share one `provider_payment_intent_id`. **Full refund** revokes **all** completed rows on that intent.

---

## 3. Full vs partial refund

| Case | Behavior |
|------|----------|
| **Full refund** (`refunded=true` OR `amount_refunded >= amount`) | `status` → **`refunded`** for matched completed rows; `download_vault` rows with `purchase_id` removed |
| **Partial refund** | **No entitlement change** — schema has no per-line partial download state; **fail-safe skip** |

---

## 4. Idempotency

| Mechanism | Behavior |
|-----------|----------|
| Webhook | `sales_payment_events` unique on `provider_event_id` (unchanged) |
| Entitlement update | `.eq("status", "completed")` before `refunded` — second delivery **revoked: 0** (`idempotent: true`) |
| Earnings reversal | Existing per-source reversal rows (unchanged) |
| Checkout after refund | `completePendingSalesFromStripeSession` only updates **`pending`**; refunded ids return **`blockedRefunded`** if webhook retries completion metadata |

**Checkout cannot restore refunded entitlement:** completion never targets `refunded` rows.

---

## 5. Implementation

| File | Change |
|------|--------|
| `lib/sales-refund-entitlement-sync.ts` | **New** — resolve purchases, revoke entitlement, earnings helper |
| `lib/marketplace-stripe-webhook.ts` | `charge.refunded` (non-sponsor) calls entitlement sync + earnings |
| `lib/sales-payment-fulfillment.ts` | Block completion retry when ids already **`refunded`** |
| `lib/sales-refund-entitlement-sync.test.mjs` | **New** |
| `scripts/verify-marketplace-payment-webhook.mjs` | Static check |
| `package.json` | Verifier chain |

**Unchanged:** Ringtone checkout/refund paths, subscription webhooks, `GET /api/audio` playback, `evaluatePurchaseRowsForSalesDownload` rules.

---

## 6. Tests (local, mocked logic)

| Case | Result |
|------|--------|
| Full refund selects PI-matched purchases | **PASS** |
| Partial refund skipped | **PASS** |
| PI mismatch metadata | **PASS** (no revoke) |
| One PI does not revoke other PI row | **PASS** |
| Refunded denied by download evaluator | **PASS** |
| Completed still allowed | **PASS** |
| Webhook wiring | **PASS** (static) |
| `blockedRefunded` on fulfillment | **PASS** (static) |
| Ringtone path untouched | **PASS** (static) |

**Commands:** `sales-refund-entitlement-sync.test.mjs`, `verify:private-media-delivery`, `verify-marketplace-payment-webhook.mjs`, `verify-sales-license-auth.mjs`, `verify:media-download`, `tsc`, ESLint — **PASS** (this phase).

---

## 7. Schema limitations

- **No** `partially_refunded` per purchase line — partial Stripe refunds do not revoke download until full charge refund (documented policy).
- **`license_records`** not status-revoked — PDF may remain; **bytes** denied via `purchase_history`.
- **Live Stripe webhook E2E** — **NOT_VERIFIED** (no API calls this phase).

---

## 8. Release readiness

**Safe for narrow commit review** with 10R.3–10R.5 private-media files. Deploy + TEST-mode webhook probe recommended before Production sign-off on refund path.

**Android public release:** **on hold**.