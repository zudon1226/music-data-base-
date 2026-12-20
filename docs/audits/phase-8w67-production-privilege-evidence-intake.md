# Phase 8W.67 — Production privilege evidence intake

**Purpose:** Repository-side template for owner-supplied **read-only** Production SQL Editor results.  
**Production project ref:** `aehuszoadgqtbkxsliyy`  
**Approved release candidate SHA:** `fe26aa86524f046c6eff4df9c8dc820e3e67d60a` (`fe26aa8`)  
**Explicitly out of scope for this release:** `3b288420d8257c8b1ceb8b1125953543c8777930` (`3b28842`) unless separately approved.

**Contract sources (repository):**

- `supabase/migrations/202610272000_lock_profile_privilege_columns.sql`
- `lib/profile-privilege-db-contract.mjs`

**Related phases:** 8W.65 (SQL definition), 8W.66 (evidence review — **not complete** until owner paste is scored).

**SQL to run (read-only):** [`production-profile-privilege-evidence-queries.sql`](./production-profile-privilege-evidence-queries.sql)

---

## 1. Required result sets (minimum paste bundle)

Run queries in the Supabase Dashboard with project **`aehuszoadgqtbkxsliyy`** selected. Paste **tabular or JSON output** into the [Owner evidence appendix](#owner-evidence-appendix) below (or a linked gist/ticket attachment that follows the [redaction checklist](#4-redaction-checklist)).

| Priority | Section | Query block in SQL file | Required for intake |
|----------|---------|-------------------------|---------------------|
| **P0** | §4.8 Production privilege snapshot | `production_profile_privilege_snapshot` | **Yes** — single JSON object |
| **P0** | §4.2 Migration history | `schema_migrations` for `202610272000` | **Yes** — 0+ rows (`version`, `name`) |
| **P0** | §4.5 Table privileges | `profiles` + `user_roles` union | **Yes** — `sel`, `ins`, `upd`, `del` per `rel` |
| **P0** | §4.6 Column privileges | `profiles` column grid | **Yes** — one row per `col` |
| P1 | §4.1 Ref gate | `db`, `host_hint` | Recommended (dashboard context) |
| P1 | §4.7 Trusted writer | `service_role` flags + `is_admin_comment` | Recommended |
| P2 | §4.3 Functions | `proname`, `security_definer`, `proconfig` | If §4.8 booleans are unclear |
| P2 | §4.4 Triggers | `table_name`, `tgname`, `tgenabled`, `trigger_def` | If §4.8 booleans are unclear |

**Do not** substitute Staging (`jzlegcbotqfzevtczwhx`) results for Production.

---

## 2. Expected output fields (exact)

### §4.8 `production_profile_privilege_snapshot` (JSON keys)

| Field | Type | Role |
|-------|------|------|
| `project_ref` | string | Must be `aehuszoadgqtbkxsliyy` (literal in query; confirm matches dashboard) |
| `migration_202610272000` | boolean | **Migration-history signal** (see §7) |
| `fn_profile_priv` | boolean | Function `prevent_client_profile_privilege_change` exists |
| `fn_admin_role` | boolean | Function `prevent_client_admin_role_grant` exists |
| `trg_profile_priv` | boolean | Trigger `prevent_client_profile_privilege_change` on `profiles` |
| `trg_admin_role` | boolean | Trigger `prevent_client_admin_role_grant` on `user_roles` |
| `auth_upd_is_admin` | boolean | Column UPDATE privilege for `authenticated` on `is_admin` |
| `auth_upd_account_type` | boolean | Column UPDATE on `account_type` |
| `auth_ins_user_roles` | boolean | Table INSERT on `user_roles` |
| `auth_upd_display_name` | boolean | Column UPDATE on `display_name` (sanity / contract spot-check) |
| `auth_profiles_del` | boolean | Table DELETE on `profiles` (enforcement) |
| `auth_user_roles_upd` | boolean | Table UPDATE on `user_roles` (enforcement) |
| `service_profiles_upd` | boolean | `service_role` UPDATE on `profiles` |
| `service_roles_ins` | boolean | `service_role` INSERT on `user_roles` |

### §4.2 Migration history (columns)

| Column | Expected when history PASS |
|--------|----------------------------|
| `version` | `202610272000` |
| `name` | `lock_profile_privilege_columns` (or equivalent suffix) |

Zero rows is valid evidence; score separately under **migration history** (§7).

### §4.5 Table privileges (columns per row)

| Column | `profiles` expected | `user_roles` expected |
|--------|--------------------|-----------------------|
| `rel` | `profiles` | `user_roles` |
| `sel` | `true` | `true` |
| `ins` | `true` | `false` |
| `upd` | `true` | `false` |
| `del` | `false` | `false` |

### §4.6 Column privileges (columns per row)

| Column | Meaning |
|--------|---------|
| `col` | Column name on `public.profiles` |
| `can_update` | `has_column_privilege(..., 'UPDATE')` for role `authenticated` |
| `can_insert` | `has_column_privilege(..., 'INSERT')` for role `authenticated` |

**Expected matrix** (enforcement; matches migration + `lib/profile-privilege-db-contract.mjs`):

| `col` | `can_update` | `can_insert` |
|-------|--------------|--------------|
| `id` | false | true |
| `user_id` | false | true |
| `display_name`, `username`, `avatar_url`, `banner_url`, `bio`, `website`, `social_links`, `city`, `country`, `public_slug`, `preferred_language` | true | true |
| `created_at` | false | true |
| `updated_at` | true | true |
| `is_admin`, `account_type` | false | false |

---

## 3. PASS / FAIL / NOT_VERIFIED (per check)

Use **NOT_VERIFIED** when the owner has not pasted that result set, values are illegible, or columns disagree with this schema.

### Migration history (§4.2 / `migration_202610272000`)

| Result | Criteria |
|--------|----------|
| **PASS** | At least one row: `version = 202610272000` and name consistent with `lock_profile_privilege_columns` |
| **FAIL** | Evidence shows a conflicting history state only if owner documents an explicit mismatch (e.g. wrong version applied under same name) — rare; usually use PASS/absent |
| **NOT_VERIFIED** | No §4.2 paste and snapshot field missing |

**Note:** Absent history row is **not** an enforcement FAIL by itself (§7).

### Runtime enforcement checks

| Check ID | Expected | PASS | FAIL |
|----------|----------|------|------|
| E1 | `fn_profile_priv` | `true` | `false` |
| E2 | `fn_admin_role` | `true` | `false` |
| E3 | `trg_profile_priv` | `true` | `false` |
| E4 | `trg_admin_role` | `true` | `false` |
| E5 | `auth_upd_is_admin` | `false` | `true` |
| E6 | `auth_upd_account_type` | `false` | `true` |
| E7 | `auth_ins_user_roles` | `false` | `true` |
| E8 | `auth_user_roles_upd` | `false` | `true` |
| E9 | `auth_profiles_del` | `false` | `true` |
| E10 | `auth_upd_display_name` | `true` | `false` |
| E11 | §4.5 `profiles` table privs | sel/ins/upd true, del false | any deviation |
| E12 | §4.5 `user_roles` table privs | sel true; ins/upd/del false | any deviation |
| E13 | §4.6 privileged columns | `is_admin`, `account_type`: both false/false | any true on update or insert |
| E14 | §4.6 allowed update columns | all columns in `AUTHENTICATED_PROFILE_UPDATE_ALLOWED` have `can_update=true` | any false |
| E15 | §4.6 identity columns | `id`, `user_id`: insert true, update false | deviation |
| E16 | `service_profiles_upd` | `true` | `false` |
| E17 | `service_roles_ins` | `true` | `false` |

### Optional depth (P2)

| Check | PASS |
|-------|------|
| §4.3 `security_definer` on both required functions | `false` |
| §4.3 `proconfig` | contains `search_path=public` |
| §4.4 `tgenabled` on required triggers | `O` (origin enabled) |
| §4.4 legacy `prevent_client_account_type_change` on `profiles` | absent or disabled; must not be sole guard replacing E3 |

### Project ref (§4.1 / dashboard)

| Result | Criteria |
|--------|----------|
| **PASS** | Owner confirms dashboard project `aehuszoadgqtbkxsliyy` and `project_ref` in §4.8 JSON is `aehuszoadgqtbkxsliyy` |
| **FAIL** | Dashboard or JSON indicates a different project |
| **NOT_VERIFIED** | No confirmation |

---

## 4. Redaction checklist

Before pasting evidence anywhere in the repo or a ticket:

- [ ] No database passwords or pooler connection strings
- [ ] No `service_role` or JWT material (anon key, user refresh tokens, API keys)
- [ ] No full `DATABASE_URL` or `POSTGRES_*` secret values
- [ ] No PII from live rows (this query pack uses catalog functions only; do not paste unrelated query results)
- [ ] OK: boolean flags, `version`/`name` migration rows, trigger **definitions** (function names only), column names, `host_hint` / `current_database()`
- [ ] OK: literal `project_ref` string `aehuszoadgqtbkxsliyy`

---

## 5. Migration history vs runtime enforcement (§7)

| Situation | Migration history | Runtime enforcement | Report |
|-----------|-------------------|---------------------|--------|
| A | PASS (row present) | All E1–E17 PASS | Full parity; history aligned |
| B | FAIL / absent (`migration_202610272000` false, 0 rows §4.2) | All E1–E17 PASS | **Enforcement parity confirmed**; **history discrepancy only** — optional owner `migration repair` / ops follow-up; **does not block** DB sign-off for `fe26aa8` if enforcement is complete |
| C | PASS or absent | Any E* **FAIL** | **`PRODUCTION_PRIVILEGE_PARITY_FAILED`** — apply or reconcile `202610272000` (or verified equivalent) before DB sign-off |
| D | Any | Missing paste | **`ACCESS_UNAVAILABLE`** / checks **NOT_VERIFIED** |

---

## 6. Final release decision matrix (database parity only)

This matrix **does not** authorize git push or Vercel deploy. It covers **Production database privilege parity** for release candidate **`fe26aa8`**.

| Condition | Verdict | Database sign-off for `fe26aa8` |
|-----------|---------|--------------------------------|
| Project ref confirmed **PASS**; all enforcement E1–E17 **PASS** (P0 grids consistent) | **`PRODUCTION_PRIVILEGE_PARITY_CONFIRMED`** | **Allowed** from DB perspective |
| Any enforcement check **FAIL** | **`PRODUCTION_PRIVILEGE_PARITY_FAILED`** | **Blocked** until remediation verified |
| Missing/ambiguous P0 evidence | **`ACCESS_UNAVAILABLE`** | **Blocked** (NOT_VERIFIED) |
| Enforcement all **PASS**; migration history absent | **`PRODUCTION_PRIVILEGE_PARITY_CONFIRMED`** + note **history-only gap** | **Allowed** on enforcement; track history separately |

**Agent status (8W.67):** Production parity is **not** claimed. Owner SQL has **not** been reviewed in-repo as of document creation.

---

## 7. Owner evidence appendix

_Paste below (or link redacted artifacts). Leave sections empty until filled._

### 7.1 Dashboard confirmation

- [ ] Supabase project ref: `aehuszoadgqtbkxsliyy`
- Date (UTC):
- Reviewer:

### 7.2 §4.8 `production_profile_privilege_snapshot`

```json
(paste one JSON object)
```

### 7.3 §4.2 Migration history

```
(paste version | name rows)
```

### 7.4 §4.5 Table privileges

```
(paste profiles + user_roles rows)
```

### 7.5 §4.6 Column privileges

```
(paste column grid)
```

### 7.6 §4.7 / §4.3 / §4.4 (optional)

```
(paste if used)
```

### 7.7 Scored review (8W.66 — fill after intake)

| Check | Result (PASS/FAIL/NOT_VERIFIED) | Notes |
|-------|--------------------------------|-------|
| Project ref | | |
| Migration history H1 | | |
| E1–E17 | | |
| **Final verdict** | | |

---

## 8. Validation performed (8W.67)

| Validation | Result |
|------------|--------|
| Aligned §4.2, §4.5, §4.6, §4.8 field names with Phase 8W.65 chat specification | Done |
| Cross-checked enforcement expectations against `lib/profile-privilege-db-contract.mjs` and `202610272000` migration | Done |
| Created read-only SQL file; no Supabase connection from agent | Done |
| Owner evidence appendix present | Empty (intentional) |

**Remaining gaps:** Owner must execute SQL and paste P0 results; Phase 8W.66 scoring remains pending. No automated validator script in this phase (documentation only).