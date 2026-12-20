# Phase 10R.26 — Owner-authenticated Production verification (read-only)

**Executed (UTC):** 2026-12-17  
**Production SHA:** `6c4ce27a7f76204476bc5a35ad8ab44ec444dcb0` ([10R.24](./phase-10r24-production-deployment-verification.md))  
**Supabase Production ref:** `aehuszoadgqtbkxsliyy`  
**Criteria:** [10R.23](./phase-10r23-production-deployment-preflight.md) §4, [10R.25](./phase-10r25-production-runtime-acceptance.md)  
**Method:** Read-only Production HTTP + local env preflight. **No** token logging, **no** service-role session substitution, **no** writes.

---

## Executive summary

| Item | Result |
|------|--------|
| **Owner auth preflight** | **BLOCKED** — `VERIFY_OWNER_ACCESS_TOKEN` **not configured** in this workspace; no Production Supabase URL/anon key in local `.env.local` for JWT validation |
| **Authenticated acceptance** | **Not executed** — all owner-session cases **NOT_VERIFIED** (this phase) |
| **Unauthenticated baseline** | Reconfirmed [10R.25](./phase-10r25-production-runtime-acceptance.md) probes (identity, anon audio, empty beats) |
| **Purchase/refund inventory (Production DB)** | **NOT_VERIFIED** live — no owner API session and **no** service-role used for aggregates per auth boundary |
| **10S video privacy** | **Cannot advance** on owner-authenticated evidence — same **conditional** stance as [10R.25](./phase-10r25-production-runtime-acceptance.md) |
| **10S songs privacy** | **Cannot consider** — blocked |

---

## 1. Owner authentication preflight

### 1.1 Supported runbook (existing tooling)

| Tool | Purpose |
|------|---------|
| `scripts/verify-sales-license-auth.mjs` | Primary live matrix: unauthenticated 401s; with `VERIFY_BASE_URL` + **`VERIFY_OWNER_ACCESS_TOKEN`**, exercises session-bound `/api/sales`, forged `userId` **403**, `/api/licenses` cross-user **403**, catalog authority on checkout, paid license POST blocked |
| `scripts/verify-pcc-backup-cleanup-auth.mjs` | Optional owner paths: `/api/platform/backup`, dry-run cleanup (also gated on same token) |
| `scripts/verify-production-clean-replacement.mjs` | Browser + optional **`OWNER_LOGIN_PASSWORD`** in `.env.local` — **not** used in 10R.26 (prompt limits auth to **`VERIFY_OWNER_ACCESS_TOKEN` only**) |

**Token usage pattern:** `Authorization: Bearer <access_token>` on Production `https://www.digitalmusicdatabase.com` routes; server resolves user via `resolveStrictRequestUserId` ([`lib/sales-auth.ts`](../../lib/sales-auth.ts)).

**Local validation (owner machine, not in chat):**

1. Set in **`.env.local`** (never commit): `NEXT_PUBLIC_SUPABASE_URL` → host ref **`aehuszoadgqtbkxsliyy`**, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Production anon), and **`VERIFY_OWNER_ACCESS_TOKEN`** (Supabase **access_token** from an owner browser session after login to Production).
2. Optional one-shot: `VERIFY_BASE_URL=https://www.digitalmusicdatabase.com node scripts/verify-sales-license-auth.mjs`
3. Preflight: `supabase.auth.getUser(token)` against Production URL must succeed; `serverProjectRef` from `GET /api/launch/supabase-server-identity` must remain **`aehuszoadgqtbkxsliyy`**.

**Prohibited:** Pasting token into chat; writing token into audit docs; using **service-role** key as Bearer for sales/license/audio entitlement tests.

### 1.2 This runner preflight result

| Check | Result |
|-------|--------|
| `VERIFY_OWNER_ACCESS_TOKEN` present | **No** (`tokenConfigured: false`) |
| `NEXT_PUBLIC_SUPABASE_URL` / anon in workspace | **No** |
| `SUPABASE_SERVICE_ROLE_KEY` in workspace | **No** |
| Production app identity (unauthenticated) | **PASS** — `GET /api/launch/supabase-server-identity` → `serverProjectRef: aehuszoadgqtbkxsliyy`, `deploymentTier: production` |
| JWT validation | **Skipped** — no token |

**Decision:** **Stop authenticated tests.** No password grant, user creation, or service-role Bearer workaround attempted.

---

## 2. Production identity (reconfirmed, unauthenticated)

| ID | Result | Evidence |
|----|--------|----------|
| I1–I2 | **PASS** | Launch **ok**; **60/60** tables; Production ref **`aehuszoadgqtbkxsliyy`** |
| I3 | **PASS** | Deploy SHA **`6c4ce27`** per [10R.24](./phase-10r24-production-deployment-verification.md) |

---

## 3. Audio playback

| ID | Test | Result | Evidence |
|----|------|--------|----------|
| A1 | Anon clear song `/api/audio` | **PASS** (from [10R.25](./phase-10r25-production-runtime-acceptance.md), re-run) | `songId` `497b9cfd-e752-4060-9528-5134a2ff7f37` → **200**, `audio/mpeg`, **3 526 784** bytes |
| A1b | **Owner-authenticated** `/api/audio` | **NOT_VERIFIED** | No `VERIFY_OWNER_ACCESS_TOKEN` |
| A2 | Pending/moderated denial | **NOT_VERIFIED** | No pending song row ([10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md)); no auth to test owner-only paths |
| A2b | Missing song **404** | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) | `NOT_FOUND` |
| A3 | No public fallback on locked ref (code + anon stream) | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) | `isPrivateSongsBucketPlaybackRequired()` for Production ref; successful stream without exposing Storage URLs |

---

## 4. Marketplace and sales entitlement

### 4.1 Purchase inventory (read-only)

**Live aggregate counts:** **NOT_VERIFIED** — requires owner `GET /api/sales` or authorized read path; not available without token.

**Prior audit inventory (static snapshot, not re-queried in 10R.26):**

| Dataset | Source | Aggregates |
|---------|--------|------------|
| `public.songs` | [10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md) §B | **1** row |
| `producer_beats` | [10R.2](./phase-10r2-producer-beat-and-legacy-song-audit.md) / live `GET /api/producers` | **0** beats; **2** profiles (live probe) |
| `purchase_history` by status | — | **NOT_VERIFIED** |
| Refunded / pending / completed / beat+license | — | **NOT_VERIFIED** |

### 4.2 Entitlement API matrix

| ID | Test | Result | Evidence |
|----|------|--------|----------|
| M1 | Completed → `/api/sales/download` bytes | **NOT_VERIFIED** | No owner session; no confirmed completed purchase row |
| M2 | Unauthenticated download | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) | **401** `UNAUTHORIZED` |
| M2b | Refunded/unpaid/mismatch denial (auth) | **NOT_VERIFIED** | No token + no fixture ids |
| M3 | Vault URL → sales download API | **PASS** (static) | [10R.25](./phase-10r25-production-runtime-acceptance.md) S2 |
| M4 | Pending → no vault bytes | **NOT_VERIFIED** | No pending row evidence |

---

## 5. License API and PDF enforcement

| ID | Test | Result | Evidence |
|----|------|--------|----------|
| L0 | Unauthenticated `GET /api/licenses` | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) | **401** |
| L1 | Free licenses visible (owner GET) | **NOT_VERIFIED** | No token |
| L2 | Paid requires completed purchase | **NOT_VERIFIED** | No token |
| L3 | Refunded withheld | **NOT_VERIFIED** | No token + no refund row |
| L4 | Ambiguous paid withheld | **PASS** (static) | [10R.25](./phase-10r25-production-runtime-acceptance.md) S1 |
| L5 | Paid PDF client re-check | **PASS** (static) | [10R.25](./phase-10r25-production-runtime-acceptance.md) S2 |
| L6 | Vault/beat-catalog PDF bypass | **NOT_VERIFIED** runtime | Static gates only ([10R.10](./phase-10r10-license-pdf-entitlement-remediation.md)) |

**Verifier live cases 2–9** (`verify-sales-license-auth.mjs`): **NOT RUN** (token missing).

---

## 6. Video and producer inventory

| ID | Test | Result | Evidence |
|----|------|--------|----------|
| V1 | Video count | **NOT_VERIFIED** live DB | [10Q](./phase-10q-production-bucket-privacy-final-preflight.md): **0** videos documented |
| A4–A5 | Signed playback / denials | **NOT_VERIFIED** | No eligible video |
| V2 | Missing video 404 | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) | |
| A6 | Producer beat playback | **NOT_VERIFIED** | **0** beats (live `GET /api/producers`) |

---

## 7. Refund acceptance

| ID | Test | Result | Evidence |
|----|------|--------|----------|
| R1 | Live full refund → purchase/vault | **NOT_VERIFIED** | No Stripe refund; no webhook replay |
| R2 | `license_records` removed on refund | **NOT_VERIFIED** | No Production row inspection |
| R3 | Partial refund license kept | **PASS** (static) | [10R.25](./phase-10r25-production-runtime-acceptance.md) S1 |
| R4 | Sponsor branch isolated | **PASS** (static) | [10R.25](./phase-10r25-production-runtime-acceptance.md) S3 |

**Code/local webhook proof** remains **PASS**; **Production runtime refund proof** **NOT_VERIFIED**.

---

## 8. Payments / isolation (unauthenticated + static)

| ID | Result | Notes |
|----|--------|-------|
| P1 ringtone beta lock | **PASS** ([10R.25](./phase-10r25-production-runtime-acceptance.md)) | |
| P1b sales beta lock (auth checkout) | **NOT_VERIFIED** | No token |
| P2–P3 | **PASS** (static) | |

---

## 9. Full acceptance checklist (10R.23 §4)

| ID | Result |
|----|--------|
| I1–I6 | **PASS** (I3 via 10R.24) |
| A1 | **PASS** |
| A1b, A2, M1, M2b, M4, L1–L3, L6, A4–A6, R1–R2, P1b | **NOT_VERIFIED** (auth and/or data) |
| A2b, A3, M2, M3, L0, L4–L5, V2, P1, R3–R4, P2–P3 | **PASS** (runtime and/or static per [10R.25](./phase-10r25-production-runtime-acceptance.md)) |

**No FAIL** results — insufficient owner credentials to execute negative/positive entitlement runtime cases.

---

## 10. Phase 10S consideration

| Step | 10R.26 stance |
|------|----------------|
| **`videos.public = false`** | **Not credibly advanced** — owner marketplace/license/refund/video paths still **NOT_VERIFIED**; zero-video playback matrix unchanged ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)) |
| **`songs.public = false`** | **Cannot consider** — owner sales download and license enforcement **NOT_VERIFIED** |

---

## 11. Next action (owner machine only)

1. Configure **local** Production `.env.local` (anon URL/ref **`aehuszoadgqtbkxsliyy`**) and **`VERIFY_OWNER_ACCESS_TOKEN`** from Production login session — **do not** paste token into chat or audits.
2. Re-run:  
   `VERIFY_BASE_URL=https://www.digitalmusicdatabase.com node scripts/verify-sales-license-auth.mjs`
3. Extend with targeted read-only probes: owner `/api/audio`, `GET /api/sales` (aggregate statuses in audit only), `GET /api/licenses`, `GET /api/sales/download` for known completed/refunded rows **without** logging ids or payment fields.
4. Optionally re-run Phase **10R.26** documentation update after that pass.

---

## 12. Boundaries

- **10R.16** stash: **preserved**
- Unrelated WIP: **unchanged**
- No commits in 10R.26

---

*End of 10R.26 owner-authenticated verification (blocked on token).*