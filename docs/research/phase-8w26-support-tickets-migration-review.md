# Phase 8W.26 — Final staging migration review (`support_tickets`)

**Date (UTC):** 2026-12-15  
**Prior phase:** [phase-8w25-support-tickets-rls-diagnosis.md](./phase-8w25-support-tickets-rls-diagnosis.md)  
**Migration under review:** `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql`  
**Staging ref (expected):** `jzlegcbotqfzevtczwhx`  
**Production ref (do not connect):** `aehuszoadgqtbkxsliyy`  
**Release baseline:** `5bee84ed56f3c9046e948325a63b6cd17653fe57`

**Boundaries:** Read-only review. **No** migration apply, **no** DB writes, **no** live verifier, **no** Production access, **no** env/commits/deploys.

---

## 1. Executive summary

| Question | Answer |
|----------|--------|
| Safe to present for **owner authorization**? | **Yes** — with mandatory staging preflight (§5) and apply **only** on `jzlegcbotqfzevtczwhx`. |
| Scope limited to `support_tickets` + sequence? | **Yes** — no other tables/functions/roles touched. |
| Matches app authorization model? | **Yes** — user JWT path + service-role admin path unchanged. |
| Idempotent? | **Yes** — `drop policy if exists` + guarded sequence block. |

### Verdict: **PASS**

One **non-blocking** note: the migration grants `select, insert, update` but does **not** `revoke delete` from `authenticated` if an older migration left DELETE granted; RLS still blocks non-admin DELETE (no user delete policy). Optional hardening in a follow-up: `revoke delete on public.support_tickets from authenticated`.

---

## 2. Statement-by-statement migration review

| # | Statement | Safety assessment |
|---|-----------|-------------------|
| 1–2 | `revoke all … from anon`; `revoke all … from public` | **Intended.** Denies default/public/anon table access. |
| 3 | `grant select, insert, update … to authenticated` | **Intended.** Minimum privileges for user API (read own, create, update own e.g. `screenshot_path`). **No INSERT for other users** without passing RLS `with check`. |
| 4 | `grant all … to service_role` | **Standard.** Admin/list/delete paths use server client; unchanged pattern. |
| 5 | `alter table … enable row level security` | **Safe/idempotent.** Ensures RLS on even if already enabled. |
| 6–13 | `drop policy if exists` (legacy names + `owners_*` + `platform_admin_full_access`) | **Reconciliation.** Prevents duplicate/conflicting policies before recreate. Does **not** touch other tables. |
| 14–18 | `create policy platform_admin_full_access` `for all` … `is_platform_admin()` | **Matches hardened catalog.** Admin DB principal aligned with existing `public.is_platform_admin()` used across migrations. App admin routes still gate with `isAdminUserId` **before** service role. |
| 19–22 | `owners_insert` with `check (user_id = auth.uid())` | **Core control.** Authenticated INSERT cannot assign tickets to another user. |
| 23–26 | `owners_read` / `owners_update` with `user_id = auth.uid()` | **Owner isolation.** Cross-user read/update denied unless admin policy applies. |
| 27–36 | Sequence block: revoke anon/public; `grant usage, select` to `authenticated`; `grant all` to `service_role`; guarded by `to_regclass` | **Limited scope.** Only `support_ticket_number_seq`; required for `assign_support_ticket_number()` trigger on user INSERT. No `UPDATE` on sequence for users beyond usage/select. |

**Not changed:** `support_ticket_messages`, storage policies, triggers (`support_tickets_block_user_admin_notes`, `assign_support_ticket_number`), functions, other tables.

**Idempotency:** Re-run drops the same policy names and recreates them; grants are re-applied; sequence block is conditional.

---

## 3. Security properties (explicit)

| Property | Enforced by |
|----------|-------------|
| `anon` denied | Revoke + no anon policies |
| No cross-user ticket creation | `owners_insert` `with check (user_id = auth.uid())` |
| No cross-user read/update (users) | `owners_read` / `owners_update` |
| Admin full access | `platform_admin_full_access` + app-layer `isAdminUserId` on admin routes |
| No client service-role | App unchanged — anon key + user JWT only for user routes |
| `admin_notes` | Still cleared by trigger for non-admins (`202609131400`) |
| Legitimate restrictions preserved | Does not disable RLS; does not grant to `anon`; does not add permissive public policies |

---

## 4. Application compatibility

| Path | Client | DB expectation | Migration alignment |
|------|--------|----------------|---------------------|
| `POST/GET /api/support/tickets` | `createSupportAuthenticatedClient(accessToken)` — anon key + **user JWT** | INSERT/SELECT/UPDATE as `authenticated` with `user_id = auth.uid()` | **Match** |
| User insert payload | `user_id: auth.userId` after `requireMatchingUserId` | Same uid as JWT `auth.uid()` | **Match** |
| Screenshot upload | `getSupabaseServerClient()` for storage; user client for `screenshot_path` update with `.eq("user_id", auth.userId)` | User UPDATE on own row | **Match** (`owners_update`) |
| `GET/PATCH /api/admin/support/tickets` | `getSupabaseServerClient()` after `isAdminUserId` | Service role bypasses RLS | **Unchanged** — migration does not restrict service_role |
| Account deletion cleanup | Service role deletes tickets (`lib/account-deletion-service.ts`) | `service_role` ALL | **Unchanged** |

`createSupportAuthenticatedClient` uses library URL + anon key with `Authorization: Bearer <access_token>` — standard Supabase **authenticated** role. No service-role key in browser.

**Admin model note:** HTTP admin authorization is **`isAdminUserId`** (roles/profile/owner). Database admin policy is **`public.is_platform_admin()`**. These are the established paired layers; this migration does not widen either.

---

## 5. Staging-only preflight SQL (read-only)

### 5.1 Abort gate (human + optional check)

**Before running any SQL:**

1. Open Supabase Dashboard and confirm the project URL contains ref **`jzlegcbotqfzevtczwhx`**.
2. **Abort** if ref is **`aehuszoadgqtbkxsliyy`** or unknown.

Optional local check (no DB): ensure `.env.staging.local` `NEXT_PUBLIC_SUPABASE_URL` parses to ref `jzlegcbotqfzevtczwhx` (do not print URL values in reports).

### 5.2 Table privileges (no row data)

```sql
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'support_tickets'
order by grantee, privilege_type;
```

### 5.3 RLS and policies (no row data)

```sql
select c.relname, c.relrowsecurity, c.relforcerowsecurity
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'support_tickets';

select policyname, cmd, roles::text, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'support_tickets'
order by policyname;
```

### 5.4 Sequence privileges

```sql
select sequence_schema, sequence_name, privilege_type, grantee
from information_schema.role_usage_grants
where object_schema = 'public'
  and object_name = 'support_ticket_number_seq'
order by grantee, privilege_type;
```

### 5.5 Migration history (schema names only)

```sql
select version, name
from supabase_migrations.schema_migrations
where version in (
  '202606090002',
  '202607140003',
  '202607140004',
  '202609131400',
  '202612152030'
)
or name ilike '%support%ticket%'
order by version;
```

### 5.6 Row count sanity (no content)

```sql
select count(*) as support_ticket_row_count from public.support_tickets;
```

Do **not** `select *` from `support_tickets` or attachments metadata that could expose subjects/descriptions.

---

## 6. Expected before / after (staging)

| Check | Before (likely, per 8W.24) | After migration |
|-------|---------------------------|-----------------|
| `authenticated` INSERT on table | **Missing** or ineffective | **Present** |
| `authenticated` SELECT/UPDATE | May be missing | **Present** |
| `anon` privileges | Ideally none | **Revoked** |
| Policies | Legacy names and/or missing `owners_*` | `owners_insert`, `owners_read`, `owners_update`, `platform_admin_full_access` |
| RLS enabled | Expected true | **true** |
| Sequence `USAGE` for `authenticated` | **Likely missing** | **usage, select** if sequence exists |
| User create ticket (live verifier) | **FAIL** `permission denied for table` | Expected **PASS** |
| Cross-user access | Should block | Still blocks |
| Production | **Not targeted in this phase** | Apply only after staging proof + separate Production approval |

---

## 7. Rollback and risk assessment

| Risk | Mitigation |
|------|------------|
| Wrong project | Dashboard ref gate + staging-only apply |
| Policy too permissive | Policies match `202607140004` catalog; no anon grants |
| Policy too strict | Service role admin path unchanged |
| Sequence block on missing sequence | `to_regclass` guard — no-op if absent |
| Rollback | Snapshot/backup before apply; or restore prior policies/grants from preflight query results |

**Residual:** If `authenticated` still holds legacy **DELETE** grant, non-admins remain blocked by RLS (no owner delete policy). Optional follow-up revoke DELETE for hygiene.

---

## 8. Local tests run (this phase)

| Command | Node | Exit |
|---------|------|------|
| `node lib/support-tickets-db-contract.test.mjs` | v22.23.5 (workspace) | **0** |
| `node lib/platform-error-reporting.redaction.test.mjs` | same | **0** |

Live verifier **not** run (per phase boundary).

---

## 9. Owner authorization — apply and verify (after separate approval)

**Do not execute until owner signs off on preflight results.**

### 9.1 Apply migration (staging only)

Use one of:

- Supabase Dashboard → SQL → paste contents of `202612152030_reconcile_support_tickets_authenticated_access.sql` on project **`jzlegcbotqfzevtczwhx`**, or  
- `supabase db push` / migration pipeline **explicitly targeted** at staging (never Production in this step).

Re-run §5.2–5.5 read-only queries to confirm post-state.

### 9.2 Live verification (staging only, Node 22+)

```bash
# Static (no staging credentials required)
NEXT_PUBLIC_SUPABASE_URL= SUPABASE_SERVICE_ROLE_KEY= NEXT_PUBLIC_SUPABASE_ANON_KEY= \
  node lib/support-tickets-db-contract.test.mjs

NEXT_PUBLIC_SUPABASE_URL= SUPABASE_SERVICE_ROLE_KEY= NEXT_PUBLIC_SUPABASE_ANON_KEY= \
  node scripts/verify-public-beta-support.mjs

# Live staging (requires .env.staging.local; refuses Production ref)
MDB_SUPPORT_VERIFY_STAGING=1 node scripts/verify-public-beta-support.mjs
```

**Success criteria:** Exit **0** on live run; **PASS** temp user create/sign-in/**user A create ticket**/cleanup; no Production URL/ref.

### 9.3 Production

Separate decision after staging live **PASS** and Vercel confirmation that Production URL ref is **`aehuszoadgqtbkxsliyy`**.

---

## 10. Owner authorization requirements (checklist)

- [ ] Staging dashboard ref **`jzlegcbotqfzevtczwhx`** confirmed  
- [ ] Preflight SQL (§5) executed; results reviewed  
- [ ] Migration SQL reviewed statement-by-statement (§2)  
- [ ] Authorized apply on **staging only**  
- [ ] Node 22 live verifier **PASS**  
- [ ] Production rollout explicitly approved later (if needed)

---

## 11. Safe to present?

**Yes.** The migration is **narrow**, **idempotent**, and **consistent** with the application’s user JWT and service-role admin split. Present to owner for staging apply with mandatory preflight and post-apply live verifier on Node 22. **Stop before execution** until checklist §10 is satisfied.