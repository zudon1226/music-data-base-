# Phase 8W.25 — Support tickets permissions diagnosis and staging repair proposal

**Date (UTC):** 2026-12-15  
**Baseline release:** `5bee84ed56f3c9046e948325a63b6cd17653fe57` (`5bee84e`)  
**Staging ref:** `jzlegcbotqfzevtczwhx`  
**Production ref (no live access this phase):** `aehuszoadgqtbkxsliyy`  

**Boundaries:** Read-only code/migration inspection. **No** migrations applied, **no** DB writes, **no** Production access, **no** env/commits/deploys. Unrelated WIP preserved.

---

## 1. Observed failure (8W.24 live staging)

| Signal | Detail |
|--------|--------|
| Step | `user A create ticket` in `scripts/verify-public-beta-support.mjs` |
| Error text | `permission denied for table support_tickets` |
| Prior steps | Service-role **SELECT** on `support_tickets` **PASS**; temp user **sign-in PASS** |
| PostgreSQL class | **`42501` insufficient_privilege** on the **table** (not an RLS policy-violation message) |

**Interpretation:** The `authenticated` role (JWT after `signInWithPassword`) lacks sufficient **table-level** privilege for **INSERT** on `public.support_tickets` on staging, and/or staging never received the owner-scoped policies from the RLS hardening catalog. This is **not** explained by wrong `user_id` alone (that would typically surface as `new row violates row-level security policy` once INSERT is allowed).

---

## 2. Application authorization model (intended)

| Layer | Behavior |
|-------|----------|
| **API** `POST /api/support/tickets` | `requireMatchingUserId` + bearer token → `createSupportAuthenticatedClient(accessToken)` → insert with `user_id: auth.userId` |
| **API** `GET` | Same client; `user_id` filter; **no** `admin_notes` in user select |
| **Admin API** | `getSupabaseServerClient()` (service role) after `isAdminUserId` |
| **DB RLS (target)** | `owners_insert` / `owners_read` / `owners_update` with `user_id = auth.uid()`; `platform_admin_full_access` via `is_platform_admin()` |
| **Triggers** | `assign_support_ticket_number` (needs sequence `USAGE`); `support_tickets_block_user_admin_notes` strips `admin_notes` for non-admins |
| **Live verifier** | Authenticated anon client after password sign-in; inserts with `user_id` = created user id — **same JWT context as the user API path** (direct PostgREST, not HTTP route) |

**Conclusion:** Verifier uses the **intended authenticated user context**. Failure is **not** “wrong client type”; it is **database permissions / policy catalog** on staging.

---

## 3. Migration and grant history (repo evidence)

### 3.1 Table origin — `202606090002_phase7e_support_operations.sql`

- Creates `public.support_tickets` (RLS enabled).
- Named policies: insert/select/update with `user_id = auth.uid()` (+ admin helpers).
- **`grant select, insert, update, delete on public.support_tickets to authenticated`**.

### 3.2 RLS hardening — `202607140003` / `202607140004`

- **Revokes all** on each public table from `anon` and `authenticated`, then **re-grants** `select, insert, update, delete` to `authenticated` for **owned** tables (`004` skips tables not owned by `current_user`).
- Drops prior policies; installs `platform_admin_full_access` (admin-only default), then adds catalog policies including:

```sql
('support_tickets', 'owners_insert', 'insert', 'authenticated', null, 'user_id = auth.uid()'),
('support_tickets', 'owners_read', 'select', 'authenticated', 'user_id = auth.uid()', null),
('support_tickets', 'owners_update', 'update', 'authenticated', 'user_id = auth.uid()', 'user_id = auth.uid()'),
```

### 3.3 Public beta extension — `202609131400_public_beta_support_tickets.sql`

- **Alters** columns, constraints, triggers, storage bucket policies.
- Creates **`support_ticket_number_seq`** and `assign_support_ticket_number()` using `nextval(...)`.
- **Does not** re-assert table **GRANTs** or **owners_\*** policies.

### 3.4 Gap: sequence grants

Hardening migrations grant **existing** sequences at migration time. `support_ticket_number_seq` is created **later** in `202609131400` with **no** `grant usage ... to authenticated` in that file. After INSERT is permitted, a missing sequence grant could cause a **second** failure (often mentioning the **sequence**). Staging’s reported error points to the **table** first.

---

## 4. Root cause classification

| # | Hypothesis | Assessment |
|---|------------|------------|
| **1** | Missing table/schema privileges for `authenticated` | **Primary — consistent with error text.** Staging likely missing `INSERT` (and possibly `SELECT`/`UPDATE`) on `support_tickets` after partial deploy or skipped hardening on non-owned table. |
| **2** | Missing/incorrect `owners_insert` RLS | **Possible companion** if hardening dropped phase7e policies without installing `owners_insert`. Would matter after grants restored. |
| **3** | Incorrect authenticated context in verifier | **Ruled out** — sign-in succeeded; inserts use signed-in client and matching `user_id`. |
| **4** | Route vs staging schema mismatch | **Partial** — API sends `title`/`body`; verifier relies on triggers to backfill. That affects NOT NULL/triggers, **not** `permission denied for table`. |
| **5** | Other permission issue | **Secondary:** missing **`USAGE` on `support_ticket_number_seq`** for `authenticated` (repo gap post-`202609131400`). |

**Do not** “grant INSERT to public” or bypass RLS. The model is: **table grants for `authenticated`** + **owner-scoped RLS** + **admin policy** + **anon denied**.

---

## 5. Safe environment comparison (read-only)

| Comparison | Result |
|------------|--------|
| Production vs staging schema identity | **Not assumed equal.** No Production queries run. |
| Staging live symptom | Table exists (service-role read works); authenticated **INSERT** denied at privilege layer. |
| Production behavior | **Unverified here.** Owner should confirm Production allows authenticated ticket create via app or policy audit before applying reconciliation broadly. |
| Migration history on staging | **Not queried** (would require credentials). Owner should compare `supabase_migrations.schema_migrations` / dashboard history for `202607140004` and `202609131400`. |

**Owner read-only SQL (staging SQL editor, no PII):**

```sql
-- Table privileges (no row data)
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'support_tickets'
order by grantee, privilege_type;

-- Policies (no row data)
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'support_tickets'
order by policyname;

-- Sequence privileges (if sequence exists)
select grantee, privilege_type
from information_schema.role_usage_grants
where object_schema = 'public' and object_name = 'support_ticket_number_seq';
```

---

## 6. Proposed repair (prepared, **not applied**)

### 6.1 Migration file (shared history)

**Path:** `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql`

**Actions:**

| Object | Change |
|--------|--------|
| `public.support_tickets` | `revoke` from `anon`/`public`; **`grant select, insert, update` to `authenticated`**; `grant all` to `service_role`; enable RLS |
| Policies | Idempotent replace: `platform_admin_full_access`, `owners_insert`, `owners_read`, `owners_update` (same rules as `202607140004` catalog) |
| `public.support_ticket_number_seq` | If present: `grant usage, select` to `authenticated` |

**Unauthorized users remain blocked:**

- **`anon`:** no table grants; no insert policies.
- **`authenticated`:** INSERT/UPDATE only when `user_id = auth.uid()`; SELECT own rows only (admins via `is_platform_admin()`).
- **Cross-user access:** unchanged RLS; verifier already expects blocked reads for other users.
- **No `DELETE` for owners** in this repair (matches hardened catalog; admin delete via admin policy / service role).

**Rollback:** Re-run prior policy set from backup or restore from snapshot; reverting only this file without snapshot is manual (drop policies + restore grants from audit queries in §5).

**Staging vs Production:**

- **Belongs in shared migration history** (fixes repo gap for sequence + documents grants).
- **Apply first on staging** `jzlegcbotqfzevtczwhx` after owner review.
- **Production** only after owner confirms Production exhibits the same privilege gap **or** as part of normal release after staging proof.

### 6.2 Focused test (static)

**Path:** `lib/support-tickets-db-contract.test.mjs`  
**Command:** `node lib/support-tickets-db-contract.test.mjs`  
**Exit observed this phase:** **0**

---

## 7. Post-authorization verification plan (staging only)

**Runtime:** Node **v22.23.5+**  
**Env:** `MDB_SUPPORT_VERIFY_STAGING=1` (merges `.env.staging.local`; ref guard blocks Production)

| Step | Command / check | Expected |
|------|-------------------|----------|
| 1 | Apply migration on **staging** only (Supabase SQL or `supabase db push` scoped to staging project) | Success |
| 2 | `node lib/support-tickets-db-contract.test.mjs` | Exit **0** |
| 3 | `node lib/platform-error-reporting.redaction.test.mjs` | Exit **0** |
| 4 | Cleared env: `NEXT_PUBLIC_SUPABASE_URL= SUPABASE_SERVICE_ROLE_KEY= NEXT_PUBLIC_SUPABASE_ANON_KEY= node scripts/verify-public-beta-support.mjs` | Exit **0**, live SKIP |
| 5 | `MDB_SUPPORT_VERIFY_STAGING=1 node scripts/verify-public-beta-support.mjs` | Exit **0** |
| 6 | Live expectations | **PASS** create temp users, sign-in, **user A create ticket**, cross-user blocked, attachment RLS, unauth blocked, **temp test data cleaned up** |
| 7 | Optional | `node scripts/verify-public-beta-monitoring.mjs` with staging env (no Production `VERIFY_BASE_URL`) |

**Explicit prohibitions:** No Production Supabase URL in live env; no service-role ticket tests on Production; no browsing real user tickets.

**Optional app-path check (staging Preview deployment):** Authenticated `POST /api/support/tickets` with bearer token after same migration — confirms HTTP path + RLS alignment.

---

## 8. Owner authorization requirements

Before any database change:

1. **Confirm diagnosis** using §5 read-only SQL on **staging** (grants + policies + sequence).
2. **Review** `202612152030_reconcile_support_tickets_authenticated_access.sql` in dashboard diff.
3. **Authorize apply on staging only** (`jzlegcbotqfzevtczwhx`).
4. **Re-run** §7 verifier matrix on Node 22.
5. **Separately** confirm Production `NEXT_PUBLIC_SUPABASE_URL` ref **`aehuszoadgqtbkxsliyy`** in Vercel UI (8W.23/8W.24 carryover) — no decrypted env export.
6. **Production migration** only after staging live verifier **PASS** and explicit Production rollout approval.

---

## 9. Verdict

### **CONDITIONAL**

| Item | Status |
|------|--------|
| Root cause identified | **Yes** — staging `authenticated` **table INSERT privilege** (and likely policy catalog) mismatch; sequence grant gap in repo |
| Verifier / app model | **Aligned** — not a false positive from wrong auth context |
| Repair prepared | **Yes** — migration + static contract test; **not applied** |
| Live staging green | **No** — blocked until owner applies staging migration |

**Evidence strength:** High for privilege-layer failure (exact error + service-role read vs authenticated insert). Medium for missing `owners_insert` until owner runs §5 SQL on staging.