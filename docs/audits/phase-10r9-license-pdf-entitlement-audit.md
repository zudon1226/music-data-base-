# Phase 10R.9 — License PDF entitlement audit and remediation design

**Audited (UTC):** 2026-12-17T02:30:00Z  
**Branch:** `fix/phase-10r-private-media-delivery` (baseline `bd95912` + 10R.3–10R.8 WIP)  
**Prior gap:** [10R.7](./phase-10r7-verifier-and-commit-boundary-audit.md) §7, [10R.8](./phase-10r8-final-commit-preparation-audit.md) §7

**Boundary:** Design and static tests only. **No** license behavior changes, migrations, or refund policy implementation in 10R.9.

---

## 1. Executive summary

| Asset | After full marketplace refund (today) |
|-------|--------------------------------------|
| Beat/audio bytes | **Denied** — `purchase_history.refunded`, vault removed, `/api/sales/download` gated |
| License PDF (UI) | **Often still available** — `license_records` retained; PDF built **in the browser** with no purchase-status check |

**Association:** Paid fulfillment sets `license_records.transaction_id = purchase_history.id` (UUID text). Schema has **no FK** and **no `revoked` flag**. Entitlement can be enforced **without a migration** for **full refunds** by joining/filtering on `transaction_id` + `purchase_history.status`, or by deleting license rows in the existing refund sync path.

---

## 2. End-to-end PDF access path

```mermaid
flowchart TD
  subgraph list
    A[User session] --> B["GET /api/licenses?userId="]
    B --> C[requireAuthenticatedSalesUser]
    C --> D[Service role SELECT license_records BY user_id]
    D --> E[JSON to client licenseRecords state]
  end
  subgraph pdf
    E --> F[License library UI / vault button]
    F --> G[downloadVaultLicense OR downloadLicensePdf]
    G --> H[Client PDF builder Blob + object URL]
    H --> I[Browser file download]
  end
  subgraph bytes
    J["GET /api/sales/download"] --> K[authorizeSalesCatalogDownload / purchase_history]
  end
```

| Step | File | Authorization | Purchase status |
|------|------|---------------|-------------------|
| List | `app/api/licenses/route.ts` `GET` | Session + `user_id` match | **Not checked** |
| Persist paid grant | `lib/sales-payment-fulfillment.ts` `grantEntitlementsForCompletedPurchases` | Service role on checkout complete | Only `completed` rows granted |
| Persist free grant | `app/api/licenses/route.ts` `POST` | Session; paid blocked | N/A (`transaction_id` = `free-{uuid}`) |
| PDF generation | `app/page.tsx` `downloadLicensePdf` | **None** (uses in-memory `LicenseRecord`) | **Not checked** |
| Vault license button | `app/page.tsx` `downloadVaultLicense` | Uses API record **or** synthesizes from vault + catalog | **Not checked** if synthetic |
| Audio file | `app/api/sales/download/route.ts` | `lib/sales-download-entitlement.ts` | **`completed` only** |
| Refund | `lib/sales-refund-entitlement-sync.ts` | Webhook | Vault + `purchase_history`; **not** `license_records` |

**Storage:** PDFs are **not** stored in Supabase Storage. `pdf_file_name` is a download label only. Content is **generated on demand** in the client (~34 lines of PDF syntax).

**RLS:** `license_records` — authenticated `SELECT` where `auth.uid() = user_id` (migration `202606080003`). Direct PostgREST reads return own rows regardless of refund. API route uses **service role** server client (bypasses RLS for read) but does not elevate entitlement beyond `user_id`.

---

## 3. Purchase association reliability

| Link | Mechanism | Reliable for paid beats? |
|------|-----------|---------------------------|
| `license_records.transaction_id` | Set to `purchase.id` on fulfillment upsert | **Yes** for rows created by `grantEntitlementsForCompletedPurchases` |
| `license_records.id` | May equal `purchase.license_id` when preset | Same purchase lifecycle; not used for refund join today |
| `download_vault.purchase_id` | FK to `purchase_history` | **Yes** — removed on refund |
| Unique key | `(user_id, beat_id, license_type)` | One row per beat license tier; **re-checkout upsert overwrites** `transaction_id` when new purchase completes |

**Not purchase-bound:** `transaction_id` prefix `free-` (free beat POST). **Legacy/empty** `transaction_id` → **cannot** infer purchase status (policy: treat as non-revocable via purchase join unless ops clean up).

**Songs/albums:** No `license_records` grant in fulfillment (beats only). No beat-license PDF path for song-only purchases.

---

## 4. Schema support for entitlement check (no new columns required)

Existing tables support a **server-side** check for paid rows:

```text
license_records.transaction_id  -- text, often UUID of purchase_history.id
purchase_history.id             -- uuid
purchase_history.status           -- 'pending' | 'completed' | 'refunded' (see 202606080004 + 202608110001)
purchase_history.user_id          -- must match license_records.user_id
```

**Safe rule (full refund only):** For each license where `transaction_id` is a UUID:

- Load `purchase_history` row by `id = transaction_id` and `user_id` match.
- Expose PDF/list only if `status === 'completed'`.
- If `status === 'refunded'` → withhold list entry and block PDF export.

**No migration required** for that join. Optional future: `purchase_id uuid REFERENCES purchase_history(id)` + index for clarity (out of scope for narrowest fix).

---

## 5. Bypass and leakage vectors

| Vector | Risk |
|--------|------|
| `downloadLicensePdf` after API list | Refunded row still listed until GET filters |
| Cached `licenseRecords` / local merge | Stale PDF after refund until reload |
| `downloadVaultLicense` **synthetic** branch | Builds PDF from vault fields + `producerBeats` **without** `license_records` or purchase check |
| RLS-only client Supabase read | User could still read own `license_records` row if used outside API (same data as today GET) |
| Public URL | **None** for PDF — no server PDF URL |

---

## 6. Narrowest safe remediation design (recommended phases)

### Phase A — Align with existing full refund (10R.6 scope)

**Where:** `lib/sales-refund-entitlement-sync.ts` (after vault delete).

**Action:** Service-role delete `license_records` where `user_id` in affected buyers and `transaction_id` IN revoked `purchaseIds` (string match on UUID).

| Pros | Cons |
|------|------|
| Mirrors vault revocation; no schema change | Does not stop synthetic vault PDF while vault item cached client-side |
| Scoped to webhook-matched purchase IDs | Rows with empty/wrong `transaction_id` remain |

### Phase B — API list gate

**Where:** `app/api/licenses/route.ts` `GET`.

**Action:** After load, drop or mark rows whose `transaction_id` is UUID and linked `purchase_history.status !== 'completed'` (same user).

| Pros | Cons |
|------|------|
| Fixes library UI on reload | Client cache until refresh |
| Free `free-*` rows unchanged | |

### Phase C — Client hardening (10R client commit follow-up)

**Where:** `app/page.tsx`.

**Action:**

- Remove or restrict **synthetic** `downloadVaultLicense` fallback when `priceCents > 0` or when no `completed` purchase in `visiblePurchaseHistory`.
- Prefer server-confirmed record only for paid beats.

Optional later: `GET /api/licenses/{id}/pdf` with same entitlement helper as download route (single server gate for bytes).

---

## 7. Unresolved policy (do not implement blindly)

| Topic | Status |
|-------|--------|
| **Partial refunds** | 10R.6 skips entitlement revoke — **no license rule defined** |
| **Multiple purchases / same beat license** | Unique constraint collapses to one row; only latest `transaction_id` kept |
| **Exclusive re-license after refund** | Product/legal — not inferred from schema |
| **Historical rows missing `transaction_id`** | Keep visible vs hide — **ops decision** |
| **Free beat licenses** | Should remain downloadable — use `free-` prefix exclusion |
| **Legal retention** | Whether revoked buyers may retain PDF copies offline — **legal**, not technical |

---

## 8. Proposed implementation files (future PR — not applied in 10R.9)

| File | Change |
|------|--------|
| `lib/license-pdf-entitlement.ts` *(new)* | Pure: `isPurchaseBoundTransactionId`, `filterLicenseRowsByPurchaseStatus` |
| `lib/sales-refund-entitlement-sync.ts` | Delete license rows by `transaction_id` ∈ revoked ids |
| `app/api/licenses/route.ts` | Filter GET response using purchase join |
| `app/page.tsx` | Tighten `downloadVaultLicense` synthetic path |
| `lib/sales-refund-entitlement-sync.test.mjs` | Extend when Phase A ships |
| `scripts/verify-sales-license-auth.mjs` | Static asserts for GET filter + refund license delete |

**No migration** required for Phase A+B.

---

## 9. Verification (10R.9)

| Check | Result |
|-------|--------|
| `node lib/license-pdf-entitlement-static.test.mjs` | **PASS** |
| `npx tsc --noEmit` | **PASS** |
| `npm run verify:private-media-delivery` | **Not required** (no delivery code change); optional **PASS** if run |

---

## 10. Production impact (unchanged until remediation ships)

Refunded buyers on deployed SHA may still download a **client-generated** license PDF while audio download is denied. **Blocker for parity with byte entitlement** — track behind 10R commit + deploy of Phases A–C.

---

## Safety attestation

Audit and static tests only. License behavior **unchanged**. Unrelated WIP preserved.