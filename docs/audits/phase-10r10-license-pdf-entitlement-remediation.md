# Phase 10R.10 — License PDF entitlement remediation (code)

**Implemented (UTC):** 2026-12-17  
**Design source:** [10R.9](./phase-10r9-license-pdf-entitlement-audit.md) Phases A–C (narrow scope)  
**Branch:** `fix/phase-10r-private-media-delivery` (uncommitted WIP with 10R.3–10R.9)

**Boundary:** Code and tests only. No migrations, Storage writes, live Stripe/Production probes, or deploy.

---

## 1. What changed

| Area | Change |
|------|--------|
| **Entitlement** | `lib/license-pdf-entitlement.ts` — free `free-*` rows; paid UUID `transaction_id` must map to same-user `purchase_history` with `status = completed`; ambiguous/malformed paid IDs and lookup errors **fail closed** |
| **Refund sync** | `lib/sales-refund-entitlement-sync.ts` — on **full** refund under existing 10R.6 rules, delete `license_records` where `transaction_id = purchase.id` for revoked purchases only; `licensesRemoved` in result |
| **API** | `app/api/licenses/route.ts` `GET` — entitlement filter before JSON mapping |
| **Client** | `app/page.tsx` — `downloadVaultLicense` / `createBeatLicense` block paid synthetic PDF; `downloadLicensePdf` re-fetches entitled paid rows; `reloadLicenseRecordsFromApi` replaces per-user rows from filtered GET |

---

## 2. Out of scope (documented, not implemented)

- Partial refunds — no license revocation (unchanged 10R.6 skip).
- Offline/cached PDF files already downloaded — no retention policy in code.
- Legacy paid rows with empty or non-UUID `transaction_id` — withheld from GET list (fail closed).
- No Storage-hosted PDF pipeline; client generation remains for **entitled** records only.

---

## 3. Verification (local)

| Command | Expected |
|---------|----------|
| `npm run verify:private-media-delivery` | PASS (includes license PDF tests) |
| `node scripts/verify-marketplace-payment-webhook.mjs` | PASS |
| `node scripts/verify-sales-license-auth.mjs` | PASS (live optional) |
| `npx tsc --noEmit` | PASS |
| ESLint on touched `lib/license-pdf-entitlement.ts`, `lib/sales-refund-entitlement-sync.ts`, `app/api/licenses/route.ts` | PASS |

---

## 4. Remaining risks

| Risk | Mitigation / next step |
|------|------------------------|
| Stale client `licenseRecords` until reload | Paid vault path triggers `reloadLicenseRecordsFromApi`; user may need navigation refresh |
| Rows already exported as PDF before refund | Product/legal decision — not enforced in 10R.10 |
| Production not deployed | Ship with 10R bundle commit; verify GET `/api/licenses` + refund webhook on Production after deploy |

---

## 5. Next safe action

Commit 10R.10 **with** the agreed 10R private-media bundle (or a dedicated follow-up commit on the same branch), run Production acceptance for refunded-buyer license list + vault license button after deploy.