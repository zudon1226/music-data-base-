# Phase 10S.3 — Authorized staging M1 entitlement test

**Staging Supabase:** `jzlegcbotqfzevtczwhx` only  
**Production:** not used  
**Prior plan:** [phase-10s2](./phase-10s2-staging-private-media-validation.md) §5  
**Executed:** 2026-12-17  
**Boundary:** Disposable `@probe.local` account + single `purchase_history` row; HTTP ST-4/ST-5 on localhost `@3010` (`preview-staging` identity); scoped cleanup. No Stripe, no `verify-sales-license-auth.mjs`, no bucket/policy/migration changes, no commit/deploy.

---

## 1. Preflight

| Check | Result |
|-------|--------|
| Env host ref | `NEXT_PUBLIC_SUPABASE_URL` contains **`jzlegcbotqfzevtczwhx`** only (not `aehuszoadgqtbkxsliyy`) |
| App server identity | `GET /api/launch/supabase-server-identity` → `serverProjectRef=jzlegcbotqfzevtczwhx`, `mode=preview-staging` |
| Target song | `6a8d025f-2ea1-418b-982c-77e0685a396a` (staging catalog; `storage_path` present per 10S.2) |

---

## 2. Disposable account (A1)

| Item | Value |
|------|--------|
| Email pattern | `mdb-m1-entitlement-<unix-ms>@probe.local` (unique per run) |
| Creation | Auth Admin API (`email_confirm: true`) |
| **Not** used | Real owner, creator, or customer accounts |

### 2.1 App-access bootstrap (staging API gate)

`/api/sales/download` is behind `evaluateFoundingApiAccess` ([`lib/founding-api-access-server.ts`](../lib/founding-api-access-server.ts)). A user with **no** `profiles` row receives **403** with the listener waitlist message (not an entitlement result).

For this probe only, a minimal **listener** `profiles` row was inserted (`account_type: listener`, `is_admin: false`) so entitlement logic could run. This is **not** a founding invite, Stripe purchase, or Production privilege.

**First attempt (aborted):** user + fixture created without profile → ST-4/ST-5 both **403** (waitlist / no `PURCHASE_REQUIRED`). Fixture and user were **deleted** in `finally` (`purchase_history` **0**, auth user **404**).

---

## 3. M1 fixture (A1)

| Field | Value |
|-------|--------|
| Table | `public.purchase_history` |
| `user_id` | Disposable probe user (`ec4d1c8c…` prefix on successful run) |
| `item_id` | `6a8d025f-2ea1-418b-982c-77e0685a396a` |
| `item_type` | `song` |
| `status` | `completed` |
| `title` | `MDB Staging M1 Fixture Song` |
| Fixture `id` (successful run) | `ef664b3b-4721-454d-9525-30bbfe3739f2` |
| Payment provider fields | **NULL** (synthetic; no Stripe) |

Insert via **service_role** REST only. No `download_vault` row added.

---

## 4. HTTP results (A2) — actual

Authenticated with password grant; **Bearer token not recorded**. No signed URLs in this test path.

| Test | Request | Expected | **Actual** |
|------|---------|----------|------------|
| **ST-4** | `GET /api/sales/download?itemType=song&itemId=00000000-0000-0000-0000-000000000001` | **403** `PURCHASE_REQUIRED` | **403**, `code: PURCHASE_REQUIRED` |
| **ST-5** | `GET /api/sales/download?itemType=song&itemId=6a8d025f-2ea1-418b-982c-77e0685a396a` | **200** audio bytes | **200** `audio/wav`, **1,764,044** bytes, RIFF header valid |

**Verdict:** **ST-4 PASS**, **ST-5 PASS** (successful run after profile bootstrap).

---

## 5. Cleanup (A5)

| Step | Result |
|------|--------|
| `DELETE purchase_history` by fixture `id` | **OK** |
| `DELETE profiles` for disposable `user_id` | **OK** |
| `DELETE auth user` (Admin API) | **OK** |
| Verify `purchase_history?id=eq.<fixture>` | `Content-Range: */0` |
| Verify auth user lookup | **404** |

**Cleanup confirmed:** no remaining fixture row or disposable auth user from the successful run. Scoped cleanup only (no broad deletes).

---

## 6. Phase 10S.3 verdict

| Item | Result |
|------|--------|
| A1 fixture + disposable owner | **Done** (with documented profile bootstrap) |
| ST-4 / ST-5 | **PASS** |
| A5 cleanup | **PASS** |
| Production | **Untouched** |
| `verify-sales-license-auth.mjs` | **Not run** |

**Follow-up for operators:** Future staging entitlement probes should use the same disposable `@probe.local` + **listener profile** pattern, or an explicit bypass documented in a dedicated smoke harness.

---

*End of Phase 10S.3.*