# Production upload readiness — final verification (read-only)

**Date:** 2026-12-09  
**Repository:** `music-data-base-` (nested clone)  
**Git branch:** `main`  
**Git HEAD:** `4d47b9d49640018d9c5c5cd71c1413bf2cc33b49` (`fix(sidekick): restore desktop header launcher placement`)  
**Working tree:** clean (`main...origin/main`)  

**Supabase projects (by ref):**

| Target | Project ref |
|--------|-------------|
| Production (locked in app code) | `aehuszoadgqtbkxsliyy` |
| Staging (audit target) | `jzlegcbotqfzevtczwhx` |

**Production app URL:** https://www.digitalmusicdatabase.com (Vercel `server: Vercel` on HTTP probe)

---

## 1. Executive verdict

### **BLOCKED**

Live verification of **both** migration histories, upload-critical schema/RLS, Storage, and test-creator eligibility **could not be completed** on this audit host. **PASS** criteria (section 12 of the verification brief) are **not** met.

**Song upload on Production:** **Not verified** (code path present; live DB/Storage/eligibility **UNKNOWN**).  
**Video upload on Production:** **Not verified** (same).

**Do not** tell creators to begin uploads until credential-backed read-only SQL and Storage checks pass on **Production** `aehuszoadgqtbkxsliyy`, and at least one approved creator completes a non-destructive E2E on https://www.digitalmusicdatabase.com.

---

## 2. Repository and environment verification

| Check | Classification | Result |
|-------|----------------|--------|
| Repo path / branch / HEAD | **VERIFIED LIVE** (git) | Nested repo; `main` @ `4d47b9d` |
| Production code targets Production Supabase | **VERIFIED REPOSITORY** | `lib/supabase-config.ts`: `SUPABASE_PROJECT_REF = "aehuszoadgqtbkxsliyy"` |
| Local env: Production API keys | **VERIFIED LIVE** (probe) | Parent `../.env.local`: `NEXT_PUBLIC_SUPABASE_URL` host ref = `aehuszoadgqtbkxsliyy`; service role REST probe → **HTTP 401** (keys invalid or rotated on this machine) |
| Local env: Production `DATABASE_URL` | **VERIFIED LIVE** (filesystem) | **Not present** in parent `.env.local` or nested repo |
| Local env: Staging `DATABASE_URL` | **VERIFIED LIVE** (filesystem) | Present in parent `../.env.staging.local`; host targets **staging** pooler (`jzlegcbot` family) |
| Staging DB connect | **VERIFIED LIVE** (probe) | **PostgreSQL 28P01** — password authentication failed for user `postgres` (credentials stale/wrong; no bypass attempted) |
| Production deployment SHA (Vercel) | **UNKNOWN** | GitHub Deployments API returned **stale** Production SHAs from 2026-06; not reconfirmed via Vercel API this run. Prior release workflow cited `4d47b9d` on www — treat as **unverified** until owner confirms Vercel Production commit. |
| Preview / staging **app** commit | **UNKNOWN** | No Vercel read access from this host; Preview Supabase URL not verified without dashboard/env read (secrets not inspected). |
| Preview vs staging Supabase | **UNKNOWN** | Staging SQL credentials exist in `.env.staging.local`; app `NEXT_PUBLIC_*` in parent `.env.local` points at **Production** ref — local Preview behavior depends on Vercel env, not assumed. |

**No environment files were modified.**

---

## 3. Migration history comparison

### 3.1 Live query status

| Project | Query | Status | Classification |
|---------|--------|--------|----------------|
| Production `aehuszoadgqtbkxsliyy` | `select version, name from supabase_migrations.schema_migrations order by version` | **Not executed** — no valid Production `DATABASE_URL` or working service role | **UNKNOWN** |
| Staging `jzlegcbotqfzevtczwhx` | Same | **Not executed** — `28P01` on connect | **UNKNOWN** |

### 3.2 Repository inventory

**98** ordered migration files under `supabase/migrations/` (full list in appendix). This is the **repository** source of truth for intended schema; it is **not** proof of what is applied on either project.

### 3.3 Comparison matrices (live)

| Set | Status |
|-----|--------|
| Applied on both | **UNKNOWN** |
| Applied on staging only | **UNKNOWN** |
| Applied on Production only | **UNKNOWN** |
| In repo, unapplied on Production | **UNKNOWN** (requires Production migration query diff) |
| In repo, unapplied on staging | **UNKNOWN** |
| Filename/version conflicts | **UNKNOWN** (repo uses consistent `YYYYMMDDHHMMSS_name` prefixes; live `schema_migrations.name` not read) |

### 3.4 Upload-critical migrations (repo) — review queue

Do **not** infer missing filenames until live diff is run. These are the migrations the audit prioritizes for **upload** parity review:

**P0**

- `202609101002_legal_acceptances.sql`
- `202609091001_align_creator_rls_with_account_roles.sql`
- `202609191200_require_approved_creator_upload.sql`
- `202606100003_verify_and_fix_videos_storage.sql`
- `202606100005_fix_songs_videos_rls_insert.sql`

**P1**

- `202606100001_fix_videos_storage_upload_policies.sql`
- `202606100002_fix_videos_storage_cors_upload_policy.sql`
- `202606100004_fix_public_videos_rls_insert.sql`
- `202606110001_fix_videos_service_role_rls.sql`
- `202606110002_fix_videos_insert_ownership_policies.sql`
- `202607140002_video_upload_compatibility_status.sql`
- `202607150001_founding_onboarding.sql`
- `202607150002_harden_founding_members_rls.sql`
- `202607150003_align_founding_rls_verification.sql`

**P2**

- `202606080007_phase6_storage_buckets.sql` (covers/albums/beats; songs/videos also appear in 10000x / 607140005)
- `202609050001_song_usage_permissions.sql`
- `202610172000_catalog_moderation_hold.sql` (moderation/publish, not raw bytes)

**Dependencies / supersession (repository review):**

- `202609091001` defines `owners_insert` on `songs`/`videos` using `can_upload_creator_content()`; **body** of that function is **replaced** by `202609191200` (founding approval).
- Storage boundary policies in `202607140004_harden_owned_public_rls.sql` and `202607140005_fix_rls_verification_gaps.sql` reference `songs` and `videos` buckets — live policy set may depend on these even when earlier video-specific migrations ran.

**Songs bucket (repository):** Early schema `202606030002_create_songs_table.sql`; bucket/public storage patterns in `202606080007`, `202607140005`, and upload fix migrations — live bucket row **UNKNOWN**.

---

## 4. Database object comparison (live)

All rows below are **UNKNOWN** until Production + staging SQL succeeds.

| Object | Expected (repository) | Production live | Staging live |
|--------|------------------------|-----------------|--------------|
| `public.songs` | Table + RLS | **UNKNOWN** | **UNKNOWN** |
| `public.videos` | Table + RLS | **UNKNOWN** | **UNKNOWN** |
| `public.founding_members` | Table + approval gate | **UNKNOWN** | **UNKNOWN** |
| `public.legal_acceptances` | Table + append-only RLS | **UNKNOWN** | **UNKNOWN** |
| `public.user_roles` | Active role rows | **UNKNOWN** | **UNKNOWN** |
| `public.profiles` | `account_type`, admin flags | **UNKNOWN** | **UNKNOWN** |
| `public.can_upload_creator_content(uuid)` | Matches `202609191200` semantics | **UNKNOWN** | **UNKNOWN** |

### 4.1 `can_upload_creator_content` — repository contract (**VERIFIED REPOSITORY**)

From `202609191200_require_approved_creator_upload.sql` (intended live behavior after apply):

1. `null` user → false  
2. **Platform admin** (`is_platform_admin`) → true  
3. Profile admin / `account_type = admin` → true  
4. **`founding_members.approval_status = 'approved'`** required else false  
5. Artist/producer via `profiles.account_type` and/or active `user_roles` (artist/producer normalization) → true  

**Live definition on Production:** **UNKNOWN** — run:

```sql
select pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'can_upload_creator_content';
```

Compare output to `supabase/migrations/202609191200_require_approved_creator_upload.sql` (do not treat the file as proof of Production state).

### 4.2 RLS policies (live)

Expected policy names (partial, from migrations):

| Table | Policies to verify |
|-------|-------------------|
| `songs` | `owners_insert` (091001) + any legacy public read policies |
| `videos` | `owners_insert` + video read/insert policies from 100003–100005, 110002 |
| `founding_members` | Owner-scoped select/insert (150001–150003) |
| `legal_acceptances` | `legal_acceptances_select_own`, `legal_acceptances_insert_own` |
| `storage.objects` | Video/song bucket policies + `app_bucket_*_boundary_v2`, `app_public_bucket_owner_update_v2` (140004/140005) |

**Production vs staging diff:** **UNKNOWN**

### 4.3 Grants (live)

Repository grants execute on `can_upload_creator_content` to `authenticated`, `service_role` (091001).  
**Unexpected anon/authenticated table grants:** **UNKNOWN**

---

## 5. Storage comparison (live)

| Bucket | Repository expectation | Production | Staging |
|--------|------------------------|------------|---------|
| `songs` | Used by `app/api/upload-audio` (`SONGS_BUCKET = "songs"`); public read + authenticated folder = `auth.uid()` in hardened migrations | **UNKNOWN** | **UNKNOWN** |
| `videos` | `202606100003`: public bucket, 1GB limit, MIME list in migration; policies for authenticated upload | **UNKNOWN** | **UNKNOWN** |

Per-bucket fields to verify in Supabase UI or SQL (read-only): `public`, `file_size_limit`, `allowed_mime_types`, policy names and `with check` folder ownership.

**No Storage changes were made.**

---

## 6. Legal acceptance gate

| Item | Classification | Result |
|------|----------------|--------|
| Current `creator_upload` version in code | **VERIFIED REPOSITORY** | `2026-09-10` via `lib/legal-signup-validation.mjs` and `getCurrentPolicyVersion("creator_upload")` in `lib/legal-policies.ts` |
| Gate implementation | **VERIFIED REPOSITORY** | `requireCurrentCreatorUploadAgreement` in `lib/legal-acceptance-service.ts` queries `legal_acceptances` for `policy_type = creator_upload` and **current** version |
| HTTP status when missing | **VERIFIED REPOSITORY** | **403** with message: *"You must accept the current Creator / Upload Agreement before uploading…"* |
| `legal_acceptances` table on Production | **UNKNOWN** | REST 401 with local keys; no SQL |
| Aggregate acceptance counts (no PII) | **UNKNOWN** | Requires live SQL |

### Known Production 403 consistency

**VERIFIED REPOSITORY:** The observed **403** with the Creator / Upload Agreement text is **fully consistent** with:

- Missing row in `legal_acceptances` for `(user_id, creator_upload, 2026-09-10)`, or  
- Row only for an **older** `policy_version`.

It is **not** proof that migrations are missing (table could exist with empty rows). A **500** or PostgREST schema error would suggest missing table or RLS misconfiguration instead.

**UX note (repository):** Signup wires creator agreement (`components/legal/signup-legal-acceptance.tsx`); `POST /api/legal/acceptances` can record acceptances post-signup, but dedicated “account settings” UI for re-accept was **not** found beyond that API.

---

## 7. Creator upload API verification

### 7.1 Gate order (**VERIFIED REPOSITORY**)

**`app/api/upload-audio/route.ts` — `requireAudioUploadUser`:**

1. User ID / session match  
2. `requireMatchingUserId` (auth)  
3. `requireUploadAllowedForUserId` (upload lock + founding `canUpload` / owner allowlist) → **503** when locked  
4. `requireCreatorUploadAccess` → **403** *"Artist and Producer accounts only"*  
5. `requireCreatorUploadLegalAgreement` → **403** Creator / Upload Agreement  
6. `prepare-storage-upload`: `createSignedUploadUrl` on `songs`  
7. Metadata: `songs` insert (RLS + service client patterns in route)

**`app/api/video-upload/route.ts` — `requireAuthenticatedUploadUser` then per-handler lock:**

1. Bearer + user ID match  
2. `requireCreatorUploadAccess` → **403** role (`step: creator-role-required`)  
3. `requireCreatorUploadLegalAgreement` → **403** legal (`step: creator-upload-agreement-required`)  
4. **`getUploadLockFailure`** (after auth on prepare/direct/metadata) → **503** uploads locked  
5. Signed URL / storage upload / metadata save on `videos`

**Founding approval (DB layer):** Not a separate HTTP message in these gates; enforced by RLS `can_upload_creator_content()` on insert if function matches `202609191200` — would surface as insert/RLS or storage errors depending on path (**UNKNOWN** live).

### 7.2 Error separation (**VERIFIED REPOSITORY**)

| Symptom | Typical status | Mechanism |
|---------|----------------|-----------|
| Missing legal acceptance | 403 | `requireCurrentCreatorUploadAgreement` |
| Missing creator role | 403 | `requireCreatorUploadAccess` |
| Upload lock (non-allowlisted, non-founding-upload) | 503 | `requireUploadAllowedForUserId` / `getUploadLockFailure` |
| Founding not approved | App: may block via lock/founding `canUpload`; DB: `can_upload_creator_content` false | **UNKNOWN** exact user-visible message on Production |
| Storage / signed URL failure | 500 | Supabase storage errors in route handlers |

**`app/api/legal/acceptances/route.ts`:** Validates policy version matches `getCurrentPolicyVersion`; signup context uses `recordSignupLegalAcceptances`; otherwise `recordLegalAcceptances` (**VERIFIED REPOSITORY**).

---

## 8. Test creator eligibility

| Requirement | Production live | Classification |
|-------------|-----------------|--------------|
| Artist or Producer role (`profiles` / `user_roles`) | **UNKNOWN** | No valid API/SQL |
| `founding_members.approval_status = 'approved'` (if RLS function at 191200) | **UNKNOWN** | |
| `legal_acceptances` for `creator_upload` @ `2026-09-10` | **UNKNOWN** | |
| Upload lock bypass (owner email allowlist / founding `canUpload` when `NEXT_PUBLIC_UPLOADS_LOCKED`) | **UNKNOWN** for Vercel Production env | Env names only; values not read |

**Read-only checks (owner runs in SQL editor; substitute UUID; do not paste PII into tickets):**

```sql
-- Replace :uid with creator auth UUID only in a private session
select account_type, is_admin from public.profiles where id = :uid or user_id = :uid;
select role, status from public.user_roles where user_id = :uid and status = 'active';
select approval_status from public.founding_members where user_id = :uid;
select policy_type, policy_version, accepted_at
from public.legal_acceptances
where user_id = :uid and policy_type = 'creator_upload';
```

**Test creator upload-ready:** **UNKNOWN**

---

## 9. Migrations recommended for Production (after live diff only)

**None recommended from this audit** until Production `schema_migrations` is retrieved and diffed against staging and the repository.

When live diff is available, apply **only** migrations that are:

- Present on staging **and** in the repository **and** missing on Production, **and**  
- Required for upload (P0/P1 above) or their superseding chain, **and**  
- Reviewed for payment/subscription side effects (schema may exist while app locks remain).

**Exact missing filenames on Production:** **UNKNOWN** (placeholder list empty by design).

---

## 10. Must NOT move to Production

- Staging **catalog/content** rows (songs, videos, media files, users).
- Disabling public-beta **payment, subscription, payout, or upload locks** via env without explicit launch approval.
- Assuming staging **founding approvals** or **legal_acceptances** apply to Production users.
- Applying **payment go-live** or marketplace migrations as a substitute for upload verification without separate security review (`202609051002`, `202609051003`, etc.).
- `202607150004_test_account_cleanup.sql` **data** patterns or staging-only cleanup runs on Production.
- Copying `.env.staging.local` database passwords or rotating keys into reports or git.

---

## 11. Blockers and missing credentials

| Blocker | Impact |
|---------|--------|
| Production Supabase **service role** invalid locally (HTTP **401**) | Cannot verify tables, legal rows, or Storage via API from this host |
| No Production **`DATABASE_URL`** in available env files | Cannot run migration history or `pg_get_functiondef` on Production |
| Staging **`DATABASE_URL` authentication failure (28P01)** | Cannot run migration history or object compare on staging |
| Production **Vercel commit SHA** not confirmed this run | Code parity Production vs `main` **UNKNOWN** |
| Test creator eligibility not queried | **UNKNOWN** |

---

## 12. Safe next steps (priority)

1. **Owner:** Install read-only Production pooler URL + current service role in a **local-only** env file (not committed). Re-run migration SQL on **both** projects; archive version lists offline.
2. **Diff** Production vs staging `schema_migrations` vs repository 98-file list; produce exact “missing on Production” filenames.
3. On **Production only:** verify `can_upload_creator_content`, `owners_insert` on songs/videos, `legal_acceptances`, buckets `songs`/`videos`, and storage policies (SQL + Storage UI).
4. For the **blocked creator UUID:** run the four read-only eligibility queries in section 8; if legal row missing, record acceptance via approved product flow (out of scope for this read-only phase).
5. **E2E on https://www.digitalmusicdatabase.com:** signed prepare → small test file → metadata (owner-approved creator); confirm no 403/503/RLS errors.
6. Re-run this audit document with sections 3–5 and 8 marked **VERIFIED LIVE**; only then reassess verdict toward **PASS**.

---

## 13. Local / repository tests (no Production or staging writes)

| Test | Classification | Result |
|------|----------------|--------|
| `node scripts/verify-legal-foundation.mjs` | **LOCAL TEST ONLY** | **PASS** |
| `node scripts/verify-creator-studio-upload.mjs` | **LOCAL TEST ONLY** | **PASS** (`CREATOR_STUDIO_FAILS=0`) |
| `node scripts/verify-effective-role-access.mjs` | **LOCAL TEST ONLY** | **PASS** (36 checks) |
| `node lib/legal-policies.test.mjs` | **LOCAL TEST ONLY** | **PASS** |
| `npx tsc --noEmit` | **LOCAL TEST ONLY** | **PASS** |
| `eslint` on upload/legal routes (`--max-warnings=0`) | **LOCAL TEST ONLY** | **FAIL** (2 unused-var **warnings** in `video-upload/route.ts` only; no errors) |

**Not run (would write to database):** `scripts/verify-creator-rls-alignment-live.mjs`.

---

## 14. Safety confirmation

This verification phase performed **read-only** operations where credentials allowed:

- Git status/log read  
- HTTP HEAD to Production site  
- Supabase REST probe (failed auth, no mutation)  
- Staging PostgreSQL connect attempt (failed auth, no mutation)  

**No** migrations applied, **no** data inserted/updated/deleted, **no** RLS/Storage/env/Vercel/deploy/git changes, **no** secrets printed in this document or terminal output intended for the report.

---

## Appendix — repository migration filenames (98)

See ordered list under `supabase/migrations/`:

`202606030001_create_videos_table` … `202610272000_lock_profile_privilege_columns` (full ordered set captured in audit workspace at `<scratch>` during this run; equivalent to `ls supabase/migrations/*.sql` on `main`).