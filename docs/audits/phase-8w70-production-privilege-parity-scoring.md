# Phase 8W.70 — Production privilege parity scoring

**Scored at (UTC):** 2026-12-15  
**Verdict:** **`PRODUCTION_PRIVILEGE_PARITY_CONFIRMED`** (runtime enforcement) + **migration-history-only discrepancy**  
**Approved release candidate:** `fe26aa86524f046c6eff4df9c8dc820e3e67d60a` (`fe26aa8`)  
**Out of scope:** `3b288420d8257c8b1ceb8b1125953543c8777930` (`3b28842`)

---

## 1. Production project identity

| Field | Value | Evidence |
|-------|--------|----------|
| Project ref | `aehuszoadgqtbkxsliyy` | `queries.4.8.production_profile_privilege_snapshot.project_ref`; collection metadata `dashboard_url_project_ref` |
| Dashboard project | Music Data Base | `phase-8w69-production-privilege-evidence-results.json` |
| Database name | `postgres` | §4.1 `queries.4.1_ref_gate.rows[0].db` |

**Project ref check:** **PASS**

---

## 2. Evidence provenance

| Item | Detail |
|------|--------|
| Primary evidence | [`phase-8w69-production-privilege-evidence-results.json`](./phase-8w69-production-privilege-evidence-results.json) |
| Collection log | [`phase-8w69-production-privilege-evidence-collection.md`](./phase-8w69-production-privilege-evidence-collection.md) |
| Method | Read-only `SELECT` in Supabase Dashboard SQL Editor (8W.69); **no live JWT mutation probes on Production** |
| P0 bundle | Complete (`p0_bundle_complete: true`) |
| Scoring basis | JSON row values only (not 8W.69 narrative alone) |

**Contract sources:** `202610272000_lock_profile_privilege_columns.sql`, `lib/profile-privilege-db-contract.mjs`

---

## 3. H1 — Migration history (separate from enforcement)

| Field | Expected (history PASS) | Actual | Result | Evidence |
|-------|-------------------------|--------|--------|----------|
| **H1** Row `version = 202610272000` / `lock_profile_privilege_columns` | ≥1 row in `schema_migrations` | **0 rows**; `migration_202610272000`: **false** | **HISTORY_ABSENT** (not an enforcement FAIL) | §4.2 `row_count: 0`, §4.8 snapshot |

**Classification (8W.65 / 8W.67 §7):** **Case B** — enforcement catalog matches contract; **history row missing only**. Optional owner follow-up: `migration repair` / ops recording (does **not** block DB sign-off for `fe26aa8` if enforcement stands).

---

## 4. E1–E17 enforcement scoring

Scoring expectations grounded in **`202610272000` migration DDL** and **`profile-privilege-db-contract.mjs`**.  
Where the 8W.67 intake table disagrees with the migration (notably **E11**), the **migration** is authoritative for this audit.

| ID | Check | Expected | Actual | Result | Evidence | Explanation |
|----|--------|----------|--------|--------|----------|-------------|
| **E1** | Function `prevent_client_profile_privilege_change` exists | present | present (`fn_profile_priv`: true) | **PASS** | §4.8, §4.3 row `prevent_client_profile_privilege_change` | Required enforcement function present. |
| **E2** | Function `prevent_client_admin_role_grant` exists | present | present (`fn_admin_role`: true) | **PASS** | §4.8, §4.3 | Required enforcement function present. |
| **E3** | Trigger `prevent_client_profile_privilege_change` on `profiles` | present, enabled | present; `tgenabled`: `O` | **PASS** | §4.8, §4.4 | Legacy `prevent_client_account_type_change` trigger **not** on `profiles` (expected). |
| **E4** | Trigger `prevent_client_admin_role_grant` on `user_roles` | present, enabled | present; `tgenabled`: `O` | **PASS** | §4.8, §4.4 | Matches migration. |
| **E5** | `authenticated` UPDATE on `is_admin` | **false** | **false** | **PASS** | §4.8, §4.6 `is_admin` | Privileged column blocked. |
| **E6** | `authenticated` UPDATE on `account_type` | **false** | **false** | **PASS** | §4.8, §4.6 `account_type` | Privileged column blocked. |
| **E7** | `authenticated` INSERT on `user_roles` | **false** | **false** | **PASS** | §4.8, §4.5 `user_roles.ins` | Matches migration revoke + contract `AUTHENTICATED_USER_ROLES_INSERT_ALLOWED: false`. |
| **E8** | `authenticated` UPDATE on `user_roles` | **false** | **false** | **PASS** | §4.8, §4.5 `user_roles.upd` | Table DML revoked. |
| **E9** | `authenticated` DELETE on `profiles` | **false** | **false** | **PASS** | §4.8, §4.5 `profiles.del` | Migration revokes DELETE on table. |
| **E10** | `authenticated` UPDATE on `display_name` | **true** | **true** | **PASS** | §4.8, §4.6 `display_name` | Ordinary edit column granted. |
| **E11** | `profiles` **table** privileges (`authenticated`) | **sel true; table INSERT false; table UPDATE false; DELETE false** (see §5) | sel **true**; ins **false**; upd **false**; del **false** | **PASS** | §4.5 profiles row | Matches migration: `REVOKE INSERT, UPDATE, DELETE` on table, then **column** `GRANT`s only. Intake template `ins/upd true` is **not** migration-accurate for `has_table_privilege`. |
| **E12** | `user_roles` table privileges | sel true; ins/upd/del false | sel true; ins/upd/del false | **PASS** | §4.5 `user_roles` | Matches migration (`GRANT SELECT` only). |
| **E13** | Privileged columns `is_admin`, `account_type` | INSERT/UPDATE false for both | all false/false | **PASS** | §4.6 | Contract `PROFILE_PRIVILEGED_COLUMNS`. |
| **E14** | Allowed UPDATE columns per contract | each `can_update: true` | all true for: `display_name`, `username`, `avatar_url`, `banner_url`, `bio`, `website`, `social_links`, `city`, `country`, `public_slug`, `preferred_language`, `updated_at` | **PASS** | §4.6 | Matches `AUTHENTICATED_PROFILE_UPDATE_ALLOWED`. |
| **E15** | Identity columns `id`, `user_id` | insert true; update false | `id` false/true; `user_id` false/true | **PASS** | §4.6 | Matches migration INSERT grant list (includes `id`, `user_id`) and no UPDATE on identity. |
| **E16** | `service_role` UPDATE `profiles` | **true** | **true** | **PASS** | §4.7a, §4.8 | Trusted writer path. |
| **E17** | `service_role` INSERT `user_roles` | **true** | **true** | **PASS** | §4.7a, §4.8 | Trusted writer path. |

### §4.6 INSERT grant matrix (migration vs evidence)

Migration `GRANT INSERT (...)` list matches **17** profile columns in evidence; privileged columns denied:

| Column group | Migration intent | Evidence | Result |
|--------------|------------------|----------|--------|
| `is_admin`, `account_type` | no client INSERT | false/false | **PASS** |
| `id`, `user_id`, `created_at` + allowed profile fields | INSERT where listed | per §4.6 rows | **PASS** |
| UPDATE grants | only non-identity, non-privileged columns | `id`/`user_id`/`created_at` update false; allowed fields true | **PASS** |

### Optional P2 depth (informational, not verdict gates)

| Item | Expected | Actual | Note |
|------|----------|--------|------|
| Required functions `SECURITY DEFINER` | false | profile_priv **false**, admin_role **false** | **PASS** |
| Legacy `prevent_client_account_type_change` | function may exist; trigger not on `profiles` | `security_definer` **true**; no trigger row §4.4 | Cosmetic; superseded by E3 + column revokes |
| `is_admin` column comment | migration text | matches migration sentence | **PASS** (§4.7b) |

---

## 5. Table-level vs column-level privileges on `profiles`

### What the migration does

1. `REVOKE INSERT, UPDATE, DELETE ON TABLE public.profiles FROM authenticated`
2. `GRANT INSERT (specific columns …) ON TABLE public.profiles TO authenticated`
3. `GRANT UPDATE (specific columns …) ON TABLE public.profiles TO authenticated`
4. `GRANT SELECT ON TABLE public.profiles TO authenticated`

There is **no** table-wide `GRANT INSERT` or `GRANT UPDATE` after the revoke.

### PostgreSQL catalog behavior

`has_table_privilege('authenticated', 'profiles', 'INSERT'|'UPDATE')` reports **table-level** privilege. **Column-level grants alone do not make these return true.** Production §4.5 (`ins: false`, `upd: false`) is **consistent with the committed migration**, not evidence of a missing lock.

### §4.6 confirms client write path

Allowed columns show `can_insert` / `can_update` **true** where the migration grants them; `is_admin` and `account_type` remain **false**. That is the **intended** authenticated client surface for PostgREST-style column privileges plus triggers.

### Intake template discrepancy (documentation only)

[`phase-8w67-production-privilege-evidence-intake.md`](./phase-8w67-production-privilege-evidence-intake.md) §2 lists `profiles` table `ins`/`upd` **true**. That row should be corrected in a **future docs pass** to:

- `sel true`, `ins false`, `upd false`, `del false` at **table** level, with **§4.6** as the authoritative check for column grants.

**This phase did not edit the intake template.**

### Staging catalog note

8W.34 staging preflight reported table `ins`/`upd` **true** on staging. Production evidence differs at the table-privilege probe. Parity for **release** is scored against **migration text + Production evidence**, not staging row copy. If staging truly differed, that would be an environment drift topic—not a Production enforcement failure given column+trigger evidence here.

---

## 6. Overall verdict

| Dimension | Result |
|-----------|--------|
| **Runtime enforcement (E1–E17)** | **All PASS** (E11 scored on migration-grounded table expectations) |
| **Migration history (H1)** | **Absent** — history-only discrepancy |
| **Final parity verdict** | **`PRODUCTION_PRIVILEGE_PARITY_CONFIRMED`** |

Not **`PRODUCTION_PRIVILEGE_PARITY_FAILED`**. Not **`ACCESS_UNAVAILABLE`** (P0 evidence complete and unambiguous).

---

## 7. Release implications for `fe26aa8`

| Topic | Assessment |
|-------|------------|
| **Database sign-off for nine-commit RC** | **Allowed from privilege-parity perspective**, subject to separate app/deploy gates (8W.64/8W.66 web, exact SHA `fe26aa8`, no `3b28842`). |
| **Missing `schema_migrations` row** | Track as **ops/history** follow-up; does not negate observed DDL. |
| **App + DB alignment** | RC assumes triggers + column revokes documented in `profile-privilege-db-contract.mjs`; Production catalog matches. |
| **`save-account-role` route gate** | Defense in depth on top of DB; DB layer evidence supports RC tests’ assumptions. |

This scoring **does not** authorize git push or Vercel deploy by itself.

---

## 8. Remaining gaps and next actions

| Gap | Severity | Next action |
|-----|----------|-------------|
| No Production **live** authenticated JWT mutation probe (only catalog `has_*_privilege` + object presence) | Low | Optional post-release or owner smoke; staging negative/positive smokes already exercise behavior on staging preview. |
| H1 history row absent | Low (ops) | Owner: consider `migration repair 202610272000 --status applied` on **Production** after explicit authorization, **only if** DDL already matches (this audit says it does). |
| Intake §2 `profiles` table `ins`/`upd` expectation | Docs | Update 8W.67 template in a dedicated docs commit (recommended). |
| Staging vs Production `has_table_privilege` on `profiles` INSERT/UPDATE | Informational | If desired, re-run §4.5 on staging for comparison; not required for this verdict. |

**Immediate next phase:** Proceed with remaining **8W.64** release gates (exact `fe26aa8` push authorization, Production deploy checks for `/api/launch/supabase-server-identity`, etc.).

---

## 9. Scoring method

- Read-only review of JSON + committed migration/contract sources.
- No Supabase connection, SQL execution, migrations, or credentials in this phase.