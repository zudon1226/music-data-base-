# Phase 10M — `platform_errors` final Production execution preflight

**Prepared (UTC):** 2026-12-16T15:04:45Z  
**Migration:** `supabase/migrations/202606070003_create_platform_errors.sql` (`202606070003`)  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx` (definition reference only)  
**Production app / `origin/main`:** **`32c1a6ea34ad80754d411454f86e30e5748933af`** (`32c1a6e`) — [PR #25](https://github.com/zudon1226/music-data-base-/pull/25) merged ([10L](./phase-10l-pr25-production-launch-verification.md))

**Continues:** [phase-10j-platform-errors-migration-execution-plan.md](./phase-10j-platform-errors-migration-execution-plan.md)

**Out of scope:** `202612141200`, bucket privacy, env changes. **Google Play / Android public release:** **on hold**.

**Boundary this phase:** Read-only Production SQL + Production HTTP. **No** migration apply, DDL/DML, manual history insert, policy/grant/bucket changes, or deploy.

---

## Final verdict: **READY FOR OWNER AUTHORIZATION**

All pre-apply prerequisites verified for applying the **existing, unmodified** repo migration on **`aehuszoadgqtbkxsliyy`**. Execution remains **owner-authorized only** — this document stops before any Production database write.

| Prerequisite | Status |
|--------------|--------|
| Launch probe fail-closed @ `32c1a6e` | **PASS** (HTTP 2026-12-16T15:04:45Z) |
| Production table absent | **PASS** (read-only SQL) |
| `auth.users` FK target | **PASS** |
| Staging schema matches migration DDL | **PASS** |
| App/service-role paths traced | **PASS** |
| Backup / verify / rollback documented | **PASS** |
| Explicit owner sign-off for DDL | **Pending** (authorization boundary) |

**Policy note (non-blocking):** Staging live policies include **`platform_admin_full_access`**; base migration file does not. Optional post-apply hardening — see [§4.3](#43-staging-vs-base-file-policy-drift).

---

## 1. Repository and migration source

| Check | Evidence | Verdict |
|-------|----------|---------|
| `origin/main` tip | **`32c1a6ea34ad80754d411454f86e30e5748933af`** | **PASS** |
| Migration path | `supabase/migrations/202606070003_create_platform_errors.sql` | **PASS** |
| Repo @ `32c1a6e` contains file | Same path on merged `main` | **PASS** |

### 1.1 Reviewed migration SQL (complete file)

```sql
create table if not exists public.platform_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  category text not null check (category in ('upload', 'media_url', 'save', 'like', 'playlist', 'album', 'storage', 'backup', 'follow', 'unknown')),
  action text not null default 'unknown',
  item_id text,
  item_type text,
  message text not null,
  details jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists platform_errors_user_id_idx on public.platform_errors (user_id);
create index if not exists platform_errors_category_idx on public.platform_errors (category);
create index if not exists platform_errors_status_idx on public.platform_errors (status);
create index if not exists platform_errors_created_at_idx on public.platform_errors (created_at desc);

alter table public.platform_errors enable row level security;

drop policy if exists "Users can read own platform errors" on public.platform_errors;
drop policy if exists "Users can insert own platform errors" on public.platform_errors;
drop policy if exists "Users can update own platform errors" on public.platform_errors;

create policy "Users can read own platform errors"
on public.platform_errors
for select
using (auth.uid() = user_id);

create policy "Users can insert own platform errors"
on public.platform_errors
for insert
with check (auth.uid() = user_id);

create policy "Users can update own platform errors"
on public.platform_errors
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);
```

---

## 2. SQL object inventory

| Layer | Detail |
|-------|--------|
| **Table** | `public.platform_errors` — 11 columns |
| **PK** | `id uuid` default `gen_random_uuid()` |
| **FK** | `user_id` → `auth.users(id)` **ON DELETE SET NULL** |
| **CHECK** | `category` enum (10 values); `status` ∈ `open`, `resolved` |
| **Defaults** | `action` `'unknown'`, `details` `'{}'`, `status` `'open'`, `created_at` `now()` |
| **Indexes** | 4 named btree + PK (see §3) |
| **RLS** | **ENABLED** after `ALTER TABLE` |
| **Policies** | 3 — own-row SELECT/INSERT/UPDATE for `auth.uid() = user_id` |
| **Grants** | **None in file** — relies on Supabase defaults / API exposure (**NOT_VERIFIED** byte-for-byte; staging `information_schema.role_table_grants` empty in probe) |
| **Triggers / functions** | **None** in file; staging **no** user triggers |
| **Idempotency** | `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `DROP POLICY IF EXISTS` |

**Dependencies:** `auth.users`, `gen_random_uuid()`, `auth.uid()` in policies. **No** dependency on `is_platform_admin()` in base file.

---

## 3. Staging comparison (read-only 2026-12-16)

### 3.1 Columns, constraints, indexes — **MATCH** migration

Staging `information_schema` + `pg_constraint` + `pg_indexes` align with §1.1 (11 columns; FK; category/status checks; 5 indexes including `platform_errors_pkey`).

### 3.2 RLS

| Environment | `relrowsecurity` |
|-------------|----------------|
| Staging | **true** |
| Production (pre-apply) | N/A (no relation) |

### 3.3 Staging vs base file — policy drift

| Staging (live) | Base migration creates |
|----------------|-------------------------|
| `owners_read` / `owners_insert` / `owners_update` | `"Users can read/insert/update own platform errors"` |
| `platform_admin_full_access` (ALL, `is_platform_admin()`) | **Absent** |

**Semantics:** Owner-row policies equivalent (`user_id = auth.uid()`). **Admin JWT direct PostgREST** on staging can read all rows; after base-only apply on Production, admins rely on **service role** paths ([§5](#5-application-and-service-role-assumptions)).

**Optional authorized follow-up (not in 10M):** Single policy add matching staging admin pattern — owner decision after base apply.

### 3.4 Staging data

Row count on staging: **not exported** (privacy); presence confirms table operability only — **not** inferred as Production outcome.

---

## 4. Production pre-apply state (read-only)

**Executed:** 2026-12-16T15:04Z on `aehuszoadgqtbkxsliyy`

| Signal | Value | Verdict |
|--------|-------|---------|
| `to_regclass('public.platform_errors')` | **false** | **PASS** (first apply) |
| `information_schema.tables` | **false** | **PASS** |
| `schema_migrations` `202606070003` | **false** | **PASS** (informational) |
| `pg_policies` on `platform_errors` | **0** | **PASS** |
| `auth.users` | **exists** | **PASS** |
| `is_platform_admin(uuid)` | **exists** | **PASS** (optional follow-up only) |

### 4.1 Launch HTTP (Production only)

**GET** `https://www.digitalmusicdatabase.com/api/launch/status` @ **2026-12-16T15:04:45.975Z**

| Field | Value |
|-------|--------|
| `ok` | **`false`** |
| `platform_errors.ok` | **`false`** |
| `platform_errors.message` | Missing table / schema cache (PGRST205 class) |

**PASS** — honest pre-apply posture ([10L](./phase-10l-pr25-production-launch-verification.md)).

---

## 5. Application and service-role assumptions

| Consumer | Operation | Client | Notes |
|----------|-----------|--------|-------|
| `lib/platform-error-reporting.ts` | insert | Service role | Sanitized `details`; categories normalized |
| `app/api/platform/errors/route.ts` | GET/POST | Service role | Auth via `resolveStrictRequestUserId`; `setupRequired` when table missing |
| `recordServerPlatformError` | insert | Service role | Best-effort; no throw |
| `lib/platform-control-center-service.ts` | select limits | Server/service | Global error queues |
| `lib/account-deletion-service.ts` | `update user_id null` | Server | FK SET NULL compatible |
| `lib/launch-readiness.ts` / `/api/launch/status` | probe | Service role | Expect **`Ready`** after apply |
| `scripts/verify-public-beta-monitoring.mjs` | live DB tests | Operator env | Run **after** apply on Production only when authorized |

**No DELETE policy:** User-facing delete not exposed; service role can delete for harness cleanup.

---

## 6. Pre-apply backup / export (owner)

**Pre-apply Production:** No table → **no row backup**. Capture **catalog proof** for audit trail:

```sql
-- Save stdout to owner-secure storage (not git)
select
  to_regclass('public.platform_errors') is not null as platform_errors_exists,
  exists (select 1 from supabase_migrations.schema_migrations where version = '202606070003') as history_present,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'platform_errors') as policy_count;
-- Expect: false, false, 0
```

Optional: screenshot or JSON export of Production launch status showing `platform_errors` **not Ready** (HTTP evidence in §4.1).

---

## 7. Pre-apply verification queries

```sql
-- P1: Must be absent
select to_regclass('public.platform_errors') is not null as must_be_false;

-- P2: FK prerequisite
select to_regclass('auth.users') is not null as auth_users_ok;

-- P3: No policy name collision (table absent ⇒ 0)
select count(*)::int as policies_on_platform_errors
from pg_policies where schemaname = 'public' and tablename = 'platform_errors';

-- P4: History (informational)
select exists (
  select 1 from supabase_migrations.schema_migrations where version = '202606070003'
) as migration_recorded;
```

**HTTP (Production):** `platform_errors` launch row **`ok: false`**; overall **`ok: false`**.

---

## 8. Execution steps (owner — not run in 10M)

1. Written authorization for DDL on **`aehuszoadgqtbkxsliyy`** only.  
2. Run §7 immediately before apply.  
3. **Recommended:** Supabase Dashboard → SQL → paste **§1.1** file once → execute.  
4. **Avoid:** `supabase db push` without full tail audit ([10B](./phase-10b-deep-database-parity.md)).  
5. Within 15 minutes: §9 post-verify SQL + §9 HTTP launch + optional `POST /api/platform/errors` smoke (authenticated).  
6. **Do not** manually `INSERT` into `supabase_migrations.schema_migrations` in same window unless ops runbook says so ([§10](#10-migration-history-handling)).

---

## 9. Post-apply verification

### 9.1 SQL (read-only)

```sql
select to_regclass('public.platform_errors') is not null as table_exists;
-- Expect: true

select count(*)::int as column_count
from information_schema.columns
where table_schema = 'public' and table_name = 'platform_errors';
-- Expect: 11

select indexname from pg_indexes
where schemaname = 'public' and tablename = 'platform_errors' order by 1;
-- Expect: platform_errors_pkey, _user_id_idx, _category_idx, _status_idx, _created_at_idx

select policyname, cmd from pg_policies
where schemaname = 'public' and tablename = 'platform_errors' order by 1;
-- Expect: 3 policies (quoted "Users can …" names) unless follow-up applied

select relrowsecurity from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'platform_errors';
-- Expect: true
```

### 9.2 Launch HTTP (Production)

```bash
curl -sS https://www.digitalmusicdatabase.com/api/launch/status
```

| Field | Expected after successful apply |
|-------|--------------------------------|
| `platform_errors.ok` | **`true`** |
| `platform_errors.message` | **`Ready`** |
| Overall `ok` | **`true`** iff all other required tables/buckets still pass ( **59→60** ready typical) |

**Re-verify** `serverProjectRef` = **`aehuszoadgqtbkxsliyy`** unchanged.

### 9.3 Application

| Check | Expected |
|-------|----------|
| `POST /api/platform/errors` (authed) | **200**, not `setupRequired: true` |
| `GET /api/platform/errors?scope=mine` | **200** |

---

## 10. Migration history handling

| Apply path | `schema_migrations.version = '202606070003'` |
|------------|-----------------------------------------------|
| **SQL editor paste (recommended single-file)** | Often **not** auto-recorded |
| **Supabase CLI migrate** (linked project, single migration) | Often **recorded** |
| **Manual history INSERT** | **Separate ops decision** — **forbidden in 10M**; not required to prove DDL success |

**Truth source:** §9.1 catalog + launch **Ready** for `platform_errors`. Schedule history repair with 14-row Production tail when owner chooses ([10J](./phase-10j-platform-errors-migration-execution-plan.md) §9).

---

## 11. Rollback and recovery

| Action | Risk | Reversibility |
|--------|------|----------------|
| `DROP TABLE public.platform_errors CASCADE;` | Loses all diagnostic rows | **Irreversible** after real traffic |
| Drop table pre-traffic | Empty table | **Low risk** if apply just completed |
| Re-apply idempotent file | Safe | **N/A** if table dropped |

**Launch after rollback:** Returns to **`platform_errors` not Ready**, overall **`ok: false`** @ `32c1a6e` — correct but regresses monitoring.

**No row-level rollback** without backup — pre-apply had **zero** rows.

---

## 12. Owner authorization boundary

The agent **must stop** before:

- Running §1.1 SQL on Production  
- Any DDL/DML or manual migration-history row  
- Policy/grant/bucket/storage changes  

**Owner explicitly authorizes** §8, then executes and records evidence in a future **post-apply** audit phase.

---

## 13. Acceptance checklist (10M)

| ID | Check | Verdict |
|----|-------|---------|
| M1 | `main` @ `32c1a6e` | **PASS** |
| M2 | Migration SQL reviewed (§1.1) | **PASS** |
| M3 | Production absent | **PASS** |
| M4 | Staging DDL match | **PASS** |
| M5 | Launch fail-closed pre-apply | **PASS** |
| M6 | App trace complete | **PASS** |
| M7 | Backup/verify/rollback documented | **PASS** |
| M8 | History handling documented | **PASS** |
| M9 | No DDL executed in 10M | **PASS** |
| M10 | Owner DDL authorization | **PENDING** |
| **10M** | **Ready for owner authorization** | **READY** |

---

## Safety attestation

Read-only Production and staging SQL; Production HTTPS launch probe; `origin/main` fetch. No writes, deploys, or secrets in this document.

---

## Related

- [phase-10l-pr25-production-launch-verification.md](./phase-10l-pr25-production-launch-verification.md)  
- [phase-10j-platform-errors-migration-execution-plan.md](./phase-10j-platform-errors-migration-execution-plan.md)  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)