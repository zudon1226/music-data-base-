# Phase 10J — `platform_errors` migration execution plan (preparation only)

**Prepared (UTC):** 2026-12-16T14:50:00Z  
**Migration:** `supabase/migrations/202606070003_create_platform_errors.sql` (`version` **`202606070003`**)  
**Production Supabase:** `aehuszoadgqtbkxsliyy`  
**Staging Supabase:** `jzlegcbotqfzevtczwhx` (schema reference only — **not** Production proof)  
**Production app SHA:** `b1fcb0628a73e5694a09c937a4a2fa15f7992db2` (`b1fcb06`)  
**PR #25:** [OPEN](https://github.com/zudon1226/music-data-base-/pull/25) — **`0a4df8b` not merged**

**Continues:** [phase-10i-production-launch-integrity-gate.md](./phase-10i-production-launch-integrity-gate.md) (launch gate **before** DB remediation)

**Separate workstreams (out of scope):** `202612141200` video RLS ([10G](./phase-10g-production-video-security-migration-execution-plan.md)); bucket privacy ([10H](./phase-10h-production-execution-readiness.md) §C). **Google Play:** on hold.

**Method:** Full migration read; app trace; read-only Production + staging SQL. **No** apply, DDL/DML, history edits, merge, or deploy.

**Legend:** **PASS** | **FAIL** | **CONDITIONAL** | **BLOCKED** | **NOT_VERIFIED**

---

## Executive verdict

| Question | Classification |
|----------|----------------|
| Apply repo file **`202606070003_create_platform_errors.sql` without SQL modification** on Production? | **CONDITIONALLY SAFE** |
| Execute now? | **BLOCKED** — PR #25 launch probe **not** on Production; owner DDL authorization required |
| Schema match vs staging **columns/indexes**? | **PASS** (staging live catalog matches migration DDL) |
| RLS/policy **names** match staging today? | **CONDITIONAL** — staging has **`owners_*`** + **`platform_admin_full_access`** (post-hardening path); base file uses **`"Users can …"`** policies only |

### Remaining owner decisions

1. **Merge [PR #25](https://github.com/zudon1226/music-data-base-/pull/25)** and complete [10I](./phase-10i-production-launch-integrity-gate.md) §2 (Production-only) — **required before** treating launch JSON as trustworthy.  
2. **Authorize** Production DDL for **`202606070003`** on `aehuszoadgqtbkxsliyy` only.  
3. **Policy parity (optional):** After base apply, decide whether to add **`platform_admin_full_access`** on `platform_errors` (staging has it; base migration does not) via separate authorized SQL — **not** required for server routes using **service role**.  
4. **Migration history:** After apply, record **`202606070003`** via normal Supabase migration workflow **or** accept dashboard-SQL apply with **absent** history row ([§9](#9-migration-history-recording)).

---

## 1. Complete migration SQL inventory

**File:** `supabase/migrations/202606070003_create_platform_errors.sql` (41 lines; **only** repo migration touching this table — no later `ALTER` migrations in repo).

| Step | Object | Operation |
|------|--------|-----------|
| 1 | `public.platform_errors` | **CREATE TABLE IF NOT EXISTS** |
| 2 | Indexes | **CREATE INDEX IF NOT EXISTS** ×4 (`user_id`, `category`, `status`, `created_at desc`) + implicit **PK** on `id` |
| 3 | RLS | **ENABLE ROW LEVEL SECURITY** |
| 4 | Policies | **DROP IF EXISTS** ×3 → **CREATE** ×3 (SELECT/INSERT/UPDATE for **own** `user_id`) |

**Not in file:** triggers, views, functions, `GRANT` statements, `platform_admin` policy, `DELETE` policy, publication/Realtime config.

### 1.1 Column definition

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|-------------|
| `id` | `uuid` | NO | `gen_random_uuid()` | PK |
| `user_id` | `uuid` | YES | — | FK → `auth.users(id)` **ON DELETE SET NULL** |
| `category` | `text` | NO | — | CHECK ∈ app enum |
| `action` | `text` | NO | `'unknown'` | — |
| `item_id` | `text` | YES | — | — |
| `item_type` | `text` | YES | — | — |
| `message` | `text` | NO | — | — |
| `details` | `jsonb` | NO | `'{}'` | — |
| `status` | `text` | NO | `'open'` | CHECK ∈ `open`, `resolved` |
| `created_at` | `timestamptz` | NO | `now()` | — |
| `resolved_at` | `timestamptz` | YES | — | — |

**Category CHECK** matches `PLATFORM_ERROR_CATEGORIES` in `lib/platform-error-reporting.ts`.

---

## 2. Application contract (reads / writes / permissions)

| Consumer | Access path | Client | RLS applies? |
|----------|-------------|--------|--------------|
| `POST/GET /api/platform/errors` | insert / select | **Service role** (`getPlatformErrorServiceClient`) | **Bypassed** |
| `insertPlatformError` / `recordServerPlatformError` | insert | Service role (or passed client) | **Bypassed** when service |
| `lib/platform-control-center-service.ts` | select (limits 8–40) | **Server client** (service role) | **Bypassed** |
| `lib/account-deletion-service.ts` | `update { user_id: null }` | Server client | **Bypassed** |
| `lib/launch-readiness.ts` + `/api/launch/status` | `probeLaunchTable("platform_errors")` | Service role | PostgREST exposure + row probe |
| `app/page.tsx` | client reports via `/api/platform/errors` | User Bearer → API | API enforces auth |
| Webhooks / jobs | `recordServerPlatformError` | Service role | **Bypassed** |

**SELECT columns used:** `PLATFORM_ERROR_SELECT` — `id,user_id,category,action,item_id,item_type,message,details,status,created_at,resolved_at` (full row minus none).

**INSERT shape:** `insertPlatformError` sets `user_id`, `category`, `action`, `item_id`, `item_type`, `message`, `details` (sanitized). Server may insert `user_id: null` for diagnostics.

**UPDATE:** Account deletion nulls `user_id` (service role). Base migration allows user **own-row** UPDATE only; no app path found for end-user status updates via anon/authenticated PostgREST.

**DELETE:** No user DELETE policy; verifier cleanup uses service role `delete`.

**Expected PostgREST roles:** `authenticated` policies in migration; launch probe uses service role. **Anon** has no policy → direct anon insert/select **denied** (desired).

---

## 3. Staging vs migration vs Production

### 3.1 Production (read-only 2026-12-16)

| Signal | Value |
|--------|-------|
| `to_regclass('public.platform_errors')` | **false** |
| `schema_migrations` **`202606070003`** | **false** |
| `schema_migrations` row count | **14** |
| `is_platform_admin(uuid)` | **present** |
| `202607140003` / `202607140004` history | **false** |

### 3.2 Staging (read-only)

| Signal | Value |
|--------|-------|
| Table exists | **true** |
| History **`202606070003`** | **true** |
| Row count | **61** (count only; no row data exported) |
| RLS enabled | **true** |

**Staging columns/indexes:** Match migration DDL exactly (11 columns; indexes `platform_errors_pkey`, `_user_id_idx`, `_category_idx`, `_status_idx`, `_created_at_idx`).

### 3.3 Staging policies **≠** base migration file (important)

| Staging policy (live) | Base file policy |
|----------------------|------------------|
| `owners_read` | `"Users can read own platform errors"` |
| `owners_insert` | `"Users can insert own platform errors"` |
| `owners_update` | `"Users can update own platform errors"` |
| `platform_admin_full_access` (ALL, `is_platform_admin()`) | **Absent** |

Staging received later RLS hardening (`202607140003` / `202607140004` class migrations on history **`true`**). Production **does not** have those history rows; semantics of **`owners_*`** vs quoted policies are **equivalent** for `auth.uid() = user_id`.

**Triggers on staging:** none (non-internal). **Grants:** `information_schema.role_table_grants` empty in probe (Supabase default API exposure still applies).

---

## 4. Safety analysis

| Risk area | Assessment |
|-----------|------------|
| **Data loss** | **None** — table absent; `CREATE IF NOT EXISTS` |
| **Downtime** | **Low** — single small DDL; no table rewrite |
| **FK `auth.users`** | **Safe** — standard Supabase; `ON DELETE SET NULL` matches account deletion pattern |
| **Service-role app paths** | **Safe** — primary Production paths bypass RLS |
| **User data exposure** | **Tightens** — RLS owner-read only for direct JWT access |
| **Admin global read via user JWT** | **Gap vs staging** if only base file applied — mitigated by service-role admin APIs |
| **Launch probe** | After DDL + **PR #25** deployed: `platform_errors` should report **Ready** honestly |
| **Combined with `202612141200`** | **Independent** — apply order: **10I gate → this migration → video migration** (owner discretion) |

**Modify migration before apply?** **Not required** for schema correctness. **Optional** follow-up SQL for `platform_admin_full_access` if owner wants staging parity for authenticated admin PostgREST.

---

## 5. Read-only Production preflight SQL

Run immediately before authorized apply (expectations @ 2026-12-16):

```sql
-- P1: Table must not exist (first apply)
select to_regclass('public.platform_errors') is not null as platform_errors_exists;
-- Expected: false

-- P2: History informational
select exists (
  select 1 from supabase_migrations.schema_migrations where version = '202606070003'
) as migration_history_present;
-- Expected: false

-- P3: FK target
select to_regclass('auth.users') is not null as auth_users_exists;
-- Expected: true

-- P4: Admin helper (optional policy follow-up)
select to_regprocedure('public.is_platform_admin(uuid)') is not null as is_platform_admin_fn;
-- Expected: true

-- P5: No name collision
select count(*)::int as existing_policies
from pg_policies
where schemaname = 'public' and tablename = 'platform_errors';
-- Expected: 0

-- P6: Launch list alignment (informational)
-- App expects table in REQUIRED_LAUNCH_TABLES — no SQL check
```

**CLI (document only):**

```bash
npx supabase db query --remote=aehuszoadgqtbkxsliyy --read-only -f phase-10j-preflight.sql
```

---

## 6. Post-application verification

### 6.1 SQL (read-only)

```sql
select to_regclass('public.platform_errors') is not null as table_exists;

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'platform_errors'
order by ordinal_position;
-- Expect 11 columns per §1.1

select indexname from pg_indexes
where schemaname = 'public' and tablename = 'platform_errors'
order by indexname;
-- Expect 5 indexes (incl. pkey)

select policyname, cmd, roles::text
from pg_policies
where schemaname = 'public' and tablename = 'platform_errors'
order by policyname;
-- Expect 3 policies from base file (quoted names) unless owner applied follow-up

select relrowsecurity from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'platform_errors';
-- Expect true
```

### 6.2 Launch / HTTP (Production host only)

**Prerequisites:** [PR #25](https://github.com/zudon1226/music-data-base-/pull/25) merged and **`0a4df8b`** on Production ([10I](./phase-10i-production-launch-integrity-gate.md)).

```bash
curl -sS https://www.digitalmusicdatabase.com/api/launch/supabase-server-identity
curl -sS https://www.digitalmusicdatabase.com/api/launch/status | \
  node -e "let d='';process.stdin.on('data',c=>d+=c);process.stdin.on('end',()=>{const j=JSON.parse(d);const pe=j.tables?.find(t=>t.name==='platform_errors');console.log({ok:j.ok,platform_errors:pe});});"
```

| Phase | `platform_errors` launch row | Overall `ok` |
|-------|------------------------------|--------------|
| **After PR #25, before DDL** | **`ok: false`** (missing table) | **`false`** (expected) |
| **After DDL + PR #25** | **`ok: true`, `message: "Ready"`** | **`true`** iff no other failing required tables/buckets |

**Do not** infer from Preview/staging/local tests.

### 6.3 Application smoke (owner; no secrets in logs)

| Check | Expected |
|-------|----------|
| Authenticated `POST /api/platform/errors` with test message | **200** `{ ok: true }` — not `setupRequired: true` |
| `GET /api/platform/errors?scope=mine` | **200**, `errors` array (may be empty) |
| Unauthenticated POST | **401** |
| `node scripts/verify-public-beta-monitoring.mjs` (operator env → **Production** only when authorized) | Exit **0** |

---

## 7. Recovery and rollback

| Scenario | Guidance |
|----------|----------|
| Apply fails mid-script | Postgres runs statements sequentially; fix error and re-run — `IF NOT EXISTS` / `DROP POLICY IF EXISTS` idempotent |
| Wrong project | **Stop** — verify `serverProjectRef` before any DDL |
| Rollback (availability emergency) | `DROP TABLE public.platform_errors CASCADE;` — **loses diagnostic rows**; restores pre-apply launch **fail** for missing table |
| Partial policy state | Drop table or drop policies by name from pre-apply snapshot |

**Backup before apply:** N/A (no rows). Export policy list if re-applying after partial failure.

---

## 8. Documented apply commands (not executed in 10J)

**Recommended:** Supabase Dashboard → SQL → paste full file → run once on **`aehuszoadgqtbkxsliyy`**.

```bash
# Alternative (owner credentials; ON_ERROR_STOP)
psql "$PRODUCTION_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/202606070003_create_platform_errors.sql
```

**Avoid:** `supabase db push` without tail audit ([10B](./phase-10b-deep-database-parity.md)).

**Expected:** success; `platform_errors_exists` → **true**; three policies created.

---

## 9. Migration history recording

| Apply method | `schema_migrations.version = '202606070003'` |
|--------------|-----------------------------------------------|
| Supabase CLI **linked** migrate / repair recording approved by owner | Often **inserted automatically** |
| Dashboard **paste SQL only** | Often **absent** — DDL still applied |
| Manual history insert | **Separate ops decision** — **not** part of 10J; do **not** infer apply failure from absent row alone |

Use §6.1 SQL + launch probe as apply truth. Reconcile history when owner runs migration repair for the 14-row Production tail.

---

## 10. Acceptance matrix (Phase 10J)

| ID | Check | Verdict |
|----|-------|---------|
| MIG-SQL | Migration file fully reviewed | **PASS** |
| APP-TRACE | App read/write paths documented | **PASS** |
| STG-SCHEMA | Staging columns/indexes match file | **PASS** |
| STG-POLICY | Staging policies match file verbatim | **FAIL** (hardening drift — **CONDITIONAL** impact) |
| PRD-PREFLIGHT | Production preflight expectations documented | **PASS** |
| PRD-STATE | Production table/history absent (evidence) | **PASS** |
| PR-25 | Launch probe correction on Production | **BLOCKED** (PR open @ `b1fcb06`) |
| SAFE | Unmodified file safe to apply | **CONDITIONALLY SAFE** |
| EXEC | Authorized execution | **BLOCKED** |
| VIDEO-WS | `202612141200` | **Separate** — unchanged |
| BUCKET-WS | Bucket privacy | **Separate** — unchanged |
| PLAY | Google Play | **BLOCKED** (on hold) |

---

## Safety attestation

Read-only SQL on Production and staging; static analysis; no DDL/DML, history edits, merge, deploy, or credentials in this document. Unrelated WIP preserved.

---

## Related

- [phase-10i-production-launch-integrity-gate.md](./phase-10i-production-launch-integrity-gate.md)  
- [phase-10c-production-database-remediation-plan.md](./phase-10c-production-database-remediation-plan.md) §B  
- [public-beta-readiness-master-audit.md](./public-beta-readiness-master-audit.md)