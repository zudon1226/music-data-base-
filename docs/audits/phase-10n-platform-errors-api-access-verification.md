# Phase 10N — `platform_errors` API and access verification

**Audited (UTC):** 2026-12-16T23:05:00Z (re-verification after **10M** Production apply)  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx` (comparison reference)  
**Prerequisite:** [phase-10m-platform-errors-production-execution-result.md](./phase-10m-platform-errors-production-execution-result.md) — launch **60/60** tables Ready, `platform_errors` **Ready**

**Boundary:** Read-only SQL (`supabase db query --read-only`), static code review, local static verifiers. **No** POST/PATCH/DELETE to Production API; **no** DB writes, DDL, policy/grant/history changes, or deployments.

**Android / Google Play:** **on hold**.

---

## Executive summary

| Layer | Verdict | Evidence type |
|-------|---------|----------------|
| Production table + launch probe | **PASS** | [10M](./phase-10m-platform-errors-production-execution-result.md) |
| App API auth (`/api/platform/errors`) | **PASS** | Source inspection |
| Unauthenticated HTTP GET on Production | **NOT_VERIFIED** (this run) | Prior 10N cycle recorded **401**; not re-sent (agent boundary) |
| Service-role server paths | **PASS** | Source |
| RLS owner predicates (live Production) | **PASS** | Read-only SQL this run |
| Production vs staging policy roles | **DIFFERENT** | Read-only SQL both projects |
| Direct PostgREST anon abuse | **NOT_VERIFIED** | No live anon JWT probes |
| Authenticated POST/GET E2E on Production | **NOT_VERIFIED** | No mutating API calls |
| Migration history `202606070003` | **Absent** on Production | Read-only SQL — **acceptable** for runtime; repair **optional** |

**No critical security FAIL** on the **app-primary** path (browser → authenticated API → service role with explicit user/admin filters). Residual **low** items: policy role `public` vs staging `authenticated`, missing `platform_admin_full_access` on Production table, optional migration history repair.

---

## 1. Migration SQL — complete review

**File:** `supabase/migrations/202606070003_create_platform_errors.sql`

```sql
-- Structure (paraphrased; full file in repo)
create table public.platform_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  category text not null check (...),  -- upload, media_url, save, like, playlist, album, storage, backup, follow, unknown
  action text not null default 'unknown',
  item_id text, item_type text,
  message text not null,
  details jsonb not null default '{}',
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
-- indexes on user_id, category, status, created_at desc
alter table platform_errors enable row level security;
-- 3 policies: SELECT / INSERT / UPDATE, qual or with_check: auth.uid() = user_id
-- NO DELETE policy; NO GRANT statements; NO TO authenticated clause → policies apply to role public
```

| Property | Verdict |
|----------|---------|
| Matches Production catalog post-10M (11 cols, 3 policies) | **PASS** |
| FK user_id ON DELETE SET NULL | **PASS** (account deletion can null out) |
| Category/status CHECK constraints | **PASS** |

**Staging evolution:** Later migrations (`202607140003`, `202607140004`) replace owner policies with `owners_*` on **`authenticated`** and add **`platform_admin_full_access`**. Production received **only** the base file via `db query -f` ([10M](./phase-10m-platform-errors-production-execution-result.md)).

---

## 2. Application paths

### 2.1 `app/api/platform/errors/route.ts` (sole HTTP read/write API)

| Method | Auth | Authorization | Persistence | Verdict |
|--------|------|---------------|-------------|---------|
| **POST** | `resolveStrictRequestUserId` (+ optional body tokens) | `userId` = **session only** (`insertPlatformError(..., userId: resolved.userId)`) | `getPlatformErrorServiceClient()` → service role INSERT | **PASS** |
| **GET** `scope=mine` (default) | Required | `.eq("user_id", targetUserId)` where target = resolved user (admin may pass `userId` query) | Service role SELECT + filter | **PASS** |
| **GET** `scope=global\|all` | Required | `isAdminUserId` or **403** | Unfiltered list (limit 100) for admin | **PASS** |
| **GET** cross-user `userId` | Required | Non-admin + `userId ≠ self` → **403** | — | **PASS** |
| Missing table | — | — | `setupRequired` + empty errors (legacy) | **N/A** post-10M |

**No PATCH/DELETE** handlers on this route.

### 2.2 Other writers / readers (server-side)

| Consumer | Client | User scoping | Verdict |
|----------|--------|--------------|---------|
| `recordServerPlatformError` | Service role | Optional `userId` in row | **PASS** (server diagnostics only) |
| `lib/platform-control-center-service.ts` | Service role (PCC) | Global `limit 40` — admin UI path | **PASS** |
| `lib/account-deletion-service.ts` | Service role | Nulls `user_id` on delete | **PASS** |
| `app/page.tsx` | `desktopActionFetch` → API | Via route | **PASS** (static) |

### 2.3 Redaction / error handling

| Control | Location | Verdict |
|---------|----------|---------|
| `sanitizePlatformErrorDetails` / `BLOCKED_DETAIL_KEYS` | `lib/platform-error-reporting.ts` | **PASS** |
| `sanitizePlatformErrorMessage` + `redactSupportText` | Same | **PASS** |
| POST 400 missing message | Route | **PASS** |
| GET 400 invalid UUID `userId` | Route | **PASS** |

**Verified by automated tests (local, not Production):** `node scripts/verify-public-beta-monitoring.mjs` (static), `lib/platform-error-reporting.redaction.test.mjs` if present.

---

## 3. Production access (read-only, this audit run)

### 3.1 `pg_policies` (Production `aehuszoadgqtbkxsliyy`)

| policyname | cmd | roles | qual / with_check |
|------------|-----|-------|-------------------|
| Users can read own platform errors | SELECT | `{public}` | `(auth.uid() = user_id)` |
| Users can insert own platform errors | INSERT | `{public}` | `with_check: (auth.uid() = user_id)` |
| Users can update own platform errors | UPDATE | `{public}` | both sides owner match |

| Setting | Value | Verdict |
|---------|-------|---------|
| `relrowsecurity` | **true** | **PASS** |
| `relforcerowsecurity` | **false** | **PASS** (Supabase default; table owner bypass — standard) |

### 3.2 Table privileges (Production)

| Role | SELECT | INSERT |
|------|--------|--------|
| `anon` | **true** | **true** |
| `authenticated` | **true** | **true** |

Privileges alone do **not** grant rows: **RLS** applies for anon/authenticated PostgREST. **Service role** bypasses RLS (server only).

### 3.3 Staging comparison (read-only)

| policyname | cmd | roles |
|------------|-----|-------|
| owners_read | SELECT | `{authenticated}` |
| owners_insert | INSERT | `{authenticated}` |
| owners_update | UPDATE | `{authenticated}` |
| platform_admin_full_access | **ALL** | `{authenticated}` |

**Implication:** Staging allows **`is_platform_admin()`** direct JWT access to all rows; Production relies on **service-role** admin routes (PCC) for global reads.

### 3.4 Role `public` on policies — implications

Policies without `TO authenticated` are attached to PostgreSQL role **`public`**, meaning **all roles** including `anon` and `authenticated` evaluate them.

| Actor | INSERT | SELECT | UPDATE | DELETE | Enumerate all |
|-------|--------|--------|--------|--------|----------------|
| **Unauthenticated** (`auth.uid()` null) | `WITH CHECK (auth.uid() = user_id)` → **denied** (cannot satisfy unless both null — INSERT still requires matching uuid; in SQL `NULL = NULL` is unknown, not true) | Qual fails → **empty set** | Denied | No policy → **denied** | **NOT_VERIFIED** live anon REST |
| **Authenticated** | Own `user_id` only | Own rows | Own rows | Denied | Own rows only |
| **Service role** | Bypass RLS | Bypass | Bypass | Bypass | Used only in server code |

**Assessment:** Unauthenticated **enumeration of other users’ rows** should not succeed via RLS semantics; **unauthenticated insert** should not bind arbitrary `user_id`. **NOT_VERIFIED** with live anon key in this phase.

---

## 4. Migration history reconciliation

| Check (Production read-only) | Result |
|----------------------------|--------|
| Table exists | **true** ([10M](./phase-10m-platform-errors-production-execution-result.md)) |
| `schema_migrations.version = '202606070003'` | **`false`** (this run) |

### 4.1 Documented CLI procedure (**not executed**)

```bash
npx supabase migration repair 202606070003 \
  --status applied \
  --remote=aehuszoadgqtbkxsliyy \
  --yes
```

Requires hosted **database_write** consent. Updates **history metadata only** when DDL already applied via `db query -f`.

### 4.2 Necessary vs acceptable

| Question | Classification |
|----------|----------------|
| Runtime / launch / `POST` API blocked? | **PASS** — table live; **60/60** Ready |
| Safe for future `migration up` without duplicate DDL risk? | **NOT_VERIFIED** — repair recommended before tail pushes |
| OK to defer repair? | **PASS** (operational debt) |

---

## 5. Safe Production API test plan (owner — **not executed in 10N**)

| # | Case | Method | Auth | Expected |
|---|------|--------|------|----------|
| T1 | Unauthenticated submit | POST | none | **401** |
| T2 | Authenticated submit | POST | Bearer user A | **200** `{ ok: true }`; row `user_id` = A |
| T3 | Body `userId` spoof | POST | Bearer A, `userId: B` | Row **A** only |
| T4 | Unauthenticated list | GET `?scope=mine` | none | **401** |
| T5 | Own list | GET `?scope=mine` | Bearer A | **200**, A rows only |
| T6 | Cross-user GET | GET `?userId=B` | Bearer A non-admin | **403** |
| T7 | Global non-admin | GET `?scope=global` | Bearer user | **403** |
| T8 | Global admin | GET `?scope=global` | Owner admin | **200** |
| T9 | Secret redaction | POST | Bearer A | No raw tokens in stored message |
| T10 | Direct PostgREST anon SELECT | REST | anon JWT | **[]** — manual |

**Harness:** `VERIFY_BASE_URL=https://www.digitalmusicdatabase.com` + `node scripts/verify-public-beta-monitoring.mjs` (creates/deletes temp rows via service role — **outside** this phase).

**Owner execution procedure:** [phase-10n1-platform-errors-production-verification-runbook.md](./phase-10n1-platform-errors-production-verification-runbook.md) (10N.1 — preparation only until owner runs).

**Static preflight:** [10N.2](./phase-10n2-production-verification-preflight-review.md). **Harness:** [10N.3](./phase-10n3-monitoring-harness-safety-hardening.md), [10N.4](./phase-10n4-identity-and-monitoring-evidence-integrity.md) — identity pre-mutation gate; **Production runtime still NOT_VERIFIED**.

---

## 6. Findings matrix (PASS / FAIL / NOT_VERIFIED)

| ID | Finding | Verdict |
|----|---------|---------|
| N1 | Migration file matches Production schema | **PASS** |
| N2 | 10M apply + launch 60/60 `platform_errors` Ready | **PASS** ([10M](./phase-10m-platform-errors-production-execution-result.md)) |
| N3 | API GET/POST require session in code | **PASS** |
| N4 | Production unauthenticated GET **401** | **NOT_VERIFIED** this run (no live GET sent) |
| N5 | POST `user_id` from session only | **PASS** |
| N6 | Cross-user / global API gates | **PASS** |
| N7 | Service role + query filters on GET | **PASS** |
| N8 | RLS owner expressions live on Production | **PASS** |
| N9 | No user DELETE policy | **PASS** |
| N10 | Policies on `{public}` vs staging `{authenticated}` + admin | **PASS** owner logic; **DIFFERENT** attachment |
| N11 | `anon` GRANT + RLS for direct REST | **NOT_VERIFIED** live |
| N12 | Authenticated Production POST/GET E2E | **NOT_VERIFIED** |
| N13 | `platform_admin_full_access` on Production | **Absent** — **PASS** for PCC service-role design; **DIFFERENT** vs staging |
| N14 | History row `202606070003` | **Absent** — repair **optional** **PASS** defer |

---

## 7. Security issues and next authorized actions

| Item | Severity | Next action |
|------|----------|-------------|
| App API trust boundary | — | **None blocking** |
| Anon direct PostgREST | **Low** | Owner-approved anon JWT probe (T10) or staging-only |
| Policy `TO authenticated` alignment | **Low** | Optional DDL bundle (separate phase) |
| Admin RLS on Production | **Low** | Add only if direct JWT admin reads required |
| History repair | **Ops** | `migration repair` when aligning migration tail |
| Production API E2E | **Process** | §5 after owner approves temp users |
| Bucket privacy / video RLS | **P0** | Unrelated workstreams ([10Q](./phase-10q-production-bucket-privacy-final-preflight.md)) |

---

## 8. Verification classification legend

| Label | Meaning in this document |
|-------|---------------------------|
| **Verified by source inspection** | Repo routes/libs/migration SQL reviewed |
| **Verified by automated tests** | Local `verify-public-beta-monitoring.mjs` static checks |
| **Verified by read-only SQL** | `supabase db query --read-only` this run |
| **Not verified against Production** | Live authenticated/anon HTTP or mutating probes |

---

## Safety attestation

Read-only Production/staging policy SQL; no API mutations; no DDL/DML/history edits. No credentials in this document.