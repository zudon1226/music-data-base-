# Phase 8W.34 — Profile privilege controls and history reconciliation preflight

**Date (UTC):** 2026-12-15  
**Migration:** `supabase/migrations/202610272000_lock_profile_privilege_columns.sql`  
**Staging ref:** `jzlegcbotqfzevtczwhx` (`MDB Staging project`)  
**Prior review:** [phase-8w33-profile-privilege-migration-safety-review.md](./phase-8w33-profile-privilege-migration-safety-review.md)

**Boundaries:** Read-only staging queries (`supabase db query --read-only --remote=jzlegcbotqfzevtczwhx`). No repair, push, SQL mutations, Production access, env changes, or commits.

---

## 1. Final verdict

### **PASS**

Fresh catalog evidence matches the migration’s **expected security posture**. The only material gap is **missing history row** `202610272000`. **History-only registration** via `migration repair` is **justified**; **SQL re-apply (`db push`) is not required** for staging DDL parity based on this preflight.

**Recommended action:** Owner-authorized  
`npx supabase migration repair 202610272000 --status applied --remote=jzlegcbotqfzevtczwhx`  
(not executed in this phase).

---

## 2. Migration file identity and inventory

| Attribute | Value |
|-----------|--------|
| **Path** | `supabase/migrations/202610272000_lock_profile_privilege_columns.sql` |
| **SHA-256** | `5f0f55fce3276c513e8efcfde1f3086c0b4d44758e417bd4ca5653f00bf73aa8` |
| **Lines** | 135 (includes header comment + `notify pgrst`) |

### 2.1 Functions (CREATE OR REPLACE)

| Function | Security | `search_path` | Behavior |
|----------|----------|---------------|----------|
| `prevent_client_profile_privilege_change()` | **INVOKER** (`security invoker`) | `public` | Early return for `service_role`. **INSERT:** reject client `is_admin` true or `account_type` ≠ `listener`; force `is_admin := false`. **UPDATE:** reject changes to `is_admin`, `account_type`, `id`, `user_id`. |
| `prevent_client_admin_role_grant()` | **INVOKER** | `public` | Early return for `service_role`. **INSERT:** reject `role = 'admin'`. **UPDATE:** reject changes touching `admin` role or status. |

### 2.2 Triggers

| Table | Trigger | Timing | Events | Function |
|-------|---------|--------|--------|----------|
| `profiles` | *(drop)* `prevent_client_account_type_change` | — | — | — |
| `profiles` | `prevent_client_profile_privilege_change` | **BEFORE** | **INSERT OR UPDATE** | `prevent_client_profile_privilege_change()` |
| `user_roles` | `prevent_client_admin_role_grant` | **BEFORE** | **INSERT OR UPDATE** | `prevent_client_admin_role_grant()` |

### 2.3 REVOKE (table-level, then column grants)

**`profiles`** — REVOKE `INSERT`, `UPDATE`, `DELETE` from `public`, `anon`, `authenticated`.

**`user_roles`** — same REVOKE from `public`, `anon`, `authenticated`.

### 2.4 GRANT

**`profiles` → `authenticated`**

- **INSERT** columns: `id`, `user_id`, `display_name`, `username`, `avatar_url`, `banner_url`, `bio`, `website`, `social_links`, `city`, `country`, `public_slug`, `preferred_language`, `created_at`, `updated_at`
- **UPDATE** columns: same editable set **except** `id`, `user_id`, `created_at` (not in UPDATE grant list)
- **SELECT** on full table

**`user_roles` → `authenticated`**

- **SELECT** only (no INSERT/UPDATE/DELETE)

### 2.5 Protected columns / objects (client JWT path)

| Location | Protected from client write |
|----------|-----------------------------|
| `profiles.is_admin` | No column INSERT/UPDATE privilege + trigger |
| `profiles.account_type` | No column INSERT/UPDATE privilege + trigger |
| `profiles.id`, `profiles.user_id` | UPDATE identity blocked in trigger; `id`/`user_id` INSERT allowed for signup-shaped rows |
| `user_roles` admin rows | No DML grants + trigger on `admin` role/status |

**Not modified in this migration:** RLS policies, CHECK constraints, other tables, `service_role` table privileges (implicit/full bypass via triggers).

### 2.6 Other DDL

- `COMMENT ON COLUMN profiles.is_admin` — service-role-only text (matches staging catalog).
- `notify pgrst, 'reload schema'`.

### 2.7 Idempotency

`CREATE OR REPLACE`, `DROP TRIGGER IF EXISTS`, repeat REVOKE/GRANT — safe to re-run.

---

## 3. Staging ref gate and history

**Independent ref checks (this run):**

| Source | `project_ref` |
|--------|-------------|
| `npx supabase projects list` | `jzlegcbotqfzevtczwhx` → **MDB Staging project** |
| `npx supabase migration list --remote=jzlegcbotqfzevtczwhx` | `target.project_ref`: **`jzlegcbotqfzevtczwhx`** |

**CLI history (2026-12-15):**

- `local: 202610272000`, `remote: ""` → **local-only pending**
- `202612141200`, `202612152030` → **matched** local and remote

**Catalog `schema_migrations`:**

```text
SELECT version FROM supabase_migrations.schema_migrations WHERE version = '202610272000'
→ 0 rows
```

(`202612141200`, `202612152030` present in broader history query; `202610272000` **absent**.)

**Remote-only history (no repo file):** 13 versions between repo and staging per [phase-8w32](./phase-8w32-full-staging-migration-alignment-audit.md). Effects are **not** assumed absent; for **this** migration, live DDL aligns with repo SQL despite missing history—consistent with manual or remote-only apply of equivalent DDL.

Read-only query script (artifact): `docs/audits/phase-8w34-staging-profile-privilege-catalog.sql`

---

## 4. Fresh staging catalog evidence

All via `npx supabase db query --read-only --remote=jzlegcbotqfzevtczwhx`.

### 4.1 `profiles` — table privileges (`authenticated`)

| SELECT | INSERT | UPDATE | DELETE |
|--------|--------|--------|--------|
| true | false | false | false |

(Column grants supply permitted INSERT/UPDATE; table-level UPDATE/INSERT false is **expected**.)

### 4.2 `profiles` — column privileges (`authenticated`)

| Column | INSERT | UPDATE | Migration expected |
|--------|--------|--------|-------------------|
| `display_name`, `username`, `avatar_url`, `banner_url`, `bio`, `website`, `social_links`, `city`, `country`, `public_slug`, `preferred_language`, `updated_at` | true | true | Match |
| `id`, `user_id`, `created_at` | true | false | Match |
| `is_admin`, `account_type` | false | false | Match |

### 4.3 `user_roles` — table privileges (`authenticated`)

| SELECT | INSERT | UPDATE | DELETE |
|--------|--------|--------|--------|
| true | false | false | false |

### 4.4 Triggers (enabled `O` = origin enabled)

**`profiles`**

1. `prevent_client_profile_privilege_change` — `BEFORE INSERT OR UPDATE` → `prevent_client_profile_privilege_change()`
2. `protect_profiles_founding_artist_columns` — unrelated founding guard (expected on staging)

**Absent:** `prevent_client_account_type_change` trigger (migration drops it).

**`user_roles`**

1. `prevent_client_admin_role_grant` — `BEFORE INSERT OR UPDATE` → `prevent_client_admin_role_grant()`

### 4.5 Trigger functions

| Function | `prosecdef` (SECURITY DEFINER) | `proconfig` |
|----------|-------------------------------|-------------|
| `prevent_client_profile_privilege_change` | **false** (invoker) | `search_path=public` |
| `prevent_client_admin_role_grant` | **false** | `search_path=public` |
| `prevent_client_account_type_change` | **true** | `search_path=public` |

**Note:** Legacy function `prevent_client_account_type_change` remains from `202609191001` but its **trigger is not** on `profiles`. The `202610272000` file does not `DROP FUNCTION` it. This is **cosmetic drift**, not a client bypass (superseded trigger + column revokes).

### 4.6 Trusted writer (`service_role`)

| `profiles` INSERT | `profiles` UPDATE | `user_roles` INSERT | `user_roles` UPDATE |
|-------------------|-------------------|---------------------|---------------------|
| true | true | true | true |

### 4.7 Column comment

`profiles.is_admin` description on staging:  
`Service-role only. Authenticated clients have no insert or update privilege on this column.`  
→ **Matches migration.**

### 4.8 Parity summary

| Migration expectation | Staging (fresh) |
|----------------------|-----------------|
| Column grant/revoke matrix | **Match** |
| Active privilege triggers | **Match** |
| `user_roles` client DML blocked | **Match** |
| `service_role` write path | **Match** |
| `is_admin` comment | **Match** |
| History row `202610272000` | **Missing** |

**Conclusion:** Catalog parity for migration **effects** is **complete**; history registration is the outstanding item.

---

## 5. Application compatibility

| Surface | Client | Writes privileged fields? | Post-migration / staging |
|---------|--------|---------------------------|---------------------------|
| `app/api/user-profile/route.ts` | `getSupabaseServerClient()` | No — updates `display_name`, `username`, `bio`, etc. | **OK** |
| `app/api/profile-avatar/route.ts` | service_role | `avatar_url` only | **OK** |
| `lib/sync-auth-user-metadata.ts` (`ensureProfileRow`) | service_role | `account_type` from existing row / server logic | **OK** |
| Direct PostgREST as `authenticated` | user JWT | Blocked on `is_admin`, `account_type`, `user_roles` DML | **Intended** |
| Admin / launch (`app/api/launch/admin/route.ts`, `lib/admin-auth.ts`) | service_role reads | No client promotion | **OK** |

Legitimate profile edits through app APIs remain on **service_role** and use only granted columns; staging column privileges would allow the same fields if a client ever used the anon key with a user JWT.

---

## 6. Verifier diagnosis (`verify-effective-role-access.mjs`)

| Check | Result |
|-------|--------|
| **FAIL:** `video-upload creator gate` | Asserts `videoUpload.includes("requireCreatorUploadAccess")` |
| **Actual code:** `app/api/video-upload/route.ts` | Uses `requireVideoUploadAccess` (line 233) |
| **`lib/resolved-account-role.ts`** | `requireVideoUploadAccess` **delegates** to `requireCreatorUploadAccess` |

**Classification:** **Stale assertion** in `verify-effective-role-access.mjs` — not a security regression, not environment/fixture failure.

**Corroboration:** `node lib/require-video-upload-access.test.mjs` → **PASS** (documents delegate contract).

**Remediation (out of scope for 8W.34):** Extend static check to accept `requireVideoUploadAccess` or `requireCreatorUploadAccess` without weakening the creator gate requirement.

**This run:** 35/36 PASS in `verify-effective-role-access.mjs`; unrelated to profile privilege migration.

---

## 7. Docker-dependent verification

| Check | Result |
|-------|--------|
| `docker info` | Client **29.10.1** present |
| `docker ps` / `verify-profile-privilege-lock.mjs` | **`permission denied`** on `unix:///var/run/docker.sock` (agent user not in `docker` group) |

**Status:** `scripts/verify-profile-privilege-lock.mjs` **not run** — requires local container `supabase_db_music-data-base` on `127.0.0.1:54322` via Docker exec.

**No installation or system changes** attempted.

---

## 8. Decision

| Option | Assessment |
|--------|------------|
| **History-only `migration repair 202610272000 --status applied --remote=jzlegcbotqfzevtczwhx`** | **Recommended** — DDL parity demonstrated; records history without redundant SQL |
| **Further investigation** | **Not required** for privilege boundaries; optional function-body byte compare vs repo file if owner wants zero ambiguity |
| **`db push` / SQL apply** | **Not justified** by drift evidence; idempotent but redundant unless a future preflight fails §4 |

---

## 9. Owner prerequisites (before any mutation)

1. Confirm dashboard project **`jzlegcbotqfzevtczwhx`**.
2. Accept this preflight catalog snapshot or re-run §4 queries read-only.
3. **Explicit authorization** for `migration repair` on `202610272000` only.
4. Post-repair: `migration list --remote=jzlegcbotqfzevtczwhx` shows `202610272000` matched local/remote.
5. Optional: run `verify-profile-privilege-lock.mjs` on a host with Docker socket access.
6. Staging smoke: profile update + admin promotion path (not Production).

**Not authorized here:** repair, push, Production, blind combined migration batches.

---

## 10. Summary

| Item | Status |
|------|--------|
| Migration SHA-256 recorded | **Yes** |
| Fresh staging catalog | **Parity with migration effects** |
| History row `202610272000` | **Missing** |
| History-only repair justified | **Yes** |
| App compatibility | **Yes** |
| Verifier FAIL | **Stale string match** (not security) |
| Docker privilege lock test | **Blocked** (socket permission) |
| **Verdict** | **PASS** |