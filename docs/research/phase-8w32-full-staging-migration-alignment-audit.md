# Phase 8W.32 — Full staging migration alignment audit

**Date (UTC):** 2026-12-15  
**Staging ref:** `jzlegcbotqfzevtczwhx` (`MDB Staging project`)  
**Production ref:** `aehuszoadgqtbkxsliyy` — **not** accessed  
**Post-repair baseline:** [phase-8w31-staging-migration-history-repair-retry.md](./phase-8w31-staging-migration-history-repair-retry.md)

**Method:** Read-only — `supabase migration list`, local filesystem scan, migration file inspection. **No** `db push`, **no** `migration repair`, **no** SQL, **no** Production.

---

## 1. Environment

| Item | Value |
|------|-------|
| Repository root | `<repo>` |
| Supabase CLI | **3.6.0** |
| CLI authentication | **OK** (`projects list` succeeds) |
| Remote command target | `npx supabase migration list --remote=jzlegcbotqfzevtczwhx` → **`target.project_ref`: `jzlegcbotqfzevtczwhx`** |

Staging project in account: **MDB Staging project**, ACTIVE_HEALTHY.

---

## 2. Summary counts

| Metric | Count |
|--------|------:|
| Local `.sql` files in `supabase/migrations/` | **100** |
| Unique local version prefixes | **100** |
| Unique remote versions (with `remote` set in CLI list) | **112** |
| Matched (local file + on remote) | **99** |
| **Local-only** (file exists, not on remote) | **1** |
| **Remote-only** (on remote, no local file) | **13** |
| Duplicate version on local filenames | **0** |
| Duplicate version on remote (CLI) | **0** |
| Local/remote version mismatches (same row, different id) | **0** |

---

## 3. `202612152030` (support tickets reconciliation)

| Check | Result |
|-------|--------|
| CLI rows matching version | **1** |
| `local` / `remote` | **`202612152030` / `202612152030`** |
| Local file | `202612152030_reconcile_support_tickets_authenticated_access.sql` |
| SHA-256 | `be90fc593b1ea354ad978d22a7b376504fc315f5dae1c42f8061c65f9422c6a7` (unchanged vs 8W.28/8W.29) |

---

## 4. Local-only migration (pending on remote)

| Version | Local file | Risk if `db push` |
|---------|------------|-------------------|
| **`202610272000`** | `202610272000_lock_profile_privilege_columns.sql` | **Would be applied** as the only pending **local** migration |

**Ordering anomaly:** Remote already has **`202612141200`** and **`202612152030`** applied, but **`202610272000` is not** on remote history. Chronologic order in repo: `202610272000` → … → `202612141200` → `202612152030`. Staging is **out of linear order** (later versions applied while an earlier repo migration was skipped).

**File intent (read-only review):** Hardens `profiles` / `user_roles` — blocks client writes to `is_admin`, `account_type`, and related privilege columns; relies on existing `profiles` / `user_roles` tables and triggers. **Not** a dependency of `202612152030`; **no direct conflict** with support-ticket grants/RLS, but applying it retroactively changes profile mutation behavior on staging.

---

## 5. Remote-only versions (no local file)

These exist in **staging** `schema_migrations` history but have **no** matching file in this repository:

| Version |
|---------|
| `202606050003` |
| `202610211200` |
| `202610211300` |
| `202610221200` |
| `202610231200` |
| `202610231600` |
| `202610231700` |
| `202610231800` |
| `202611031700` |
| `202611031800` |
| `202611141900` |
| `202611151200` |
| `202611151430` |

**Interpretation:** Staging received migrations (SQL Editor, branch, renamed files, or removed-from-repo entries) that are **not** in the current 100-file chain. CLI will **not** “revert” these via a normal push; they are **history-only drift** unless manually repaired.

**Risk:** `db push` does **not** apply remote-only rows; it only pushes **local** files missing on remote. Primary push risk remains **`202610272000`** only.

---

## 6. Full local inventory vs remote (by status)

**Matched (99 versions):** All local files except `202610272000` show `local` and `remote` equal in `migration list` output.

**Not matched — 14 total:**

1. **LOCAL_ONLY_PENDING:** `202610272000`
2. **REMOTE_ONLY (13):** listed in §5

**Max remote version string:** `202612152030` (aligned with latest local release in `202612*` set).

Reproduce comparison locally (read-only):

```bash
npx supabase migration list --remote=jzlegcbotqfzevtczwhx --output-format json
# Compare to: ls supabase/migrations/*.sql
```

---

## 7. `db push` risk assessment (not executed)

| Question | Answer |
|----------|--------|
| Would push apply `202612152030` again? | **No** — already on remote (8W.31 repair + aligned list). |
| Would push apply other local files? | **Only `202610272000`** is pending vs remote. |
| Would push apply remote-only versions? | **No** — no local files for those ids. |
| Unintentional bulk apply? | **Low** for current tree (single pending file). |
| Ordering / CLI failure risk? | **Medium** — applying `202610272000` **after** newer history may require owner review (`--include-all` behavior, CLI prompts, or manual apply). **Do not** blind `db push` on staging. |

---

## 8. Support tickets DDL state (§10)

**No live SQL run in this phase** (audit boundary). State last verified in **8W.31** (catalog read after repair):

- `authenticated`: INSERT, SELECT, UPDATE on `support_tickets`
- `anon`: no table grants
- Policies: `owners_insert`, `owners_read`, `owners_update`, `platform_admin_full_access`

Nothing in migration alignment changes above **alters** that conclusion unless a future **`db push`** applies `202610272000` (profiles/roles only, not `support_tickets`).

---

## 9. Recommended next actions (owner)

1. **Do not** run `db push` on staging without a dedicated plan for **`202610272000`**.
2. **Decide** on `202610272000`:
   - **Apply** on staging (review SQL + staging smoke), or
   - **Defer** and accept history gap, or
   - **`migration repair --status reverted`** only with explicit authorization (not recommended without cause).
3. **Document** remote-only 13 versions as staging-specific history; avoid assuming Production or repo parity.
4. **Keep** `202612152030` registered — no further repair needed.
5. **Production** (`aehuszoadgqtbkxsliyy`): separate alignment audit; **not** part of this phase.

---

## 10. Verdict

### **CONDITIONAL**

| Area | Status |
|------|--------|
| Staging target + CLI auth | **OK** |
| `202612152030` aligned once local/remote | **PASS** |
| File hash unchanged | **PASS** |
| Overall repo ↔ staging linear alignment | **Not clean** — 1 local-only + 13 remote-only + ordering gap |
| Safe to run `db push` now | **No** — without owner plan for `202610272000` |
| Support tickets state | **Assumed unchanged** since 8W.31 (no regression check in this phase) |

**Not BLOCKED** for continued staging development, but **not PASS** for full migration parity.