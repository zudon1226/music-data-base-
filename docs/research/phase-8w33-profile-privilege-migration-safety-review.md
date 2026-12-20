# Phase 8W.33 — Profile privilege migration safety review

**Date (UTC):** 2026-12-15  
**Migration:** `supabase/migrations/202610272000_lock_profile_privilege_columns.sql`  
**Staging ref:** `jzlegcbotqfzevtczwhx`  
**Prior alignment:** [phase-8w32-full-staging-migration-alignment-audit.md](./phase-8w32-full-staging-migration-alignment-audit.md)

**Boundaries:** No apply, no `db push`, no repair, no SQL mutations. Read-only staging catalog queries used **only** after ref gate (`jzlegcbotqfzevtczwhx`). Production not accessed.

---

## 1. Final verdict

### **CONDITIONAL**

| Question | Answer |
|----------|--------|
| Safe to apply SQL to staging? | **Yes** — migration is **idempotent**; re-apply is low risk. |
| **Necessary** for staging security **right now**? | **Mostly no** — catalog shows **core controls already active** without history row `202610272000`. |
| **Necessary** for migration-history parity? | **Yes** — prefer **`migration repair --status applied 202610272000`** over **`db push`** if DDL already matches (see §5). |
| Legitimate app flows after apply? | **Yes** — server routes use **service_role** for privileged writes; user-editable fields align with column grants. |

---

## 2. Exact migration behavior

### 2.1 Objects touched

| Object | Change |
|--------|--------|
| **`public.profiles`** | Column-level **GRANT/REVOKE**; **BEFORE INSERT/UPDATE** trigger |
| **`public.user_roles`** | **REVOKE** DML from `public`/`anon`/`authenticated`; **SELECT** only; **BEFORE INSERT/UPDATE** trigger |
| **Functions** | `prevent_client_profile_privilege_change()`, `prevent_client_admin_role_grant()` — `CREATE OR REPLACE` |
| **RLS policies** | **None** created, altered, or dropped |
| **Constraints** | **None** |
| **Other tables** | **None** |

### 2.2 Privileged columns on `profiles` (client path)

Blocked for **`authenticated`** (no column INSERT/UPDATE privilege + trigger):

- `is_admin`
- `account_type` (INSERT must be `listener`; UPDATE cannot change)
- `id` / `user_id` identity (UPDATE cannot change)

**Permitted** `authenticated` **UPDATE** columns:

`display_name`, `username`, `avatar_url`, `banner_url`, `bio`, `website`, `social_links`, `city`, `country`, `public_slug`, `preferred_language`, `updated_at`

**Permitted** `authenticated` **INSERT** columns:

`id`, `user_id`, plus the editable set above (not `is_admin` / privileged flags).

**`service_role`:** bypasses triggers; retains full table access (signup, founding, admin tools).

### 2.3 `user_roles`

- **`authenticated`:** **SELECT** only; trigger blocks client **INSERT/UPDATE** that grant or mutate **`admin`** role/status.
- Admin assignment remains **service_role** / server paths.

### 2.4 Idempotency

| Mechanism | Present |
|-----------|---------|
| `CREATE OR REPLACE` functions | Yes |
| `DROP TRIGGER IF EXISTS` | Yes (replaces older `prevent_client_account_type_change`) |
| Re-grant / re-revoke | Yes — safe to re-run |

Ends with `notify pgrst, 'reload schema'` (API schema cache refresh).

### 2.5 Existing data

No data migration. **No** mass updates to profiles. Triggers affect **new** client INSERT/UPDATE attempts only.

---

## 3. Application compatibility

### 3.1 Server routes (primary)

| Path | Client | Privileged fields |
|------|--------|-------------------|
| `app/api/user-profile/route.ts` | `getSupabaseServerClient()` (**service_role**) | Updates **only** editable fields; `account_type` via `ensureProfileRow` from **existing** profile |
| `app/api/profile-avatar/route.ts` | service_role | `avatar_url` only |
| `lib/sync-auth-user-metadata.ts` | service_role (`auth.admin` + profiles upsert) | Sets `account_type` from stored profile, not client patch |

**Conclusion:** Founder approval, role promotion, metadata repair, and dashboard profile save **unchanged** (service_role bypasses client restrictions by design).

### 3.2 Direct browser / anon-key + user JWT

After migration, users **cannot** self-elevate via PostgREST on `profiles` or `user_roles`. Matches security intent.

### 3.3 Role resolution

`lib/resolved-account-role.ts`, `lib/founding-access.ts`, `loadAccountAccessSnapshot` read `account_type` / `is_admin` — read-only for clients; **unaffected**.

### 3.4 Tests (this phase)

| Check | Result |
|-------|--------|
| Static migration structure (6 assertions) | **PASS** |
| `node scripts/verify-effective-role-access.mjs` | **36 checks, 1 FAIL** — `video-upload creator gate` (unrelated to this migration) |
| `node scripts/verify-profile-privilege-lock.mjs` | **Not run** — requires local Docker (`supabase_db_music-data-base` on `127.0.0.1:54322`); socket permission denied in this environment |

**Note:** `verify-profile-privilege-lock.mjs` applies the migration to **local Docker only** and proves column + trigger behavior; run on a machine with Supabase local stack before Production apply.

---

## 4. Staging drift and dependencies

### 4.1 Phase 8W.32 context

- **Local-only history:** `202610272000` (this file).
- **13 remote-only** history versions — **no repo SQL**; effects **unknown** without per-version audit.
- **Ordering:** Later repo migrations (`202612141200`, `202612152030`) already on remote history.

### 4.2 Remote-only entries vs this migration

No documented mapping from remote-only version ids to this file. **Do not assume** they subsume or conflict with `202610272000` without SQL text.

**Prerequisite columns** used in GRANT lists exist in repo chain before `202610272000` (`banner_url`, `social_links`, `preferred_language`, etc. via `202606070004`, `202607150005`).

### 4.3 Read-only staging catalog (post–ref gate)

| Check | Staging state |
|-------|----------------|
| Function `prevent_client_profile_privilege_change` | **Present** |
| Function `prevent_client_account_type_change` | **Present** (legacy; migration drops its trigger) |
| Trigger on `profiles` | **`prevent_client_profile_privilege_change`** (+ `protect_profiles_founding_artist_columns`) |
| Trigger on `user_roles` | **`prevent_client_admin_role_grant`** |
| `authenticated` UPDATE on `profiles.is_admin` | **false** |
| `authenticated` UPDATE on `profiles.display_name` | **true** |
| `authenticated` INSERT on `user_roles` | **false** |
| History row `202610272000` | **Absent** |

**Interpretation:** Staging **schema already implements** the intended client privilege boundary; gap is **history tracking**, not missing security DDL. Applying SQL again should be a **no-op or harmless refresh**; **`db push` is optional** if **`migration repair`** records history after owner confirms catalog parity.

**Independent apply safety:** **Yes** — no evidence that remote-only migrations require applying `202610272000` SQL for correctness; reconciling **history** is the main remaining action.

---

## 5. Security assessment

| Requirement | Migration mechanism | Staging catalog (read-only) |
|-------------|---------------------|-----------------------------|
| Clients cannot set `is_admin` | Column revoke + trigger | `u_admin` = false |
| Clients cannot change `account_type` | Trigger + column revoke | Trigger present |
| Clients cannot grant `admin` in `user_roles` | Trigger + revoke INSERT | `ins` false, trigger present |
| Clients can edit display/profile fields | Column GRANT | `display_name` UPDATE true |
| Admin/server promotion | `service_role` | Unchanged |

**Residual risk if history-only repair (no SQL):** None if catalog remains as measured.  
**Residual risk if `db push` runs SQL:** Low (idempotent); brief `pgrst` reload only.

---

## 6. Safe to apply to staging?

| Approach | Recommendation |
|----------|----------------|
| **`supabase migration repair 202610272000 --status applied --remote=jzlegcbotqfzevtczwhx`** | **Preferred** if owner confirms catalog matches §4.3 (history-only). |
| **`supabase db push`** (applies SQL file) | **Acceptable** but **redundant** for DDL; use only if catalog preflight shows drift from §4.3. |
| **Defer entirely** | **Acceptable for security** (controls already live); **not** acceptable for long-term CLI/history hygiene. |

---

## 7. Prerequisites and owner authorization

Before any hosted action:

1. Dashboard project ref **`jzlegcbotqfzevtczwhx`**.
2. Re-run read-only catalog checks (§4.3) or accept 8W.33 snapshot.
3. Choose **repair** vs **push** (§6).
4. **Explicit authorization** for chosen command (separate from `202612152030` repair).
5. Optional: run `verify-profile-privilege-lock.mjs` on local Docker.
6. Post-action: `migration list --remote=jzlegcbotqfzevtczwhx` shows `202610272000` matched.
7. Smoke: profile update + founding/creator flow on **staging** (no Production).

**Not authorized in this phase:** Production, blind `db push`, combined pushes with unrelated migrations without review.

---

## 8. Summary table

| Item | Status |
|------|--------|
| Migration understood | **Complete** |
| App compatibility | **Compatible** |
| Staging DDL vs history | **Drift — DDL ahead of history** |
| Security need for new DDL | **Low** |
| History reconciliation need | **High** |
| Verdict | **CONDITIONAL** |