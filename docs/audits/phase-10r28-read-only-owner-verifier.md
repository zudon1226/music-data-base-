# Phase 10R.28 — Dedicated read-only Production owner verifier

**Implemented (UTC):** 2026-12-17  
**Production app SHA:** `6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0`  
**Supabase ref:** `aehuszoadgqtbkxsliyy`

**Boundary:** New GET-only tooling and local tests. **Do not** run `scripts/verify-sales-license-auth.mjs` with `VERIFY_OWNER_ACCESS_TOKEN` on Production (mutating POST paths — [10R.27](./phase-10r27-owner-authentication-and-runtime-verification.md) §1.4).

---

## 1. Artifacts

| Path | Role |
|------|------|
| [`lib/verify-production-owner-readonly.mjs`](../../lib/verify-production-owner-readonly.mjs) | Core GET guard, preflight, redaction, live probe orchestration |
| [`scripts/verify-production-owner-readonly.mjs`](../../scripts/verify-production-owner-readonly.mjs) | CLI entry (`process.env` only) |
| [`lib/verify-production-owner-readonly.test.mjs`](../../lib/verify-production-owner-readonly.test.mjs) | Unit tests (no network) |
| `package.json` → **`npm run verify:production-owner-readonly`** | Tests + optional live run |

---

## 2. GET-only safety proof

| Control | Implementation |
|---------|----------------|
| Allowed method | **`GET` only** — `assertGetOnlyMethod()` throws on any other verb |
| HTTP wrapper | `productionOwnerGet()` always sets `method: "GET"` |
| Forbidden routes | **No** `POST /api/sales`, `clearCart`, `checkout`, `POST /api/licenses`, Stripe, webhooks |
| Env loading | **`process.env` only** — does **not** auto-source `.env.local` (avoids wrong-project precedence) |
| Secrets in logs | `lineLooksLikeSecretLeak()` guard on log lines; JSON summaries redact download/signed URL keys |

**Route inspection summary:**

| Endpoint | Methods in app | Verifier uses |
|----------|----------------|---------------|
| `/api/launch/supabase-server-identity` | GET | GET |
| `/api/audio` | GET | GET (owner Bearer) |
| `/api/sales` | GET, POST | **GET only** |
| `/api/sales/download` | GET | GET (entitled + denial probes) |
| `/api/licenses` | GET, POST | **GET only** |
| `/api/producers` | GET, POST, … | **GET only** (public catalog) |

---

## 3. Required environment variables

| Variable | Purpose |
|----------|---------|
| **`VERIFY_BASE_URL`** | e.g. `https://www.digitalmusicdatabase.com` |
| **`VERIFY_OWNER_ACCESS_TOKEN`** | Supabase **user** `access_token` (owner session) |

**Optional validation on owner machine:** `NEXT_PUBLIC_SUPABASE_URL` + anon key with `auth.getUser(token)` — **not** read by this script; recommended before exporting token.

**Exit codes:** `0` = no FAIL rows; `1` = at least one **FAIL**; `2` = preflight missing (no authenticated Production run).

---

## 4. Local verification results (this workspace)

| Check | Result |
|-------|--------|
| `node lib/verify-production-owner-readonly.test.mjs` | **PASS** |
| `npx tsc --noEmit` | **PASS** (no new TS errors) |
| ESLint on new files | **PASS** (0 errors) |
| `node scripts/verify-production-owner-readonly.mjs` (no env) | **Exit 2** — `NOT_VERIFIED` preflight; **0 FAIL** |

### Owner authentication configured here?

**No.** `VERIFY_OWNER_ACCESS_TOKEN` and `VERIFY_BASE_URL` were **not** set in `process.env`. **Live Production verifier did not run** against the real host in 10R.28.

---

## 5. Production runtime outcomes

| ID | Expected when token configured | This run |
|----|------------------------------|----------|
| P1 Identity ref | PASS `aehuszoadgqtbkxsliyy` | **NOT_VERIFIED** (no live run) |
| A1 Owner `/api/audio` (catalog song) | PASS stream metadata | **NOT_VERIFIED** |
| A2 Deny missing song | PASS 404 | **NOT_VERIFIED** |
| M0 Sales inventory aggregates | PASS counts only | **NOT_VERIFIED** |
| M1 Completed download | PASS bytes or NOT_VERIFIED if no purchase | **NOT_VERIFIED** |
| M2 Deny non-entitled download | PASS 403 / NOT_VERIFIED 503 `SALES_STORAGE_UNAVAILABLE` | See [10R.32](./phase-10r32-admin-aware-readonly-verifier.md) |
| L1 Licenses visible summary | PASS | **NOT_VERIFIED** |
| L2 Cross-user license GET | PASS 403 (non-admin) or 200 scoped to `?userId=` (admin) | See [10R.32](./phase-10r32-admin-aware-readonly-verifier.md) |
| B1 Producers inventory | PASS / beat playback NOT_VERIFIED | **NOT_VERIFIED** |
| R1 Refund evidence | NOT_VERIFIED unless refunded rows + license correlation | **NOT_VERIFIED** |

**Mocked unit test** coverage confirms auth-success path behavior without touching Production.

---

## 6. Owner access_token handoff (malformed JWT troubleshooting)

Supabase `auth.getUser(accessToken)` returns **`invalid JWT: token is malformed: token contains an invalid number of segments`** when the Bearer value is **not** the user **access_token** JWT (exactly **three** `.`-separated segments, starts with **`eyJ`** — same rule as `isAcceptableDesktopAccessToken` in `lib/desktop-auth-recovery-gate.ts`).

Typical clipboard mistakes:

| Mistake | Symptom |
|---------|---------|
| Pasted **`refresh_token`** (opaque, not a 3-part JWT) | `segments=1` or ≠3 |
| Pasted whole **localStorage JSON** or `{"access_token":...}` | Rejected locally (`empty_or_json_blob`) |
| Pasted **`Bearer eyJ...`** into env without stripping prefix | May work after `normalizeOwnerAccessToken` |
| Copied **provider** / nested field instead of `access_token` | Malformed segments |

**Why `/api/sales` and `/api/licenses` returned 401 (not 403):** `resolveStrictRequestUserId` fails JWT verification **before** `userId` mismatch → **401**, so cross-user tests never reach **403**.

**Safest retrieval:** use the app’s live client **`globalThis.__mdb_desktop_supabase_client__.auth.getSession()`** (same path as `desktopActionFetch`), not manual JSON parsing.

Local structure check (no Production HTTP, no token printed):

```bash
export VERIFY_OWNER_ACCESS_TOKEN=…   # after silent read (below)
npm run verify:production-owner-token-structure
```

Require: `jwtStructureOk: true`, `segmentCount: 3`, `startsWithEyJ: true`.

## 7. Owner usage (local machine)

```bash
export VERIFY_BASE_URL=https://www.digitalmusicdatabase.com
export VERIFY_OWNER_ACCESS_TOKEN='<access_token from Production browser session>'
npm run verify:production-owner-readonly
```

Do **not** paste the token into chat or commit it. Do **not** use service-role key as Bearer.

---

## 8. Phase 10S readiness (unchanged until live owner pass)

| Step | Blockers |
|------|----------|
| **`videos.public = false`** | Owner runtime not completed; **0** Production videos ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)); playback matrix unproven |
| **`songs.public = false`** | Owner sales/license/download/refund probes not executed on Production; pending/refunded denial cases unproven |

Successful **`verify:production-owner-readonly`** on Production (exit **0**, minimal **NOT_VERIFIED**) is a **prerequisite** before reconsidering **10S** — not sufficient alone for songs flip.

---

## 9. Workspace boundaries

- `verify-sales-license-auth.mjs` **unchanged**
- **10R.16** stash preserved
- No commits in 10R.28

---

*End of Phase 10R.28.*