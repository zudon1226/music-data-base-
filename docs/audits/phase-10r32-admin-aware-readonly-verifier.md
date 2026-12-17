# Phase 10R.32 — Admin-aware read-only verifier corrections

**Repository:** `/home/music_data_base/mdb/music-data-base-clone/music-data-base-`  
**Branch:** `fix/phase-10r-private-media-delivery`  
**Source of truth:** [phase-10r31-production-owner-verifier-failures.md](./phase-10r31-production-owner-verifier-failures.md)  
**Boundary:** Local verifier + tests only. **No** Production HTTP, **no** server auth changes.

---

## Changes

| Area | Behavior (10R.32) |
|------|-------------------|
| **M2** | **PASS:** `401`; `403` with `PURCHASE_REQUIRED`, `PAYMENT_CONFIRMATION_REQUIRED`, `ENTITLEMENT_REVOKED`, `UNAUTHORIZED`, or empty code. **NOT_VERIFIED:** `503` + `SALES_STORAGE_UNAVAILABLE`. **FAIL:** `200` audio/octet stream, other statuses/codes (incl. unexpected `403` code, generic `503`). |
| **L2** | **PASS:** `403` (non-admin cross-user deny); **`200`** when `licenses` missing rows or every `userId` / `user_id` equals `FOREIGN_USER_ID`. **FAIL:** `200` with any row for another user; malformed body; `401`; other statuses. |

Pure helpers (unit-tested, no I/O):

- `assessM2NonEntitledSalesDownloadProbe`
- `assessL2CrossUserLicensesProbe`
- `readLicenseRowUserId`
- `looksLikeSalesDownloadStream`

---

## Exit code

Unchanged: **`exitCode = 1`** only when at least one row is **`FAIL`**. **`NOT_VERIFIED`** rows (e.g. M2 infrastructure) do **not** fail the run.

---

## Limitations (unchanged / explicit)

| ID | Still NOT_VERIFIED when |
|----|-------------------------|
| **M1** | Owner has no completed song/beat purchase to probe entitled download |
| **M2** | `purchase_history` read classified as `SALES_STORAGE_UNAVAILABLE` (infra; re-run or check DB/logs) |
| **R1** | Refund ↔ license correlation without logging purchase ids |
| **B1** | Production beats inventory for playback matrix |
| **P0** | Missing `VERIFY_*` env |

**L2** does not prove absence of **admin** read capability — it proves the **response body** is scoped to the requested `userId` (or empty). Platform owner **may** receive **200** for foreign `?userId=` by design (`allowAdminTarget`).

---

## Verification (local)

```bash
node lib/verify-production-owner-readonly.test.mjs
npx eslint lib/verify-production-owner-readonly.mjs lib/verify-production-owner-readonly.test.mjs
```

Do **not** run `scripts/verify-production-owner-readonly.mjs` against Production until owner authorizes.

---

*End of Phase 10R.32.*