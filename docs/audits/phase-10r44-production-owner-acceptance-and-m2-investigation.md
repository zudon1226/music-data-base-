# Phase 10R.44 — Production owner acceptance (Run C) and M2 investigation

**Repository:** `<repo>`  
**Production deploy SHA:** `e541e7eb5f447c53bd8a9de50484bb807ae616c0`  
**Handoff method:** `npm run verify:production-owner-acceptance` (`scripts/run-production-owner-acceptance-browser-handoff.mjs`)  
**Boundary:** No purchases, refunds, Storage/bucket changes, or Production mutations in this phase.

---

## 1. Executive verdict

| Gate | Result |
|------|--------|
| **Owner read-only acceptance** | **PASS** — `PRODUCTION_OWNER_READONLY_FAILS=0`, exit **0** |
| **Security (entitlement / IDOR)** | **No FAIL rows** — no leaked download stream on M2 probe |
| **Coverage gaps** | **3 × NOT_VERIFIED** (expected without purchase/refund fixtures and under M2 infra code) |

---

## 2. Probe matrix (live Production, owner-authenticated)

| ID | Endpoint / scope | Result | Notes |
|----|------------------|--------|--------|
| **P1** | `GET /api/launch/supabase-server-identity` | **PASS** | Production ref `aehuszoadgqtbkxsliyy` |
| **A1** | `GET /api/audio` (catalog song) | **PASS** | Audio stream |
| **A2** | `GET /api/audio` (non-entitled song id) | **PASS** | 404 denied |
| **B1** | `GET /api/producers` | **PASS** | `beats=0` |
| **M0** | `GET /api/sales` | **PASS** | Inventory aggregates; no completed/refunded purchases |
| **M1** | `GET /api/sales/download` (entitled) | **NOT_VERIFIED** | No completed song/beat purchase in owner inventory |
| **M2** | `GET /api/sales/download` (non-entitled fixture id) | **NOT_VERIFIED** | HTTP **503**, JSON `code=SALES_STORAGE_UNAVAILABLE` |
| **R1** | Refund ↔ license correlation | **NOT_VERIFIED** | No refunded purchases in inventory |
| **L1** | `GET /api/licenses` | **PASS** | Owner license summary |
| **L2** | `GET /api/licenses?userId=FOREIGN_USER_ID` | **PASS** | Admin-scoped or cross-user deny per [10R.32](./phase-10r32-admin-aware-readonly-verifier.md) |
| **A3** | Policy note | **PASS** | Private delivery path |

**Summaries:** `PRODUCTION_OWNER_READONLY_FAILS=0`, `PRODUCTION_OWNER_READONLY_NOT_VERIFIED=3`.

---

## 3. Limitations (unchanged, explicit)

| Area | Still unproven on this run |
|------|----------------------------|
| **M1** | Entitled marketplace download after a **completed** purchase |
| **M2** | Stable **403** `PURCHASE_REQUIRED` denial when `purchase_history` read succeeds (see §4) |
| **R1** | Refund rows → license visibility correlation |
| **B1** | Producer beat private playback (`beats=0`) |
| **Video** | Not in owner readonly matrix |
| **Checkout / POST** | Out of scope by design |

---

## 4. M2 investigation — `503 SALES_STORAGE_UNAVAILABLE`

### 4.1 What M2 exercises

- **Request:** `GET /api/sales/download?itemType=song&itemId=00000000-0000-0000-0000-000000000001` (`NON_ENTITLED_ITEM_ID`)
- **Auth:** Valid owner Bearer (passed sales/licenses gates on same run)

### 4.2 Code path (before any song bucket I/O)

```
app/api/sales/download/route.ts GET
  → requireAuthenticatedSalesUser
  → authorizeSalesCatalogDownload (lib/sales-download-entitlement.ts)
       → SELECT purchase_history (scoped by user_id, item_id, item_type)
       → on Supabase error with message containing "purchase_history" OR "does not exist"
            → 503 { code: "SALES_STORAGE_UNAVAILABLE" }
       → on success with zero rows
            → 403 { code: "PURCHASE_REQUIRED" }   ← typical expected M2 PASS
  → (only if entitled) resolveSalesItemTrustedStoragePath → resolveSongAudioStorageDownload
```

**Important:** The code name `SALES_STORAGE_UNAVAILABLE` refers to **purchase record storage / availability** (`purchase_history` query failure), **not** private **object Storage** bucket policy for `songs`/`videos`. Bucket privacy and signed URL fetch run **only after** entitlement grants.

### 4.3 Classification for this acceptance run

| Hypothesis | Verdict |
|------------|---------|
| Authorization bypass / byte leak | **Ruled out** — 503 JSON, no audio stream |
| Wrong verifier bucket interpretation | **N/A** — verifier maps this code to **NOT_VERIFIED** ([10R.32](./phase-10r32-admin-aware-readonly-verifier.md)) |
| **purchase_history read failure** (classified) | **Most likely** — matches app-defined 503 body |
| Missing `purchase_history` table | **Unlikely** on Production — launch/M0 use same ecosystem; M0 **PASS** same session |
| Generic Vercel 503 without app `code` | **Ruled out** — body included `SALES_STORAGE_UNAVAILABLE` |
| Songs bucket misconfiguration | **Unlikely on M2** — entitlement step failed before `resolveSalesItemTrustedStoragePath` |

### 4.4 Correlation note (M0 PASS vs M2 503)

`GET /api/sales` and M2 both touch marketplace entitlement data, but **different handlers and queries**. M0 **PASS** does not guarantee the **scoped** `purchase_history` SELECT inside `authorizeSalesCatalogDownload` succeeds on every request. Prior owner runs showed M2 **PASS** (`403 PURCHASE_REQUIRED`) on the same fixture — consistent with **intermittent or query-shape-specific** read errors, not a steady auth defect.

### 4.5 Recommended follow-up (read-only / logs; no Production data changes)

1. Correlate Production logs for `[api/sales/download]` / Supabase error text when M2 returns 503 (no PII).
2. If errors are misclassified generic DB failures, consider narrowing the `purchase_history` / `does not exist` detector to align with `app/api/sales/route.ts` `isMissingSalesTable` (**app change — separate PR**).
3. Re-run owner acceptance; target M2 **PASS** (`403`) when infra stable; **NOT_VERIFIED** remains acceptable per policy.

### 4.6 NOT_VERIFIED vs PASS vs FAIL (M2)

| Response | Verifier result | Exit impact |
|----------|-----------------|-------------|
| 401 / 403 entitlement codes | **PASS** | — |
| 503 + `SALES_STORAGE_UNAVAILABLE` | **NOT_VERIFIED** | Does **not** fail run |
| 200 audio/octet stream | **FAIL** | Fails run |
| Other 503 / 500 codes | **FAIL** | Fails run |

---

## 5. Local verification (this phase)

```bash
node lib/verify-production-owner-readonly.test.mjs
node lib/sales-download-entitlement.test.mjs
npx eslint lib/verify-production-owner-readonly.mjs lib/verify-production-owner-readonly.test.mjs lib/sales-download-entitlement.test.mjs
```

---

## 6. Next milestone

- **10S / bucket-privacy** and entitled-download **M1** proof remain gated on owner fixtures or controlled non-Production evidence.
- Optional: Production log review for M2 `purchase_history` errors before any entitlement-classifier code change.

---

*End of Phase 10R.44.*