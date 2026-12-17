# Phase 10R.33 — Production verification readiness (no live run)

**Repository:** `/home/music_data_base/mdb/music-data-base-clone/music-data-base-`  
**Branch:** `fix/phase-10r-private-media-delivery`  
**Production SHA (last verified deploy):** `6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0` ([10R.24](./phase-10r24-production-deployment-verification.md))  
**Verifier baseline:** [10R.32](./phase-10r32-admin-aware-readonly-verifier.md) admin-aware M2/L2  
**Boundary:** Readiness only — **no** Production HTTP in this phase.

---

## 1. Working tree and 10R.32 scope

| Item | State |
|------|--------|
| **Branch** | `fix/phase-10r-private-media-delivery` (tracks `origin/…`) |
| **Staged** | **None** (no index entries for verifier work) |
| **10R.32 verifier delta** | Contained in **untracked** `lib/verify-production-owner-readonly.mjs`, `lib/verify-production-owner-readonly.test.mjs`, `scripts/verify-production-owner-readonly.mjs`, `scripts/validate-production-owner-token.mjs`, plus audit docs **10R.28–10R.32** |
| **Tracked modifications (unrelated WIP)** | `.gitignore`, `lib/founding-access.ts`, `lib/legal-acceptance-service.ts`, `lib/signup-account-activation.test.mjs`, `package.json`, `scripts/verify-public-beta-monitoring.mjs`, `scripts/verify-public-beta-support.mjs` |
| **Other untracked** | Large `docs/audits/*`, `docs/research/*`, other scripts/tests — **preserved**, not part of 10R.32 |

**10R.32 logical diff (summary):**

- `assessM2NonEntitledSalesDownloadProbe`, `assessL2CrossUserLicensesProbe`, `readLicenseRowUserId`, `looksLikeSalesDownloadStream`, `M2_SALES_DOWNLOAD_ENTITLEMENT_DENIAL_CODES`
- M2/L2 orchestration in `runProductionOwnerReadonlyVerifier`
- Expanded `lib/verify-production-owner-readonly.test.mjs` mocks
- Docs: `phase-10r32-admin-aware-readonly-verifier.md`; pointers in 10R.28 / 10R.31

---

## 2. GET-only / no-write guarantee

| Check | Result |
|-------|--------|
| Allowed method | `ALLOWED_HTTP_METHOD = "GET"`; `assertGetOnlyMethod` throws on other verbs |
| HTTP entry | All probes use `productionOwnerGet` → `fetch(..., { method: "GET" })` |
| Live routes | `GET` only: `/api/launch/supabase-server-identity`, `/api/audio`, `/api/producers`, `/api/sales`, `/api/sales/download`, `/api/licenses` |
| Excluded by design | **No** `POST` checkout, `clearCart`, license `POST`, refunds, uploads, admin mutations |
| Do **not** substitute | `scripts/verify-sales-license-auth.mjs` (mutating POST on `/api/sales`, `/api/licenses`) |

---

## 3. M2/L2 test coverage (local)

| Case | Covered in `verify-production-owner-readonly.test.mjs` |
|------|--------------------------------------------------------|
| M2 403 `PURCHASE_REQUIRED` / `ENTITLEMENT_REVOKED` | Assessor + integration |
| M2 401 `UNAUTHORIZED` | Assessor |
| M2 503 `SALES_STORAGE_UNAVAILABLE` | Assessor + integration → **NOT_VERIFIED**, exit 0 |
| M2 503 other code | Assessor **FAIL** |
| M2 200 audio stream | Assessor + integration **FAIL** |
| M2 unexpected 403 code | Assessor **FAIL** |
| L2 403 non-admin | Assessor + integration |
| L2 200 empty licenses (admin target) | Assessor + integration |
| L2 200 scoped rows | Assessor |
| L2 200 wrong `userId` | Assessor + integration **FAIL** |
| L2 malformed body (`licenses` missing / not array) | Assessor |
| L2 401 | Assessor **FAIL** |

Last local run: `node lib/verify-production-owner-readonly.test.mjs` **PASS** (10R.32).

---

## 4. Preflight environment (this audit shell)

| Variable | Presence | Values |
|----------|----------|--------|
| `VERIFY_BASE_URL` | **Absent** | Not printed |
| `VERIFY_OWNER_ACCESS_TOKEN` | **Absent** | Not printed |

**Required for live run:**

- `VERIFY_BASE_URL` — typically `https://www.digitalmusicdatabase.com`
- `VERIFY_OWNER_ACCESS_TOKEN` — Supabase user `session.access_token` (handoff per [10R.30](./phase-10r30-secure-browser-session-handoff.md))

**Recommended gate before live run:**

```bash
npm run verify:production-owner-token-structure
```

Require `handoffMetadataOk: true`, `tokenLength` === browser `browserTokenLength`, `signatureDecodable: true`, `expired: false`.

Verifier does **not** load `.env.local`.

---

## 5. M1 / B1 fixtures (local evidence only)

| Probe | Local evidence | Expected on next owner run |
|-------|----------------|----------------------------|
| **M1** entitled `GET /api/sales/download` | [10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md): **1** catalog song; **no** Production SQL re-run here. [10R.25](./phase-10r25-production-runtime-acceptance.md) / [10R.26](./phase-10r26-owner-authenticated-production-verification.md): **no** confirmed **completed** `purchase_history` row for owner; mock verifier logs `purchases=0`. | **NOT_VERIFIED** (“no completed song/beat purchase”) unless owner inventory later shows `completed` |
| **B1** producer beats | [10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md) §B.1: **`producer_beats` rows = 0** on Production at audit time. Anon/`10R.25`: `/api/producers` → `beats=0`. | **PASS** (`beats=0`); beat playback matrix **NOT_VERIFIED** |

**Catalog song used by A1 (not M1 entitlement):** `497b9cfd-e752-4060-9528-5134a2ff7f37`.

---

## 6. Controlled Production run procedure (future, owner-authorized)

**One terminal**, same shell for all steps. **Do not** paste tokens into chat.

1. Firefox on Production: [10R.30](./phase-10r30-secure-browser-session-handoff.md) §8.4 metadata (`browserTokenLength`, `signatureDecodable`, `expired`).
2. `export VERIFY_BASE_URL=https://www.digitalmusicdatabase.com`
3. `set +o history` → `read -rs VERIFY_OWNER_ACCESS_TOKEN` → `export` → `set -o history`
4. `npm run verify:production-owner-token-structure` → exit **0**
5. `npm run verify:production-owner-readonly` (runs unit tests first via `package.json`)

### Expected outcomes (10R.32 semantics)

| ID | Typical PASS | Typical NOT_VERIFIED | FAIL |
|----|--------------|----------------------|------|
| P0/P0b | Env + JWT metadata OK | Missing env / bad shape | Invalid token shape |
| P1 | `aehuszoadgqtbkxsliyy` | — | Wrong ref |
| A1/A2 | Audio 200 / deny 404 | — | Wrong status |
| B1 | `beats=0` | Beat playback if beats > 0 | API error |
| M0/L0/L1 | 200 inventory | — | 401 |
| M1 | Entitled download bytes | **No completed purchase** | 200 without API route / wrong type |
| M2 | 401 or 403 entitlement codes | **503 `SALES_STORAGE_UNAVAILABLE`** | 200 stream, bad codes |
| L2 | 403 **or** 200 scoped to `FOREIGN_USER_ID` | — | Wrong `userId` in rows, malformed JSON |
| R1 | — | **Always** (no refund fixture / correlation) | — |

**Exit code:** **0** if no **FAIL** rows; **NOT_VERIFIED** count may be **> 0**.

**Do not run** `verify-sales-license-auth.mjs` on Production for this acceptance path.

---

## 7. Readiness verdict

| Gate | Status |
|------|--------|
| 10R.32 verifier logic + tests | **Ready** (local) |
| GET-only / no writes | **Confirmed** |
| Env in agent shell | **Not set** — owner must hand off before live run |
| M1/B1 data on Production | **Expect NOT_VERIFIED** per 10R.2 / prior acceptance (0 beats, no documented completed purchase) |
| Live Production run | **Not executed** in 10R.33 — await owner authorization |

---

*End of Phase 10R.33.*