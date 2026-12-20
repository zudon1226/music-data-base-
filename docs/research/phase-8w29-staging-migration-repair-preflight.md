# Phase 8W.29 — Staging migration-history repair preflight

**Date (UTC):** 2026-12-15  
**Basis:** [phase-8w28-staging-migration-history-audit.md](./phase-8w28-staging-migration-history-audit.md)  
**Migration:** `202612152030_reconcile_support_tickets_authenticated_access.sql`  
**Version id:** `202612152030`  
**Target staging ref:** `jzlegcbotqfzevtczwhx`  
**Production ref (forbidden):** `aehuszoadgqtbkxsliyy`

**Boundaries:** Read-only. **No** `migration repair`, **no** `db push`, **no** SQL, **no** Production, **no** env/commits/deploy. **Repair not executed.**

---

## 1. Final verdict

### **PASS**

All preflight stop conditions are clear. The proposed `migration repair` command is **ready to present** for separate owner authorization. Execution remains **BLOCKED** until that authorization is recorded.

---

## 2. Independent project ref verification

| Check | Method | Result |
|-------|--------|--------|
| Staging env URL ref | Parse `.env.staging.local` `NEXT_PUBLIC_SUPABASE_URL` (value not logged) | **`jzlegcbotqfzevtczwhx`** |
| Staging browser identity | `NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY` | **`preview-staging`** (consistent with staging lock) |
| Production ref mismatch | Compare to `aehuszoadgqtbkxsliyy` | **No match** — OK |
| CLI explicit remote target | `npx supabase migration list --remote jzlegcbotqfzevtczwhx` (failed auth only) | CLI printed **`Target: project jzlegcbotqfzevtczwhx`** |
| Read-only DB catalog | `pg` client via staging `DATABASE_URL` after public-ref gate | **Connected**; grants/history consistent with 8W.27 |

**Note:** Repo has **no** `supabase/config.toml` or checked-in `project-ref` link file. **Do not** rely on an implicit linked project. Use **`--remote jzlegcbotqfzevtczwhx`** on the repair command and re-verify dashboard ref immediately before execution.

**Supabase CLI login:** Not configured in this environment (`AccessTokenRequiredError` for remote list). Owner/operator must run repair from an authenticated CLI session or with `SUPABASE_ACCESS_TOKEN` set — **repair itself** still requires remote DB credentials per CLI.

---

## 3. Remote migration history (read-only)

| Check | Result |
|-------|--------|
| `202612152030` in `supabase_migrations.schema_migrations` | **ABSENT** |
| `202612141200` recorded | **Present** |
| Versions in `202612*` on remote (≥ `202612141200`) | **`202612141200` only** |

**Ordering / conflict:** Local repo has exactly two `202612*` files: `202612141200` then `202612152030`. Remote history already includes **`202612141200`**; **`202612152030`** is the sole gap. **No** duplicate version row risk unless repair is run twice. **No** need to reorder versions.

---

## 4. Migration file integrity

| Field | Value |
|-------|-------|
| Path | `supabase/migrations/202612152030_reconcile_support_tickets_authenticated_access.sql` |
| Exists | **Yes** |
| Size | **2,412** bytes |
| SHA-256 (this preflight) | `be90fc593b1ea354ad978d22a7b376504fc315f5dae1c42f8061c65f9422c6a7` |
| SHA-256 (Phase 8W.28 record) | **Same** |
| Phase 8W.27 apply | SQL read from this path at apply time; file unchanged since |

**Stop condition “hash differs”:** **Not triggered.**

---

## 5. DDL state vs 8W.27 expectations (read-only)

### 5.1 Table grants (`support_tickets`)

| grantee | privilege_type | Expected | OK |
|---------|----------------|----------|-----|
| `authenticated` | INSERT | Yes | **Yes** |
| `authenticated` | SELECT | Yes | **Yes** |
| `authenticated` | UPDATE | Yes | **Yes** |
| `authenticated` | DELETE | No | **Absent** |
| `anon` | any | No | **No rows** (none) |

### 5.2 Policies

| policyname | cmd | Expected |
|------------|-----|----------|
| `owners_insert` | INSERT | **Present** |
| `owners_read` | SELECT | **Present** |
| `owners_update` | UPDATE | **Present** |
| `platform_admin_full_access` | ALL | **Present** |

**Stop condition “grants or policies differ”:** **Not triggered.**

---

## 6. CLI version and syntax

| Item | Value |
|------|-------|
| Installed CLI (`npx supabase --version`) | **3.6.0** |
| Pinned in `supabase/.temp/cli-latest` | **v3.6.0** |
| Command family | `supabase migration repair` |
| Documented purpose | “Repair the **migration history table**.” |
| Required flags | `--status applied` + `--remote=<ref>` (or linked remote with verified ref) |
| Unsupported / ambiguous syntax | **None identified** for this use case |

### 6.1 History-only confirmation

| Operation | Executes migration SQL? |
|-----------|-------------------------|
| `migration repair … --status applied` | **No** — updates history metadata only (CLI description) |
| `db push` (avoid for this version) | **Yes** — would run pending SQL files |

---

## 7. Exact proposed command (NOT EXECUTED)

Run from repository root **only after** §8 authorization and dashboard ref check:

```bash
npx supabase migration repair 202612152030 \
  --status applied \
  --remote jzlegcbotqfzevtczwhx
```

**Prerequisites at execution time:**

1. `supabase login` or valid `SUPABASE_ACCESS_TOKEN`
2. Database password for remote project if CLI prompts (`--password` or linked credentials)
3. Dashboard URL confirms **`jzlegcbotqfzevtczwhx`**

**Post-repair read-only verify (separate step):**

```sql
select version, name
from supabase_migrations.schema_migrations
where version = '202612152030';
```

Expected: **one row**; DDL unchanged (grants/policies as §5).

---

## 8. Authorization gate

| Gate | Status |
|------|--------|
| Preflight (this phase) | **PASS** |
| Owner authorizes **history repair only** on staging | **Required — not received in this phase** |
| Owner authorizes SQL re-apply / `db push` for `202612152030` | **Not required; not requested** |

**Suggested authorization text:**

> I authorize `npx supabase migration repair 202612152030 --status applied --remote jzlegcbotqfzevtczwhx` on staging only.

**Immediate abort if:** ref ≠ `jzlegcbotqfzevtczwhx`, version already present, file hash changes, or grants/policies regress before repair.

---

## 9. Stop conditions summary

| Stop condition | Triggered? |
|----------------|------------|
| Project ref not `jzlegcbotqfzevtczwhx` | **No** |
| Migration already recorded | **No** (absent) |
| File hash differs | **No** |
| Grants/policies differ from expected | **No** |
| CLI syntax unsupported | **No** |
| Unapproved DB mutation in this phase | **None performed** |

---

## 10. Next phase

Execute repair only in a dedicated authorized phase (e.g. 8W.30). **Stop here** — no repair was run.