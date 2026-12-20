# Phase 8W.28 — Staging migration-history reconciliation audit

**Date (UTC):** 2026-12-15  
**Migration:** `202612152030_reconcile_support_tickets_authenticated_access.sql`  
**Staging ref:** `jzlegcbotqfzevtczwhx`  
**Production ref:** `aehuszoadgqtbkxsliyy` — **not** accessed  
**Prior execution:** [phase-8w27-staging-support-tickets-migration.md](./phase-8w27-staging-support-tickets-migration.md)

**Boundaries:** Read-only investigation. **No** `migration repair`, **no** `schema_migrations` writes, **no** SQL re-apply, **no** Production, **no** file/env/commit/deploy changes.

---

## 1. Repository Supabase workflow

| Item | Finding |
|------|---------|
| Migration directory | `supabase/migrations/*.sql` (timestamp prefix = version id) |
| Repo `config.toml` | **Not present** in tree (CLI defaults / remote linking only) |
| npm scripts | No dedicated `supabase db push` script; verifiers reference migrations statically |
| Local migration file | `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql` (**untracked** in git; **2,412** bytes; SHA-256 `be90fc593b1ea354ad978d22a7b376504fc315f5dae1c42f8061c65f9422c6a7`) |
| Apply in 8W.27 | SQL read from **this same path** at apply time; **no subsequent edits** detected in working tree |
| Related prior version on staging | `202612141200` (video catalog RLS) — **already in** staging history |

**Pinned CLI reference:** `supabase/.temp/cli-latest` → **v3.6.0** (matches `npx supabase --version` **3.6.0** in this environment).

---

## 2. Supported reconciliation method (documented)

Per **Supabase CLI 3.6.0** (`supabase migration repair --help`):

- **Purpose:** “Repair the **migration history table**.”
- **Flag:** `--status applied` (or `reverted`) on one or more **version** arguments.
- **Target:** `--remote` or `--remote=<ref|branch|url>` for hosted DB (not local).

**Contrast — `supabase db push`:** Applies migration **SQL files** that are missing from history. **Not** the correct tool when DDL is already applied manually.

**Repo audit precedent:** [production-upload-migration-gap-report.md](../audits/production-upload-migration-gap-report.md) §5.1 — `schema_migrations` is an **apply log**; SQL Editor / manual apply **does not** insert rows; owner may **repair** history after schema parity.

---

## 3. Current staging migration-history status (read-only)

**Connection gate:** `NEXT_PUBLIC_SUPABASE_URL` ref = **`jzlegcbotqfzevtczwhx`** before read-only queries.

| Check | Result |
|-------|--------|
| Row for `202612152030` | **ABSENT** |
| Versions ≥ `202612141200` | **`202612141200`** only (`name` column **null**) |
| Total `schema_migrations` rows | **111** |
| DDL parity (sanity) | `authenticated` on `support_tickets`: **INSERT, SELECT, UPDATE** (matches post-8W.27 state) |

**Conclusion:** Migration **SQL is live** on staging; **history is out of sync** for `202612152030`.

---

## 4. Local file vs applied SQL

| Question | Answer |
|----------|--------|
| File exists locally? | **Yes** |
| Matches what was applied? | **Yes** — 8W.27 executed the contents of this file unchanged; file unchanged since apply |
| Idempotent if re-run? | **Yes** (drops/recreates same policies; re-grants) — but **avoid** re-run via `db push` when repair suffices |

---

## 5. Is registration required?

| Perspective | Required? |
|-------------|-------------|
| **Runtime / RLS / support tickets** | **No** — 8W.27 live verifier **PASS** with current DDL |
| **Supabase CLI workflow** | **Yes (recommended)** — without a history row, `supabase migration list` / `db push` treats `202612152030` as **pending** and would **execute the SQL again** |
| **Team / release hygiene** | **Yes (recommended)** — prevents duplicate-apply attempts and documents staging parity |

---

## 6. Proposed registration operation

### 6.1 Supported command (do **not** run in this phase)

From repo root, after project targeting verification (§7):

```bash
npx supabase migration repair 202612152030 \
  --status applied \
  --remote jzlegcbotqfzevtczwhx
```

(Alternate: link CLI to staging, verify linked ref, then `npx supabase migration repair 202612152030 --status applied --remote`.)

### 6.2 Exact effect

| Action | Happens? |
|--------|----------|
| Inserts/updates row in `supabase_migrations.schema_migrations` for version `202612152030` with status **applied** | **Yes** (per CLI description) |
| Re-executes migration SQL file | **No** — repair is **history-only** |
| Modifies `support_tickets` grants/policies | **No** (via repair alone) |

### 6.3 Risks

| Risk | Mitigation |
|------|------------|
| **Wrong project** (Production) | **Abort** unless dashboard + `--remote` + env ref = **`jzlegcbotqfzevtczwhx`** |
| **Duplicate SQL execution** | Use **`migration repair`**, not **`db push`**, for this version |
| **Double repair** | Second repair may error on duplicate version — run once after verification |
| **`db push` before repair** | Would **re-run** SQL (likely harmless but unnecessary); repair first |
| **History conflicts** | `202612141200` already applied; `202612152030` is the only gap between local `202612*` files and history |

---

## 7. Project-target verification (before any repair)

Owner/operator must confirm **all** before registration:

1. Supabase Dashboard URL shows project ref **`jzlegcbotqfzevtczwhx`**.
2. `.env.staging.local` `NEXT_PUBLIC_SUPABASE_URL` parses to **`jzlegcbotqfzevtczwhx`** (not `aehuszoadgqtbkxsliyy`).
3. Read-only SQL: `select version from supabase_migrations.schema_migrations where version = '202612152030'` → **no row** (precondition).
4. Read-only SQL: `authenticated` grants on `support_tickets` include **INSERT** (DDL already applied).
5. CLI: `npx supabase migration list --remote jzlegcbotqfzevtczwhx` shows local `202612152030` as **not** applied on remote (optional corroboration).

**Abort** if any check indicates Production or missing DDL parity.

---

## 8. Owner authorization

| Operation | Authorization |
|-----------|----------------|
| This audit (read-only) | Complete |
| `migration repair … --status applied` on staging | **Separate explicit owner authorization** required (mutates `schema_migrations` only) |
| `db push` / SQL re-apply | **Not** recommended for this version; not authorized in this audit |

Suggested authorization phrase:

> I authorize `supabase migration repair 202612152030 --status applied` on staging `jzlegcbotqfzevtczwhx` only.

---

## 9. Post-registration verification (after future repair; not executed here)

Read-only:

```sql
select version, name
from supabase_migrations.schema_migrations
where version = '202612152030';
```

Optional: `npx supabase migration list --remote jzlegcbotqfzevtczwhx` — remote shows `202612152030` applied.

Re-run live support verifier only if repair unexpectedly failed or DDL was touched — **not** required for history-only repair.

---

## 10. Verdict

### **CONDITIONAL**

| Criterion | Status |
|-----------|--------|
| History row `202612152030` on staging | **Missing** (registration **recommended**) |
| DDL already applied | **Confirmed** |
| `migration repair --status applied` appropriate | **Yes** |
| Safe if targeted correctly | **Yes** (history metadata only; **does not** re-run SQL) |
| Blocked on execution | **Yes** — stop until owner authorizes repair; **do not** use `db push` for this version without repair or dry-run review |

**Safe to present for owner authorization:** **Yes** — register with `migration repair`, not `db push`, after §7 checks.