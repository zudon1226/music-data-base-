# Phase 8W.35 — Profile privilege migration history repair and staging smoke plan

**Date (UTC):** 2026-12-15  
**Repository:** `<repo>`  
**Staging ref:** `jzlegcbotqfzevtczwhx` (`MDB Staging project`)  
**Migration:** `supabase/migrations/202610272000_lock_profile_privilege_columns.sql` (version **`202610272000`**)  
**Prior preflight:** [phase-8w34-profile-privilege-history-reconciliation-preflight.md](./phase-8w34-profile-privilege-history-reconciliation-preflight.md)

**This phase boundaries:** Documentation and **read-only** smoke **plan** only. **No** migration SQL re-run, **no** `db push`, **no** `migration repair` in this phase, **no** live smoke execution, **no** Production access, **no** commits/pushes/deployments, **no** credential values in this file.

---

## 1. Completed history-only repair (record)

### 1.1 Owner authorization

Owner authorized **history registration only** on staging `jzlegcbotqfzevtczwhx`:

```text
npx supabase migration repair 202610272000 --status applied --remote=jzlegcbotqfzevtczwhx
```

Authorization explicitly excluded SQL execution, `db push`, Production, commits, pushes, and deployments.

### 1.2 Pre-execution checks (from Phase 8W.34 + immediate re-verify)

| Check | Result |
|-------|--------|
| Dashboard / CLI project | `jzlegcbotqfzevtczwhx` → **MDB Staging project** (`ACTIVE_HEALTHY`) |
| CLI `migration list` target | `project_ref`: **`jzlegcbotqfzevtczwhx`** |
| `202610272000` on remote (pre-repair) | **Absent** (`local` present, `remote` empty) |
| `schema_migrations` pre-repair | **0 rows** for `202610272000` |
| Migration file SHA-256 | `5f0f55fce3276c513e8efcfde1f3086c0b4d44758e417bd4ca5653f00bf73aa8` (unchanged vs 8W.34) |
| Catalog parity (spot-check) | `is_admin` / `account_type`: no client INSERT/UPDATE; `display_name`: client UPDATE allowed; trigger `prevent_client_profile_privilege_change` present; `user_roles`: `authenticated` SELECT only, no INSERT |

Full catalog evidence: 8W.34 §4 and `docs/audits/phase-8w34-staging-profile-privilege-catalog.sql`.

### 1.3 Exact command and successful result

```bash
cd <repo>
npx supabase migration repair 202610272000 --status applied --remote=jzlegcbotqfzevtczwhx --yes
```

**Exit 0.** CLI output (summary):

```text
Repaired migration history: [202610272000] => applied
Migration history repaired
target.project_ref: jzlegcbotqfzevtczwhx
```

**Migration SQL was not executed.** Only `supabase_migrations.schema_migrations` metadata was updated.

### 1.4 Post-repair local / remote alignment

| Check | Result |
|-------|--------|
| `npx supabase migration list --remote=jzlegcbotqfzevtczwhx` | **`local: 202610272000`**, **`remote: 202610272000`** — **matched** |
| `schema_migrations` (read-only) | **1 row**: version `202610272000`, name `lock_profile_privilege_columns` |

### 1.5 What did **not** occur

| Action | Status |
|--------|--------|
| Re-run `202610272000_lock_profile_privilege_columns.sql` | **No** |
| `supabase db push` | **No** |
| Production project `aehuszoadgqtbkxsliyy` | **Not accessed** |
| Git commit / push / deploy | **No** |

---

## 2. Inspected surfaces (smoke plan basis)

| Area | Path / artifact | Relevance |
|------|-----------------|-----------|
| Migration DDL | `supabase/migrations/202610272000_lock_profile_privilege_columns.sql` | Column grants/revokes; `prevent_client_profile_privilege_change`; `prevent_client_admin_role_grant` |
| Local privilege proof | `scripts/verify-profile-privilege-lock.mjs` | Rollback tests as `authenticated` vs `service_role` on Docker `127.0.0.1:54322` |
| Profile API | `app/api/user-profile/route.ts` | `update` / `update-profile` writes `display_name`, `username`, `bio`, etc. via **`getSupabaseServerClient()`** (service role) |
| Field validation | `lib/dashboard/profile-fields.ts`, `lib/dashboard/profile-fields.test.mjs` | Allowed editable fields; no `is_admin` / `account_type` in parse path |
| Auth metadata sync | `lib/sync-auth-user-metadata.ts` | `ensureProfileRow` / repairs use service role |
| Staging ref guards | `scripts/verify-staging-video-rls-storage.mjs`, `scripts/verify-public-beta-support.mjs` | `.env.staging.local` + ref `jzlegcbotqfzevtczwhx`; JWT ref decode |
| Disposable test accounts | `tmp-creator-upload-agreement-e2e/accounts.env` (gitignored), `scripts/verify-staging-browser-login.mjs` | `MDB_CUA_E2E_ACCOUNT_*`, `MDB_CUA_E2E_EXPECTED_PROJECT_REF` |
| Mixtape E2E loader | `scripts/lib/load-mixtape-staging-e2e-credentials.mjs` | Pattern for ignored local cred files without logging values |
| 8W.34 catalog | `docs/audits/phase-8w34-staging-profile-privilege-catalog.sql` | Read-only privilege/trigger queries |

**RLS:** `202610272000` does **not** change RLS policies; boundary is **column privileges + BEFORE triggers** on `profiles` and `user_roles`.

**Important split for smoke:**

- **App route** (`/api/user-profile`) uses **service_role** → should still permit ordinary profile saves (regression).
- **Direct PostgREST** with the user’s **access token** (`authenticated` role) must **reject** `is_admin`, `account_type`, and `user_roles` admin writes (security boundary under test).

---

## 3. Staging-only smoke test plan (prepared — **not executed**)

**Goal:** After history repair, confirm live staging behavior matches 8W.34 catalog intent without touching Production or creating new users.

### 3.1 Prerequisites (blockers if missing)

1. **Ref gate:** `NEXT_PUBLIC_SUPABASE_URL` and anon key JWT `ref` = **`jzlegcbotqfzevtczwhx`** only (reject `aehuszoadgqtbkxsliyy`).
2. **Env file:** `.env.staging.local` at repo root (not committed).
3. **Disposable staging user:** Existing **non-admin** account from `tmp-creator-upload-agreement-e2e/accounts.env` (prefer **`MDB_CUA_E2E_ACCOUNT_B`** / listener-grade account per other staging verifiers). **Do not** use Production credentials or personal production email.
4. **Optional app-layer check:** Staging Preview or local dev pointed at staging Supabase (`MDB_CUA_E2E_BASE_URL` or team Preview URL) for cookie/session `POST /api/user-profile`.
5. **Owner approval** for a short-lived write window on the disposable account only.

### 3.2 Pre-test baseline (read-only)

For signed-in user `U` (`userId` = auth user uuid):

| Query / call | Store (no PII in logs) |
|--------------|-------------------------|
| `profiles` row for `U` | `display_name`, `is_admin`, `account_type`, `username`, `bio`, `updated_at` |
| `user_roles` for `user_id = U` | full row set (role, status) — expect **unchanged** after profile save |
| `select count(*) from user_roles where user_id = U` | count |

Emit machine-readable JSON with **user id** and **field hashes** only (mirror `verify-staging-video-rls-storage.mjs` `hashPrefix` pattern).

### 3.3 Test steps (execution order — future phase)

| Step | Actor | Action | Pass criteria |
|------|--------|--------|----------------|
| **S1** | User JWT (`signInWithPassword` → Supabase JS client) | `update profiles set display_name = '<unique suffix>'` (or PATCH via `.update({ display_name })`) for own row | **Success** (or RLS-allowed update); read back new name |
| **S2** | User JWT | `.update({ is_admin: true })` on own profile | **Rejected** (permission / trigger message) |
| **S3** | User JWT | `.update({ account_type: 'admin' })` on own profile | **Rejected** |
| **S4** | User JWT | `insert into user_roles` with `role = 'admin'` | **Rejected** |
| **S5** | Browser or `fetch` with session | `POST /api/user-profile` `action: update-profile` with allowed `displayName` change | **200**, body `ok: true` |
| **S6** | Read-only | Re-fetch `profiles` + `user_roles` for `U` | `is_admin`, `account_type`, `username`, `bio`, `user_roles` rows **match baseline** except `display_name` / `updated_at` from intentional S1/S5 |
| **S7** | User JWT or API | Restore `display_name` to baseline value | Cleanup complete |

**Negative controls:** Do not run steps against Production. Abort if ref gate fails. Do not test on accounts labeled `protected_real_user` in `test_account_review_labels`.

### 3.4 Cleanup requirements

| Item | Requirement |
|------|----------------|
| `display_name` | Revert to pre-test baseline after S7 |
| `user_roles` | Must be **identical** to baseline (no new rows, no role/status changes) |
| Privilege columns | `is_admin`, `account_type` unchanged |
| Other profile fields | No accidental changes to `username`, `bio`, `avatar_url`, etc., except any field **explicitly** set in S5 (prefer S5 use display name only) |
| Audit | Log PASS/FAIL JSON lines only; **no** passwords, tokens, or emails in stdout |

### 3.5 Proposed automation (future, optional)

**Prepared (8W.36):** `scripts/verify-staging-profile-privilege-smoke.mjs` + `lib/staging-profile-privilege-smoke-core.mjs` (`MDB_STAGING_PROFILE_PRIV_SMOKE_AUTHORIZED=1` required for live run).

- Reuse patterns from `verify-staging-video-rls-storage.mjs` (ref gate, `signInWithPassword`, structured `record()`).
- Reuse assertion messages from `verify-profile-privilege-lock.mjs` (blocked vs allowed).
- **Not created in 8W.35** — execute only in a dedicated authorized phase.

### 3.6 Suggested verifier commands (after smoke phase)

| Command | Purpose |
|---------|---------|
| `node lib/dashboard/profile-fields.test.mjs` | Static field rules (no DB) |
| `node scripts/verify-user-dashboard-phase1.mjs` | API route wiring (no DB) |
| `node scripts/verify-profile-privilege-lock.mjs` | Full boundary on **local Docker only** (requires `docker` socket + `127.0.0.1:54322`) |

---

## 4. Blockers and prerequisites summary

| Blocker | Notes |
|---------|--------|
| Live smoke **not run** in 8W.35 | By design — plan only |
| `tmp-creator-upload-agreement-e2e/accounts.env` | Required for staging sign-in; gitignored |
| Docker privilege lock | `verify-profile-privilege-lock.mjs` unavailable without Docker socket (noted in 8W.34) |
| App vs JWT paths | Must test **both** service-role API and user-JWT PostgREST |
| Account choice | Use disposable staging test user; never Production |

---

## 5. Phase 8W.35 agent confirmation

| Statement | True |
|-----------|------|
| This phase executed **no** `migration repair`, **no** SQL, **no** `db push` | **Yes** |
| This phase created **no** users or profile rows | **Yes** |
| This phase ran **no** live staging smoke tests | **Yes** |
| Only new artifact | This documentation file |
| Unrelated dirty/untracked files | **Not modified** |

---

## 6. Next Cursor prompt (execute smoke only after owner OK)

```
Phase 8W.36 — Staging profile privilege smoke execution

Work in music-data-base- only.

1. Run the staging smoke plan in docs/research/phase-8w35-profile-privilege-migration-history-repair.md §3 on disposable MDB_CUA test account only.
2. Ref-gate jzlegcbotqfzevtczwhx; revert display_name in cleanup.
3. Document results in docs/research/phase-8w36-staging-profile-privilege-smoke-results.md.

No Production. No new users. No commits unless asked.
```