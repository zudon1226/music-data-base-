# Phase 8W.30 — Staging migration-history repair execution

**Date (UTC):** 2026-12-15  
**Authorized operation:** History-only  
`npx supabase migration repair 202612152030 --status applied --remote=jzlegcbotqfzevtczwhx`  
**Staging ref:** `jzlegcbotqfzevtczwhx`  
**Prior authorization:** Owner chat (Phase 8W.29 preflight **PASS**)

**Boundaries:** Staging only. No `db push`, no migration SQL, no Production, no env/commits/deploy.

---

## 1. Final verdict

### **BLOCKED**

History repair **was not completed** in this environment. Supabase CLI **authentication is unavailable** (non-interactive agent; no stored access token). Remote history row **`202612152030`** was **not** registered via CLI in this phase.

---

## 2. Preconditions completed

| Step | Result |
|------|--------|
| 1. Repository root | `<repo>` |
| 2. CLI version | **3.6.0** (`npx supabase --version`) |
| 3. Staging env identity | `.env.staging.local` → **`jzlegcbotqfzevtczwhx`** (URL parsed; value not logged) |
| 4. Dashboard ref (operator) | **Must confirm visually** in Supabase Dashboard before repair — not substitutable by agent |

---

## 3. Authentication (step 5–6)

| Action | Result |
|--------|--------|
| `npx supabase projects list` | **`AccessTokenRequiredError`** |
| `~/.supabase/access-token` | **Absent** |
| `npx supabase login` (interactive) | **`LoginMissingTokenError`** — non-TTY; automatic login blocked |

**Owner action required:** In a **local interactive terminal** (not this agent):

```bash
cd <repo>
npx supabase login
```

Complete browser/device auth **privately**. Do **not** paste tokens into chat or docs.

Then re-run repair (§5) from the same machine where login succeeded.

---

## 4. Remote target (step 6–7)

**Not executed successfully** (auth failure). Partial CLI output from earlier attempt in this repo:

```text
Target: project jzlegcbotqfzevtczwhx
```

**Expected after login:**

```bash
npx supabase migration list --remote=jzlegcbotqfzevtczwhx
```

Confirm local `202612152030` shows as **not applied** on remote before repair (per 8W.29: version **absent**).

---

## 5. Repair command (step 8 — NOT EXECUTED)

**Exact authorized command** (no `--yes` unless CLI prompts and owner confirms):

```bash
npx supabase migration repair 202612152030 \
  --status applied \
  --remote=jzlegcbotqfzevtczwhx
```

**Syntax note:** Use `--remote=jzlegcbotqfzevtczwhx` (equals form). Space-separated `--remote jzlegcbotqfzevtczwhx` can error as ambiguous operand (CLI 3.6.0).

**Not run:** `db push`, migration SQL file, manual `INSERT` into `schema_migrations`.

---

## 6. Post-repair verification (steps 10–11 — pending)

After successful repair from an authenticated CLI:

### 10. History row exactly once

```bash
npx supabase migration list --remote=jzlegcbotqfzevtczwhx
```

Expect `202612152030` **applied** on remote, **once**.

Optional read-only SQL (Supabase SQL Editor, staging project only):

```sql
select version, name
from supabase_migrations.schema_migrations
where version = '202612152030';
```

Expect **exactly one row**.

### 11. Grants and policies unchanged

Read-only catalog check (no ticket data):

```sql
select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'support_tickets'
  and grantee in ('authenticated', 'anon')
order by 1, 2;

select policyname, cmd
from pg_policies
where schemaname = 'public' and tablename = 'support_tickets'
order by policyname;
```

**Expected (unchanged from 8W.27 / 8W.29):**

- `authenticated`: INSERT, SELECT, UPDATE
- `anon`: no grants
- Policies: `owners_insert`, `owners_read`, `owners_update`, `platform_admin_full_access`

---

## 7. Evidence recorded this phase

| Item | Evidence |
|------|----------|
| Repair executed | **No** |
| CLI auth | **Blocked** |
| History row `202612152030` | **Not verified present** (repair not run) |
| DDL regression check | **Not run** (blocked on repair) |

---

## 8. Path to **PASS**

1. Owner: `supabase login` in interactive terminal.  
2. Dashboard: confirm project ref **`jzlegcbotqfzevtczwhx`**.  
3. Run §4 `migration list` → confirm `202612152030` pending/absent on remote.  
4. Run §5 repair; approve CLI prompt if shown (do not blind `--yes` on unexpected operations).  
5. Run §6 verification → history **once**, grants/policies **unchanged**.  
6. Append results to this document or open **8W.30 follow-up** with exit codes and verification output (no secrets).

**PASS criteria:** History row verified **exactly once**; permissions/policies match §6.11 expected state.