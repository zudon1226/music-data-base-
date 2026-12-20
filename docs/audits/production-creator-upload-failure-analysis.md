# Production creator upload — failure analysis and repair plan

**Project:** `aehuszoadgqtbkxsliyy` (Production)  
**Evidence:** Live object audit (35 visible rows; 7 `FAIL`)  
**Date:** 2026-12-09  
**Scope:** Read-only repository inspection; no SQL executed against Production or Staging.

---

## Executive summary

Production has **core upload scaffolding** (tables, `founding_members`, `legal_acceptances`, storage buckets, storage INSERT policies, authenticated table grants, `owners_insert` policies on `songs` / `videos`). It is **missing or behind** the repository’s upload-authorization contract on four mechanical dimensions:

1. **`can_upload_creator_content`** — Live function body does not match `202609191200_require_approved_creator_upload.sql` (no `founding_members` / `approval_status` gate; null-user guard not detected by audit).
2. **`owners_insert` on `songs` / `videos`** — Policies exist but **do not reference** `can_upload_creator_content` (consistent with `202607140003`/`004` hardening, not `202609091001`).
3. **`public.videos` compatibility columns** — Migration `202607140002` not applied (0/4 columns).
4. **Platform-owner creator-upload legal acceptance** — No row for `creator_upload` / `2026-09-10` for an admin profile (app-layer gate; **not** fixed by DDL).

**Repair SQL companion:** `production-creator-upload-minimal-repair.sql` (DDL — run only after manual review).

**Unverified until owner SELECT:** Exact live `pg_get_functiondef` text, full list of non-`owners_insert` INSERT policies on `songs`/`videos`, and whether `public.is_platform_admin(uuid)` exists and matches repo.

---

## How audit checks map to repository truth

| Audit check | Mechanism in `production-staging-upload-object-audit.sql` |
|-------------|----------------------------------------------------------|
| `can_upload_creator_content_body_references_founding_members` | `position('founding_members' in pg_get_functiondef(...)) > 0` |
| `can_upload_creator_content_body_references_approval_status` | `position('approval_status' in pg_get_functiondef(...)) > 0` |
| `can_upload_creator_content_null_user_returns_false` | Source inference: body contains `check_user_id is null` and `return false` (see header in audit file) |
| `songs_owners_insert_calls_can_upload_creator_content` | `can_upload_creator_content` substring in `owners_insert` `WITH CHECK` |
| `videos_owners_insert_calls_can_upload_creator_content` | Same for `videos` |
| `videos_compatibility_columns_present` | Count of columns `mime_type`, `container`, `compatibility_status`, `compatibility_reason` on `public.videos` |
| `platform_admin_has_creator_upload_v2026_09_10` | `EXISTS` join `legal_acceptances` + `profiles` (`is_admin` or `account_type = 'admin'`) for policy version `2026-09-10` |

Migration history on Production is **not** treated as authoritative for live schema; failures are explained by **object-level** mismatch with repository migrations.

---

## Master matrix (all 7 audit failures)

| # | Audit `check_name` | Root cause (verified) | Repo source | Repair | Owner action |
|---|-------------------|------------------------|-------------|--------|----------------|
| 1 | `can_upload_creator_content_body_references_approval_status` | Live function body has no `approval_status` substring | Target: `202609191200_require_approved_creator_upload.sql` | `CREATE OR REPLACE` in minimal repair SQL | — |
| 2 | `can_upload_creator_content_body_references_founding_members` | Live function body has no `founding_members` substring | Same | Same | — |
| 3 | `can_upload_creator_content_null_user_returns_false` | Audit infers no null guard in live body; runtime must return `false` for null UUID | Same (`if check_user_id is null then return false;`) | Same | Optional post-repair `SELECT can_upload_creator_content(null::uuid)` |
| 4 | `platform_admin_has_creator_upload_v2026_09_10` | No `legal_acceptances` row for admin + `creator_upload` / `2026-09-10` | `202609101002_legal_acceptances.sql`, app `lib/legal-acceptance-service.ts` | **None (DDL)** | Log in as owner; accept via `/legal/creator-upload` + `POST /api/legal/acceptances` |
| 5 | `songs_owners_insert_calls_can_upload_creator_content` | `owners_insert` `WITH CHECK` lacks `can_upload_creator_content` | `202609091001_align_creator_rls_with_account_roles.sql` | Recreate `owners_insert` on `songs` | — |
| 6 | `videos_compatibility_columns_present` | `202607140002` columns not on `public.videos` | `202607140002_video_upload_compatibility_status.sql` | `ALTER TABLE` + index in repair SQL | — |
| 7 | `videos_owners_insert_calls_can_upload_creator_content` | Same as #5 for `videos` | `202609091001` | Recreate `owners_insert` on `videos` | — |

**UNKNOWN (pre-flight):** Exact live `pg_get_functiondef`, duplicate legacy INSERT policies, live owner email UUID.

---

## Founding-member approval gate (repo contract)

| Piece | Definition |
|-------|------------|
| **Table** | `public.founding_members` — `supabase/migrations/202607150001_founding_onboarding.sql`: `user_id uuid`, `approval_status text` check `pending` \| `approved` \| `rejected` |
| **Enforcement** | `202609191200_require_approved_creator_upload.sql`: after admin bypass, `exists (... founding_members fm where fm.user_id = check_user_id and fm.approval_status = 'approved')`; if not approved → `return false` before artist/producer role checks |
| **Production audit** | `founding_members_table_exists` **PASS** — table present; failures #1–2 prove the **function** does not yet enforce the gate |

---

## Failure 1–3 — `can_upload_creator_content` (function body)

### Audit

| Check | Actual | Expected |
|-------|--------|----------|
| `can_upload_creator_content_body_references_approval_status` | `false` | `true` |
| `can_upload_creator_content_body_references_founding_members` | `false` | `true` |
| `can_upload_creator_content_null_user_returns_false` | `true` | `false` |

*(For the null-user row, actual `true` means the audit did **not** infer a null guard; expected `false` is the required runtime behavior.)*

### Verified repository source

- **Target definition:** `supabase/migrations/202609191200_require_approved_creator_upload.sql`  
  - Null guard: `if check_user_id is null then return false;`  
  - Founding gate: `from public.founding_members fm` with `fm.approval_status = 'approved'`  
  - Depends on: `public.is_platform_admin`, `public.profiles`, `public.user_roles`, `public.founding_members`

- **Prior repo version (still in tree, superseded):** `supabase/migrations/202609091001_align_creator_rls_with_account_roles.sql`  
  - Has null guard and role/account_type logic  
  - **Does not** reference `founding_members` or `approval_status`

### Root cause (verified against audit + repo)

Live Production function definition is **not** `202609191200`. The failure pattern matches an **older or partial** `can_upload_creator_content` (at minimum: no `founding_members` / `approval_status` in `pg_get_functiondef`).

The null-user `FAIL` indicates the live body **does not match** the audit’s inferred guard pattern (exact live text: **UNKNOWN** in this session; owner should run pre-flight SELECT in repair script).

**Not the root cause:** Missing `founding_members` table — audit reported that table **PASS**; only the **function** omits the gate.

### Proposed repair

- `CREATE OR REPLACE` function exactly as in `202609191200_require_approved_creator_upload.sql` (included in minimal repair SQL).
- **Behavioral change:** Non-admin creators without `founding_members.approval_status = 'approved'` will be denied at RLS after policies are aligned (intended by repo).
- **Prerequisite:** `public.is_platform_admin(uuid)` must exist (defined in `202606150001_permanent_platform_owner.sql`). If absent, function replace will error — **UNKNOWN** on Production until pre-flight SELECT.

### Owner-only runtime check (optional, after repair)

```sql
-- SELECT-only; run in SQL Editor when function exists:
select public.can_upload_creator_content(null::uuid) as null_user_should_be_false;
```

---

## Failure 4 — `platform_admin_has_creator_upload_v2026_09_10`

### Audit

| Actual | Expected |
|--------|----------|
| `false` | `true` |

### Verified repository sources

| Area | Source |
|------|--------|
| Table / RLS | `supabase/migrations/202609101002_legal_acceptances.sql` |
| App policy version | `lib/legal-signup-validation.mjs` → `LEGAL_POLICY_VERSION = "2026-09-10"` |
| Upload API gate | `lib/legal-acceptance-service.ts` → `requireCurrentCreatorUploadAgreement` |
| Recording acceptances | `POST /app/api/legal/acceptances/route.ts` → `recordLegalAcceptances` (append-only via RLS `legal_acceptances_insert_own`) |
| Signup UI | `components/legal/signup-legal-acceptance.tsx` → `creator_upload` + `getCurrentPolicyVersion("creator_upload")` |

**Platform owner identity (repo migration intent, not live email verification):**

- `supabase/migrations/202606150001_permanent_platform_owner.sql` designates **`zudon1226@gmail.com`** as permanent platform admin (`is_platform_admin` checks `auth.users` email, `user_roles.admin`, and `profiles.is_admin` / `account_type = 'admin'`).
- That migration **does not** insert `legal_acceptances` rows (by design — no fabricated consent).

### Root cause

The audit looks for a **`legal_acceptances` row** with `policy_type = 'creator_upload'`, `policy_version = '2026-09-10'`, for a user linked to an **admin** `profiles` row. Production returned **no such row**.

Typical reasons (all consistent with repo; live row-level proof **UNKNOWN** here):

- Owner account predates creator-upload policy or was bootstrapped via SQL as `admin` without going through signup legal flow.
- Admin signed up as `listener` (signup does not require `creator_upload` for listeners — `lib/legal-signup-validation.mjs`).

### Required owner action (no SQL repair)

1. **Identify the live owner account** (recommended SELECT-only in SQL Editor as service role / dashboard):

   ```sql
   select p.id as profile_user_id, p.is_admin, p.account_type
   from public.profiles p
   where coalesce(p.is_admin, false)
      or lower(coalesce(p.account_type, '')) = 'admin';
   ```

   Cross-check with `is_platform_admin` behavior in app; repo email anchor: `zudon1226@gmail.com` (**live email UNKNOWN** until owner confirms).

2. **Accept the current Creator / Upload Agreement through the product** (legitimate consent — **do not** `INSERT` acceptance via repair script):
   - Review: [https://www.digitalmusicdatabase.com/legal/creator-upload](https://www.digitalmusicdatabase.com/legal/creator-upload)
   - While logged in as that user, record acceptance via authenticated **`POST /api/legal/acceptances`** with body:

     ```json
     {
       "userId": "<owner-auth-user-uuid>",
       "acceptances": [
         { "policyType": "creator_upload", "policyVersion": "2026-09-10" }
       ]
     }
     ```

     (Same version as `getCurrentPolicyVersion` in repo.)

3. **Re-run** audit row `platform_admin_has_creator_upload_v2026_09_10` or:

   ```sql
   select exists (
     select 1
     from public.legal_acceptances la
     inner join public.profiles p on p.id = la.user_id
     where la.policy_type = 'creator_upload'
       and la.policy_version = '2026-09-10'
       and (coalesce(p.is_admin, false) or lower(coalesce(p.account_type, '')) = 'admin')
   ) as platform_admin_has_acceptance;
   ```

**Note:** Upload APIs enforce this gate in application code (`requireCreatorUploadLegalAgreement` on upload routes). RLS on `legal_acceptances` requires **the authenticated user** to insert their own row.

---

## Failure 5 — `songs_owners_insert_calls_can_upload_creator_content`

### Audit

| Actual | Expected |
|--------|----------|
| `false` | `true` |

(`songs_owners_insert_policy_exists` **PASS** per your summary.)

### Verified repository source

**Target policy (songs):** `supabase/migrations/202609091001_align_creator_rls_with_account_roles.sql`

```sql
with check (
  user_id::text = auth.uid()::text
  and public.can_upload_creator_content(auth.uid())
);
```

**Likely Production state:** `owners_insert` from RLS hardening migrations such as `202607140003_harden_rls_security.sql` / `202607140004_harden_owned_public_rls.sql`, which set only:

`user_id::text = auth.uid()::text` (no upload function).

### Root cause

Policies were hardened for **ownership** but **`202609091001` policy replacement was not applied** on Production.

### Additional risk (UNKNOWN until owner SELECT)

`202606100005_fix_songs_videos_rls_insert.sql` creates **separate** insert policies named `Music Data Base authenticated insert song metadata` / `... video metadata` with **only** `user_id` check. If those still exist alongside `owners_insert`, PostgreSQL RLS OR-combines permissive policies — inserts could **bypass** `can_upload_creator_content` even after `owners_insert` is fixed.

**Pre-flight SELECT** (in repair file) lists all INSERT policies on `songs` and `videos`.

### Proposed repair

- `DROP` + `CREATE` `owners_insert` on `public.songs` per `202609091001` (minimal repair SQL §5).
- **Idempotent drops** of legacy insert policy names from `202606100005` on `songs` if present (shared §4 in repair SQL).

---

## Failure 6 — `videos_compatibility_columns_present`

### Audit

| Actual | Expected |
|--------|----------|
| `0` | `4` |

### Verified repository source

**`supabase/migrations/202607140002_video_upload_compatibility_status.sql`**

| Column | Type | Notes |
|--------|------|--------|
| `mime_type` | `text` | nullable; `add column if not exists` |
| `container` | `text` | nullable |
| `compatibility_status` | `text` | nullable |
| `compatibility_reason` | `text` | nullable |

Also creates index `videos_compatibility_status_idx` on `(compatibility_status)`.

*(Do not use `202608200001_podcast_phase1_foundation.sql` video column definitions — those are `not null default ''` on podcast tables, not the repo contract for `public.videos` upload compatibility.)*

### Root cause

Migration `202607140002` not applied on Production `public.videos`.

### Proposed repair

- Apply column + index DDL from that migration (in minimal repair SQL).
- **No backfill** of existing video rows (migration comment: existing rows not rewritten).

---

## Failure 7 — `videos_owners_insert_calls_can_upload_creator_content`

### Audit

| Actual | Expected |
|--------|----------|
| `false` | `true` |

(`videos_owners_insert_policy_exists` **PASS** per your summary.)

### Verified repository source

Same as Failure 5: `supabase/migrations/202609091001_align_creator_rls_with_account_roles.sql` — `owners_insert` on `videos` must include `user_id::text = auth.uid()::text` **and** `public.can_upload_creator_content(auth.uid())`.

### Root cause

Same as Failure 5: Production `owners_insert` reflects ownership-only hardening (`202607140003` / `202607140004`), not `202609091001`.

### Proposed repair

- `DROP` + `CREATE` `owners_insert` on `public.videos` (minimal repair SQL §5).
- Legacy video insert policy drops in repair SQL §4 if those policy names exist.

---

## What already passes (context)

Per your audit summary: songs/videos tables, `founding_members`, `legal_acceptances`, RLS enabled, storage buckets, storage INSERT policies, authenticated INSERT grants. Those are **unchanged** by the minimal repair script.

---

## Out of scope (explicit)

- Subscriptions, paid checkout, creator payouts, beta payment locks — **no changes** in repair SQL.
- Staging data copy, fabricated `legal_acceptances`, credentials, app deploys, migration history backfill.
- Applying full 97-migration delta — only objects tied to the **seven FAIL** rows.

---

## Pre-execution checklist

Run in Production SQL Editor **before** any DDL. **SELECT-only.**

- [ ] Confirm project ref is **Production** (`aehuszoadgqtbkxsliyy`).
- [ ] Run pre-flight block in `production-creator-upload-minimal-repair.sql` (function excerpt, policies list, column count).
- [ ] Confirm `public.is_platform_admin(uuid)` exists (required for new function body).
- [ ] List all INSERT policies on `songs` / `videos`; note any legacy `Music Data Base authenticated insert *` policies.
- [ ] **Backup / rollback plan:** capture current `pg_get_functiondef` for `can_upload_creator_content` and `pg_policies` rows for `owners_insert` (SELECT-only export).
- [ ] Schedule repair in low-traffic window; expect **stricter** upload RLS after apply (founding approval required for non-admins).
- [ ] **Do not** include legal acceptance INSERT in repair run.
- [ ] After DDL: re-run `production-staging-upload-object-audit.sql` Production block.
- [ ] Owner completes creator-upload acceptance (Failure 4) via app/API.
- [ ] Optional E2E: owner upload on Production web (desktop + mobile) — **UNKNOWN** until performed.

---

## Is `production-creator-upload-minimal-repair.sql` safe to run?

**Conditionally yes, only after manual review** of pre-flight SELECT output.

| Safe characteristics | Caveats |
|---------------------|---------|
| Idempotent `IF NOT EXISTS` columns; `CREATE OR REPLACE` function; targeted `DROP POLICY IF EXISTS` | Tightens who can INSERT into `songs`/`videos` at database layer |
| Does not touch storage buckets, grants (except function `GRANT EXECUTE` if missing), payments | Dropping legacy insert policies may break uploads that relied on permissive metadata-only RLS |
| No data deletion | Requires `is_platform_admin` and `founding_members` schema as already present |

**Label:** DDL script — **not executed** in this task; owner applies manually when checklist is green.

---

## Suggested execution order

1. Owner pre-flight SELECTs.  
2. Apply `production-creator-upload-minimal-repair.sql` DDL sections (review in transaction).  
3. Owner legal acceptance (Failure 4).  
4. Re-run object audit.  
5. Production E2E upload test (approved founding creator + owner).