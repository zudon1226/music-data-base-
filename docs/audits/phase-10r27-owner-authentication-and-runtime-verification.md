# Phase 10R.27 — Owner authentication preflight and Production verification

**Executed (UTC):** 2026-12-17  
**Production app SHA:** `6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0`  
**Supabase Production ref:** `aehuszoadgqtbkxsliyy`  
**Domain:** https://www.digitalmusicdatabase.com  
**Continues:** [10R.26](./phase-10r26-owner-authenticated-production-verification.md)  
**Criteria:** [10R.23](./phase-10r23-production-deployment-preflight.md) §4, [10R.25](./phase-10r25-production-runtime-acceptance.md)

**Boundaries:** Read-only Production testing only. **No** full `verify-sales-license-auth.mjs` live run on Production (see §1.4). No commits, pushes, bucket changes, or Stripe.

---

## Executive summary

| Item | Result |
|------|--------|
| **Tooling review** | Complete (§1) |
| **Local auth preflight** | **BLOCKED** — `.env.local` present but lacks required Production keys; `VERIFY_OWNER_ACCESS_TOKEN` absent |
| **`verify-sales-license-auth.mjs` on Production** | **Not executed** — preflight failed **and** live authenticated steps are **not read-only** (§1.4) |
| **Owner GET acceptance** | **NOT_VERIFIED** |
| **Production acceptance** | **PARTIAL** — same as [10R.25](./phase-10r25-production-runtime-acceptance.md) unauthenticated baseline |
| **10S `videos.public = false`** | **Not ready** (§6) |
| **10S `songs.public = false`** | **Not ready** (§6) |

---

## 1. Verification tooling review (`scripts/verify-sales-license-auth.mjs`)

### 1.1 Required environment variables

| Variable | Required for | Loaded how |
|----------|----------------|------------|
| **`VERIFY_BASE_URL`** | Live HTTP probes (e.g. `https://www.digitalmusicdatabase.com`) | `process.env` only |
| **`VERIFY_OWNER_ACCESS_TOKEN`** | Authenticated live cases (Bearer Supabase **access_token**) | `process.env` only |
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Not read by script** — needed **separately** on owner machine to validate JWT via `supabase.auth.getUser(token)` before trusting token |

Static phase reads repo files only — **no** env vars.

### 1.2 `.env.local` loading

| Fact | Detail |
|------|--------|
| Script loads `.env.local`? | **No** — only `process.env` |
| Precedence | **Shell-exported** `VERIFY_*` / `VERIFY_BASE_URL` win; values in `.env.local` are **ignored** unless the shell或 wrapper exports them (e.g. `set -a && source .env.local`) |
| Side effect file | Writes `tmp/sales-license-auth-evidence.json` (local only; **no** Production data by itself) |

### 1.3 HTTP endpoints (live phase)

| Call | Method | Auth | Purpose |
|------|--------|------|---------|
| `/api/sales` | POST | none | Unauth checkout probe → expect **401** |
| `/api/licenses?userId=<fake>` | GET | none | Unauth → **401** |
| `/api/sales` | POST | Bearer owner | `clearCart` (forged `userId` → **403**; own `clearCart` → **200**) |
| `/api/licenses?userId=<other>` | GET | Bearer owner | Cross-user → **403** |
| `/api/sales` | POST | Bearer owner | `checkout` with invalid catalog id → **404/400** |
| `/api/licenses` | POST | Bearer owner | Paid/synthetic license → **403/404** |

### 1.4 Production data safety (read-only assessment)

| Operation | Mutates Production? |
|-----------|---------------------|
| Unauth POST checkout | **No** (rejected **401**) |
| Forged `clearCart` | **No** (**403**) |
| **Own `clearCart`** | **Yes** — `DELETE` from `sales_cart_items` for session user ([`app/api/sales/route.ts`](../../app/api/sales/route.ts) `action === "clearCart"`) |
| `checkout` with **invalid** item id | **No** (fails at `resolveSalesCatalogItem` before `insert`) |
| `checkout` with **valid free** items | **Yes** — can `insert` into `purchase_history` and grant entitlements |
| POST `/api/licenses` | **Yes** if path succeeded — **not** taken in script (expects **403/404**) |

**Conclusion:** The script’s **authenticated live block is not strictly read-only** because of **`clearCart`**. Under Phase 10R.27 **read-only** boundaries, the **full live script must not be run** against Production even when a token exists. Acceptable Production checks: **GET-only** probes (`/api/audio`, `/api/sales`, `/api/licenses`, `/api/producers`, `/api/sales/download` with entitlement-safe parameters) plus **static** segment of the script (local file reads).

### 1.5 Owner token semantics

The token is passed as `Authorization: Bearer <access_token>`. The app uses `resolveStrictRequestUserId` → Supabase JWT validation — a **real user session**, not service-role. **Never** substitute `SUPABASE_SERVICE_ROLE_KEY` as Bearer for these routes.

---

## 2. Local owner-authentication preflight (this workspace)

### 2.1 Variable presence

| Variable | Present (effective for script) | Notes |
|----------|-------------------------------|--------|
| `VERIFY_OWNER_ACCESS_TOKEN` | **No** | Not in `process.env`; not in `.env.local` |
| `NEXT_PUBLIC_SUPABASE_URL` | **No** | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **No** | |
| `VERIFY_BASE_URL` | **No** | Would be set on command line for runs |

### 2.2 `.env.local` inspection (keys only — no values)

| Finding |
|---------|
| File **exists** (2 lines) |
| Detected key name: **`VERCEL_OIDC_TOKEN`** only |
| **No** `VERIFY_OWNER_ACCESS_TOKEN`, **no** `NEXT_PUBLIC_SUPABASE_*` |

### 2.3 Project identity

| Check | Result |
|-------|--------|
| Production app `GET /api/launch/supabase-server-identity` | `serverProjectRef`: **`aehuszoadgqtbkxsliyy`** ✓ |
| Local Supabase URL ref | **N/A** (missing) |
| JWT validation | **Skipped** (no token + no anon client config) |

### 2.4 Stop condition — what owner must configure locally (never in chat)

1. In **`.env.local`** (gitignored), set:
   - `NEXT_PUBLIC_SUPABASE_URL=https://aehuszoadgqtbkxsliyy.supabase.co` (Production project)
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY=<Production anon>`
   - `VERIFY_OWNER_ACCESS_TOKEN=<access_token from Production browser session after owner login>`
2. Export for script (because script does **not** load `.env.local` automatically):
   - `export VERIFY_BASE_URL=https://www.digitalmusicdatabase.com`
   - `export VERIFY_OWNER_ACCESS_TOKEN` (from env file or `set -a && source .env.local`)
3. Preflight: `supabase.auth.getUser(token)` succeeds; app identity remains **`aehuszoadgqtbkxsliyy`**.
4. For **read-only** acceptance, run **GET probes** (§3.2) — **do not** run authenticated POST `clearCart` on Production.

**This runner:** preflight **failed** → authenticated GET suite **not executed**.

---

## 3. Production tests executed in 10R.27

### 3.1 Script run

| Action | Result |
|--------|--------|
| `VERIFY_BASE_URL=… node scripts/verify-sales-license-auth.mjs` (full live) | **Not run** — blocked (§2 + §1.4) |
| Static segment only | **Could run** offline (same as prior passes); not re-logged here |

### 3.2 Owner-authenticated GET suite

| Test | Result |
|------|--------|
| All owner Bearer GETs | **NOT_VERIFIED** — no token |

### 3.3 Unauthenticated baseline (reconfirmed)

| ID | Result | Evidence |
|----|--------|----------|
| I2 Production ref | **PASS** | `aehuszoadgqtbkxsliyy` |
| A1 anon `/api/audio` (song `497b9cfd-…`) | **PASS** | **200**, `audio/mpeg`, byte length **3 526 784** (count only) |
| `GET /api/producers` | **PASS** | **200**; **0** beats, **2** profiles |
| M2 unauth download | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) | **401** |

---

## 4. Result classification (full 10R.23 / 10R.25 matrix)

| Area | Auth OK? | Entitlement / behavior | Result |
|------|----------|------------------------|--------|
| Owner session preflight | — | — | **FAIL** (missing config) |
| Owner `/api/audio` | — | — | **NOT_VERIFIED** |
| Purchase inventory aggregates | — | — | **NOT_VERIFIED** |
| `/api/sales/download` completed/refunded | — | — | **NOT_VERIFIED** |
| `GET /api/licenses` paid/free filter | — | — | **NOT_VERIFIED** |
| PDF bypass runtime | — | — | **NOT_VERIFIED** (static **PASS**) |
| Video playback | — | — | **NOT_VERIFIED** (0 videos) |
| Beats | — | **0** inventory | **NOT_VERIFIED** |
| Refund row proof | — | — | **NOT_VERIFIED** |
| Anon infra + clear song audio | n/a | delivery works | **PASS** |
| Unauth sales/licenses | n/a | **401** | **PASS** |
| Static verifiers | n/a | — | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) |

**No new FAIL** on entitlement logic — **blocked on credentials and read-only policy for the stock script**.

---

## 5. Purchase / refund inventory

| Metric | 10R.27 live |
|--------|-------------|
| `purchase_history` by status | **NOT_VERIFIED** |
| Pending / completed / refunded / beat+license | **NOT_VERIFIED** |
| Prior catalog counts | **1** song, **0** beats ([10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md)) |

---

## 6. Phase 10S decision (no changes made)

### 6.1 `videos.public = false`

**Not ready to treat as accepted** because:

- Owner-authenticated runtime matrix still **NOT_VERIFIED**.
- Production **0** clear catalog videos — post-flag playback checks **B5–B8** ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §4) remain unproven.
- [10R.25](./phase-10r25-production-runtime-acceptance.md) / 10R.26 / 10R.27 did not add video entitlement proof.

### 6.2 `songs.public = false`

**Not ready** because:

- Owner `GET /api/sales`, `/api/sales/download`, `/api/licenses` **NOT_VERIFIED**.
- Pending/refunded/unpaid denial cases **NOT_VERIFIED**.
- Full-refund license removal **NOT_VERIFIED** on Production rows.
- Single-song anon `/api/audio` **PASS** is insufficient for songs bucket flip ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md) §5).

---

## 7. Production acceptance status

| Layer | Status |
|-------|--------|
| Deploy + identity | **PASS** ([10R.24](./phase-10r24-production-deployment-verification.md)) |
| Unauthenticated media + gates | **PARTIAL PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) |
| Owner-authenticated entitlements | **NOT VERIFIED** (10R.26, 10R.27) |
| **Overall 10R acceptance** | **PARTIAL PASS** — **blocked** until local Production token + **GET-only** owner probe pass |

---

## 8. Recommended owner next steps (local machine)

1. Add Production Supabase URL/anon + `VERIFY_OWNER_ACCESS_TOKEN` to `.env.local`.
2. Validate JWT + ref **`aehuszoadgqtbkxsliyy`** (preflight).
3. Run **read-only GET battery** with `Authorization: Bearer` (script to be added or documented in a future phase — **avoid** stock script `clearCart` on Production).
4. Optionally run static checks: `node scripts/verify-sales-license-auth.mjs` **without** `VERIFY_BASE_URL` (static only).

---

## 9. Workspace boundaries

- **10R.16** stash: preserved  
- Unrelated WIP: unchanged  
- No git commit in 10R.27  

---

*End of Phase 10R.27.*