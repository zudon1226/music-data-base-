# Phase 10R.31 — Production owner verifier failures (M2 / L2)

**Repository:** `/home/music_data_base/mdb/music-data-base-clone/music-data-base-`  
**Branch:** `fix/phase-10r-private-media-delivery`  
**Method:** Read-only code, test, and documentation review. **No** authenticated Production requests, **no** tokens, **no** live mutations.

**Reported live failures (latest `verify:production-owner-readonly` with valid owner JWT):**

| ID | Probe | Expected | Observed |
|----|--------|----------|----------|
| **M2** | `GET /api/sales/download?itemType=song&itemId=00000000-0000-0000-0000-000000000001` | **401** or **403** | **503** |
| **L2** | `GET /api/licenses?userId=00000000-0000-4000-8000-000000000002` | **403** | **200** |

---

## 1. M2 — `/api/sales/download` returned 503

### Root cause

**Primary (application code):** The only **503** defined on the sales-download denial path before storage I/O is **`SALES_STORAGE_UNAVAILABLE`** in `authorizeSalesCatalogDownload`, when the `purchase_history` query errors and the error message is classified as a missing/unavailable table (`message.includes("purchase_history")` or `does not exist`). That branch runs **after** successful session auth and **instead of** the normal **403** `PURCHASE_REQUIRED` path from `evaluatePurchaseRowsForSalesDownload` (empty or non-matching purchase rows).

**Secondary (verifier assumption):** M2 only treats **401** and **403** as PASS (`lib/verify-production-owner-readonly.mjs`). Any **503** is recorded as FAIL even when it is **not** an authorization bypass (fail-closed on bytes, but not the status shape the verifier encodes).

**Tertiary (environmental):** If the JSON body is not `SALES_STORAGE_UNAVAILABLE`, an edge **503** from the hosting layer (timeout / upstream) is possible; that would be **environmental**, not an auth defect. Distinguish by response `code` on the next owner run (redacted verifier already surfaces `code=` for other probes).

**Not the cause:** `/api/sales/download/route.ts` does **not** return 503 for missing entitlement when `purchase_history` reads succeed — entitled denial is **403** with `PURCHASE_REQUIRED`, `PAYMENT_CONFIRMATION_REQUIRED`, or `ENTITLEMENT_REVOKED` (`lib/sales-download-entitlement.ts`). Storage fetch failures after a **granted** entitlement use **500** `AUDIO_FETCH_FAILED` (`lib/song-audio-storage-download.ts`), not 503.

### Real data exposure?

**No.** **503** on M2 means the handler did **not** stream audio bytes to the client. This is a **denial / degradation** outcome, not a successful download of another user’s media.

### Code paths

```
scripts/verify-production-owner-readonly.mjs  (M2: accept 401|403 only)
  → productionOwnerGet → Authorization: Bearer …
app/api/sales/download/route.ts GET
  → requireAuthenticatedSalesUser (lib/sales-auth.ts)
  → authorizeSalesCatalogDownload (lib/sales-download-entitlement.ts)
       → purchase_history SELECT → on classified DB error → 503 SALES_STORAGE_UNAVAILABLE
       → else evaluatePurchaseRowsForSalesDownload → 403 PURCHASE_REQUIRED (typical for NON_ENTITLED_ITEM_ID)
  → (only if entitlement ok) resolveSalesItemTrustedStoragePath → resolveSongAudioStorageDownload
```

**Verifier fixture:** `NON_ENTITLED_ITEM_ID = 00000000-0000-0000-0000-000000000001` (`lib/verify-production-owner-readonly.mjs`).

### Classification

| Lens | Verdict |
|------|---------|
| Security defect (IDOR / byte leak) | **No** |
| Verifier assumption | **Partially** — expects auth-style **401/403** only |
| App / env issue | **Possible** — misclassified or transient `purchase_history` read failure on the **scoped** download query while `GET /api/sales` inventory still **200** (same table, different query shape). Worth correlating Production logs `[api/sales/download]` / entitlement check without changing behavior yet |

### Minimal proposed fix (after review)

1. **Verifier (preferred first):** For M2, treat **403** with `PURCHASE_REQUIRED` (and other entitlement denial codes) as PASS; treat **503** with `SALES_STORAGE_UNAVAILABLE` as **`NOT_VERIFIED` (infrastructure)** rather than **FAIL (security)**; keep **200** without entitlement as **FAIL**.
2. **Optional app hardening:** Narrow `purchase_history` “missing table” detection in `authorizeSalesCatalogDownload` to match `isMissingSalesTable` in `app/api/sales/route.ts` (schema-cache / `does not exist` only), so unrelated DB errors surface as **500** `ENTITLEMENT_CHECK_FAILED` instead of **503** — only if log evidence shows misclassification.

### Regression tests (proposed, not implemented)

- **`lib/sales-download-entitlement.test.mjs`:** Assert `authorizeSalesCatalogDownload` (mocked Supabase) returns **403** `PURCHASE_REQUIRED` for authenticated user with **no rows**; assert classified missing-table error → **503** `SALES_STORAGE_UNAVAILABLE`.
- **`lib/verify-production-owner-readonly.test.mjs`:** Mock fetch for `NON_ENTITLED_ITEM_ID` download → **403** `PURCHASE_REQUIRED` → M2 **PASS**; **503** `SALES_STORAGE_UNAVAILABLE` → M2 **NOT_VERIFIED** (if policy adopted).

---

## 2. L2 — `/api/licenses?userId=…` returned 200

### Root cause

**Intentional admin impersonation, not a session-user IDOR for normal accounts.**

`GET /api/licenses` passes `claimedUserId` from `?userId=` into `requireAuthenticatedSalesUser` with **`allowAdminTarget: true`** (`app/api/licenses/route.ts`). When the authenticated actor satisfies `isAdminUserId` (platform owner via `isPlatformOwnerUserId`, `user_roles.admin`, or admin profile flags — `lib/admin-auth.ts`), a **claimed** `userId` that differs from the session user returns **`ok: true`** with **`userId: claimed`** (target), not 403 (`lib/sales-auth.ts` lines 40–50).

The handler then queries:

```ts
.eq("user_id", userId)  // userId from auth — target when admin
```

So **`200` is expected** for the **Production owner verifier session** (platform owner), not **`403`**.

**Verifier assumption:** L2 requires **`403`** only (`lib/verify-production-owner-readonly.mjs`), matching `scripts/verify-sales-license-auth.mjs` probe **8b** — both assume a **non-admin** session. That conflicts with running the read-only verifier as **platform owner**.

### Does HTTP 200 prove disclosure?

**No, not by itself.**

- For probe id `FOREIGN_USER_ID = 00000000-0000-4000-8000-000000000002`, a **200** with **`licenses: []`** means the server queried **that** user id and returned **no rows** — not the actor’s license inventory.
- **Disclosure** would be proven only if **`licenses[].userId`** (mapped field) **≠** the requested `userId` for any element, or if a **non-admin** user received **200** for another user’s id (true IDOR).

**Admin capability note:** Platform admins **can** read another user’s license list by design when passing `?userId=` — same pattern as `GET /api/sales?userId=` (`allowAdminTarget: true`). That is **privileged support behavior**, not accidental leakage for ordinary users.

### Code paths

```
lib/verify-production-owner-readonly.mjs  (L2: forgedLicPath + FOREIGN_USER_ID)
app/api/licenses/route.ts GET
  → requireAuthenticatedSalesUser(..., claimedUserId, { allowAdminTarget: true })
  → lib/sales-auth.ts → isAdminUserId → admin target branch
  → getSupabaseServerClient().from("license_records").eq("user_id", userId)
  → filterLicenseRowsForCompletedPurchaseEntitlement (lib/license-pdf-entitlement.ts)
  → jsonResponse({ licenses: … })
```

### Classification

| Lens | Verdict |
|------|---------|
| Security defect for normal users | **No** — mismatch → **403** when `!isAdminUserId` |
| Security defect for owner verifier | **No** — admin path is by design |
| Verifier assumption | **Yes** — **403** expectation is wrong for **platform-owner** actor |
| Environmental | **No** |

### Minimal proposed fix (after review)

**Do not weaken `requireAuthenticatedSalesUser` or remove `allowAdminTarget`.**

**Verifier-only (recommended):**

1. Split L2 into:
   - **L2a (non-admin cross-user):** Skip or **`NOT_VERIFIED`** when actor is detected as admin (e.g. optional metadata from a future read-only “whoami” probe, or explicit env `VERIFY_EXPECT_ADMIN_TARGET=true`).
   - **L2b (owner session):** On **200**, **PASS** iff `licenses` is empty **or** every mapped `userId` equals `FOREIGN_USER_ID` (constant-time length check only; do not log row contents).
2. Align **`scripts/verify-sales-license-auth.mjs`** probe 8b documentation: expect **403** for ordinary users; **200** allowed for admin with empty/target-scoped list.

### Regression tests (proposed, not implemented)

- **`lib/sales-auth` unit harness (new small test file):** Mock `isAdminUserId` true → `requireAuthenticatedSalesUser` with foreign `claimedUserId` → **ok**, `userId === claimed`. Mock false → **403**.
- **`lib/verify-production-owner-readonly.test.mjs`:** Mock licenses **200** `{ licenses: [] }` for forged `userId` → L2 **PASS** under admin-aware rule; mock **200** with `{ licenses: [{ userId: FOREIGN_USER_ID }] }` → PASS; mock **200** with wrong `userId` in body → **FAIL**.

---

## 3. Cross-reference: prior verifier mocks vs Production

| Check | Unit mock (`verify-production-owner-readonly.test.mjs`) | Production owner session |
|-------|-----------------------------------------------------------|---------------------------|
| M2 download deny | Always **403** | May be **503** if entitlement DB branch fires |
| L2 forged `userId` | Always **403** | **200** when actor is platform admin |

Mocks encode **non-admin** semantics; Production owner runs **as admin**.

---

## 4. Next safe actions (no implementation in 10R.31)

1. **Owner (optional, no token in chat):** On a single reruns, note M2 JSON **`code`** (`SALES_STORAGE_UNAVAILABLE` vs other) and L2 **`licenses.length`** plus whether any visible `userId` fields differ from `FOREIGN_USER_ID` (metadata only).
2. **Engineering (after approval):** Adjust verifier M2/L2 as above; add `sales-auth` + verifier regression tests; **do not** change Production auth rules to force **403** for admins.
3. **Do not** run `verify:production-owner-readonly` again in this phase; **do not** treat these two FAIL lines alone as blocking **10S** bucket privacy without separating verifier noise from auth policy.

---

## 5. Files touched by investigation (read-only)

| File | Role |
|------|------|
| `lib/verify-production-owner-readonly.mjs` | M2/L2 expectations, probe URLs |
| `lib/verify-production-owner-readonly.test.mjs` | Mock semantics drift |
| `app/api/sales/download/route.ts` | Download pipeline |
| `lib/sales-download-entitlement.ts` | **503** vs **403** entitlement |
| `lib/sales-auth.ts` | Admin target vs **403** |
| `lib/admin-auth.ts` | `isAdminUserId` / platform owner |
| `app/api/licenses/route.ts` | `allowAdminTarget`, query scope |
| `scripts/verify-sales-license-auth.mjs` | Same **403** assumption for 8b |

---

## 6. Resolution (10R.32)

Verifier corrections implemented per §1–2 without server changes: [phase-10r32-admin-aware-readonly-verifier.md](./phase-10r32-admin-aware-readonly-verifier.md).

---

*End of Phase 10R.31 — findings; verifier fix in 10R.32.*