# Phase 8W.31 — Staging migration-history repair retry

**Date (UTC):** 2026-12-15  
**Repository:** `<repo>`  
**Staging ref:** `jzlegcbotqfzevtczwhx` (`MDB Staging project`)  
**Migration version:** `202612152030`  
**File:** `202612152030_reconcile_support_tickets_authenticated_access.sql`

**Boundaries honored:** Staging only. No `db push`, no migration SQL file execution, no Production project access, no env/commits/deploy. No tokens recorded.

---

## 1. Final verdict

### **PASS**

History repair completed on **`jzlegcbotqfzevtczwhx`**. Version **`202612152030`** appears **exactly once** in remote migration history (CLI + catalog). `support_tickets` grants and RLS policies match Phase **8W.27** post-apply state.

---

## 2. Step 1 — Authentication

| Command | Result |
|---------|--------|
| `npx supabase projects list` | **Exit 0** — authenticated |

Staging project visible in account list:

- **Name:** MDB Staging project  
- **Ref:** `jzlegcbotqfzevtczwhx`  
- **Status:** ACTIVE_HEALTHY  

(Production project `aehuszoadgqtbkxsliyy` also listed; **not** targeted.)

---

## 3. Step 2 — Target verification (pre-repair)

| Command | Result |
|---------|--------|
| `npx supabase migration list --remote=jzlegcbotqfzevtczwhx` | **Exit 0** |

| Check | Result |
|-------|--------|
| CLI target ref | **`jzlegcbotqfzevtczwhx`** |
| `202612152030` on remote | **Absent** (`local` present, `remote` empty) |
| Conflicting duplicate version | **None** |

`202612141200` already applied on local and remote (expected ordering).

---

## 4. Step 3 — Repair execution

### 4.1 First attempt (no `--yes`)

```bash
npx supabase migration repair 202612152030 --status applied --remote=jzlegcbotqfzevtczwhx
```

**Exit 1** — `HostedMutationConsentRequiredError`  
**Message (summary):** Mark **1** migration as **applied** on **MDB Staging project (`jzlegcbotqfzevtczwhx`)**. Nothing changed.

**Target shown:** `jzlegcbotqfzevtczwhx` (CLI suffix `· production` = Supabase hosted **database branch** label, **not** Vercel/MDB Production project `aehuszoadgqtbkxsliyy`).

### 4.2 Owner confirmation

Owner approved re-run with `--yes` for this **exact** hosted history write (interactive prompt in chat).

### 4.3 Second attempt (approved)

```bash
npx supabase migration repair 202612152030 --status applied --remote=jzlegcbotqfzevtczwhx --yes
```

**Exit 0**

```text
Repaired migration history: [202612152030] => applied
Migration history repaired
target.project_ref: jzlegcbotqfzevtczwhx
```

**No migration SQL executed** — history metadata only.

---

## 5. Step 4 — Post-repair verification

### 5.1 Remote migration list (CLI)

```bash
npx supabase migration list --remote=jzlegcbotqfzevtczwhx --output-format json
```

| Check | Result |
|-------|--------|
| `target.project_ref` | **`jzlegcbotqfzevtczwhx`** |
| Rows matching `202612152030` | **1** |
| `local` / `remote` | **`202612152030` / `202612152030`** (matched) |

### 5.2 Catalog history row count (read-only)

After staging ref gate via `.env.staging.local`:

| Query | Result |
|-------|--------|
| `count(*)` where `version = '202612152030'` | **1** |

### 5.3 `support_tickets` grants (unchanged vs 8W.27)

| grantee | privilege_type |
|---------|----------------|
| `authenticated` | INSERT |
| `authenticated` | SELECT |
| `authenticated` | UPDATE |
| `anon` | *(none)* |

### 5.4 Policies (unchanged vs 8W.27)

| policyname | cmd |
|------------|-----|
| `owners_insert` | INSERT |
| `owners_read` | SELECT |
| `owners_update` | UPDATE |
| `platform_admin_full_access` | ALL |

---

## 6. Summary

| Item | Status |
|------|--------|
| Authentication | **OK** |
| Target staging ref | **Verified** |
| Repair command | **Succeeded** (after approved `--yes`) |
| History `202612152030` | **Exactly once** |
| DDL / RLS regression | **None observed** |
| Production | **Not accessed** |

Phase **8W.30 BLOCKED** item is **closed** for staging migration-history reconciliation.