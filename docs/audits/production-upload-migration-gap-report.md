# Production upload migration gap report

**Date:** 2026-12-09 (final audit addendum same day)  
**Mode:** Read-only investigation — **no migrations applied**, no DB/env/deploy/git changes.

**Final audit note:** This addendum uses **only** SQL Editor facts supplied by the owner in the audit thread. A full `production_upload_readiness_snapshot` / `staging_upload_readiness_snapshot` JSON for **all** fields was **not** included in the final audit packet—remaining checks stay **UNKNOWN** until that JSON is recorded below (§17.1).

---

## Executive summary

| Signal | Production `aehuszoadgqtbkxsliyy` | Staging `jzlegcbotqfzevtczwhx` |
|--------|-----------------------------------|-------------------------------|
| Upload-critical versions in `schema_migrations` (exact match on 9 ids) | **0 / 9** — **VERIFIED LIVE** (owner SQL Editor) | **9 / 9** — **VERIFIED LIVE** (owner SQL Editor) |
| Total `schema_migrations` rows | **13** — **VERIFIED LIVE** (owner) | **110** — **VERIFIED LIVE** (owner) |
| `public.legal_acceptances` table exists | **true** — **VERIFIED LIVE** (owner snapshot) | **UNKNOWN** (not reported this phase) |
| Remaining schema / RLS / storage / function parity | **UNKNOWN** — see §13 matrix | **UNKNOWN** on this host |
| **Creator song upload ready on Production** | **NOT READY** (§17.4 — insufficient + verified gaps) | **UNKNOWN** (objects not snapshotted) |
| **Creator video upload ready on Production** | **NOT READY** (§17.4) | **UNKNOWN** |

**Headline:** Staging’s migration **history** matches the nine upload-critical repo files. Production’s **history does not record** those nine version ids. That is a **tracking / apply-path discrepancy**, not by itself proof that Production lacks every DDL object those files define. Production may have partial schema from dashboard SQL, older policies, or a different subset of the **13** logged migrations.

**This agent could not verify Production or Staging objects** (no Production `DATABASE_URL`; staging `28P01`; Production REST API keys return **401** locally). All object-level rows below marked **REPOSITORY EXPECTED** unless noted **VERIFIED LIVE**.

---

## 1. VERIFIED LIVE findings (owner SQL Editor only)

### 1.1 Nine-version checklist (exact `version::text` join)

```text
Staging:    upload_critical_applied = 9, all_nine_present = true
Production: upload_critical_applied = 0, all_nine_present = false
```

### 1.2 Implication

- **`schema_migrations` on Production does not contain** version strings  
  `202606100003`, `202606100005`, `202607140002`, `202607150001`, `202607150002`, `202607150003`, `202609091001`, `202609101002`, `202609191200`.
- **Staging does** contain all nine (names in `name` column may differ slightly from repo filename suffix).

### 1.3 Verified live (additional owner snapshot fields)

- **`table_legal_acceptances` = true** on Production (partial snapshot; other snapshot keys not supplied—**do not invent**).

### 1.4 Still not verified live

- Production: `founding_members`, `can_upload_creator_content` (191200 body), `owners_insert`, storage buckets/policies, video compatibility columns, platform-admin legal row.
- Full Production JSON from `production-creator-upload-next-checks.sql` **RUN FIRST** block (not yet pasted into this report).
- Contents of Production’s **13** migration version ids (export §1.1 from `production-staging-upload-audit-queries.md`).
- Staging object-level parity (history 9/9 only).

---

## 2. Agent verification attempt (this host)

| Method | Production | Staging |
|--------|------------|---------|
| PostgreSQL `DATABASE_URL` | **Not configured** | **28P01** password auth failed |
| REST (`legal_acceptances`, `songs`, …) | **401** Invalid API key | Not attempted |

**No object presence claims** below are validated by this agent.

---

## 3. Per-migration repository inventory (expected DDL)

Legend: **T** table, **C** column, **I** index, **F** function, **P** RLS policy (public), **S** storage bucket, **SP** storage policy, **G** grant, **K** constraint/check.

### 3.1 `202606100003_verify_and_fix_videos_storage.sql`

| Kind | Object |
|------|--------|
| Ext | `pgcrypto` |
| S | Bucket `videos` (`public=true`, `file_size_limit=1073741824`) |
| G | `storage.objects`: SELECT → anon, authenticated; I/U/D → authenticated |
| SP | `Music Data Base public read videos` (SELECT, bucket videos) |
| SP | `Music Data Base authenticated videos bucket uploads` (INSERT, bucket videos) |
| SP | `Music Data Base authenticated own video updates` / `deletes` (owner = auth.uid()) |
| T/C | `public.videos` create + columns: `user_id`, `title`, `artist_name`, `producer_id`, `video_url`, `storage_path`, `file_name`, `file_size`, `created_at` |
| P | `Music Data Base public read videos table` (SELECT public) |
| P | `Music Data Base authenticated insert video metadata` (INSERT; `user_id` null or = auth.uid()) |

**Note:** Video storage INSERT policy is **bucket-wide** (`with check (bucket_id = 'videos')`), not folder-scoped; later migrations may harden boundaries.

### 3.2 `202606100005_fix_songs_videos_rls_insert.sql`

| Kind | Object |
|------|--------|
| C | `public.songs.user_id`, `public.videos.user_id` |
| I | `songs_user_id_idx`, `videos_user_id_idx` |
| P | Songs: `Music Data Base public read songs table`, `… insert song metadata`, `… update own songs`, `… delete own songs` |
| P | Videos: same pattern (replaces/ supersedes many legacy policy names) |
| G | SELECT/INSERT/UPDATE/DELETE on `public.songs` and `public.videos` for anon/authenticated as listed |

**Does not** create `owners_insert` or `can_upload_creator_content`.

### 3.3 `202607140002_video_upload_compatibility_status.sql`

| Kind | Object |
|------|--------|
| C | `public.videos`: `mime_type`, `container`, `compatibility_status`, `compatibility_reason` |
| I | `videos_compatibility_status_idx` |

### 3.4 `202607150001_founding_onboarding.sql`

| Kind | Object |
|------|--------|
| K | `profiles_account_type_check`, `user_roles_role_check` (extended role enums) |
| T | `public.founding_invites`, `public.founding_members` |
| I | `founding_invites_*`, `founding_members_*` indexes |
| P | `founding_invites_admin_all`; `founding_members_select_own`, `founding_members_update_own_profile`, `founding_members_admin_all` |
| G | founding tables → authenticated, service_role |

### 3.5 `202607150002_harden_founding_members_rls.sql`

| Kind | Object |
|------|--------|
| P | Replaces `founding_members_update_own_profile` (stricter immutability for approval_status, founding_role, invite_id, joined_at, badge_label) |

### 3.6 `202607150003_align_founding_rls_verification.sql`

| Kind | Object |
|------|--------|
| G | Revoke anon on `founding_invites`, `founding_members`; trim authenticated privileges |
| P | `platform_admin_full_access` on both founding tables |

### 3.7 `202609091001_align_creator_rls_with_account_roles.sql`

| Kind | Object |
|------|--------|
| F | **`can_upload_creator_content(uuid)`** — artist/producer from `profiles` / `user_roles`; **no founding approval** in this revision |
| F | `can_create_ringtones(uuid)` → wraps above |
| G | EXECUTE on both functions → `authenticated`, `service_role` |
| P | **`owners_insert`** on `public.songs` and `public.videos` — requires `can_upload_creator_content(auth.uid())` |

### 3.8 `202609101002_legal_acceptances.sql`

| Kind | Object |
|------|--------|
| T | **`public.legal_acceptances`** (`policy_type` enum includes **`creator_upload`**) |
| I | `legal_acceptances_user_idx`, `legal_acceptances_policy_idx` |
| K | UNIQUE (`user_id`, `policy_type`, `policy_version`) |
| P | `legal_acceptances_select_own`, `legal_acceptances_insert_own` (append-only for users) |

**App gate:** `policy_version = '2026-09-10'` for `creator_upload` (repository).

### 3.9 `202609191200_require_approved_creator_upload.sql`

| Kind | Object |
|------|--------|
| F | **`can_upload_creator_content(uuid)` replaced** — adds **`founding_members.approval_status = 'approved'`** before artist/producer checks |
| P | *(none new)* — existing `owners_insert` policies call the function; behavior changes when function body changes |

**Triggers:** None in any of the nine files.

---

## 4. Cross-cutting upload requirements (repository contract)

| Concern | Primary migrations | Production object status |
|---------|-------------------|---------------------------|
| Creator upload authorization (DB) | 091001 + **191200** | **UNCERTAIN** |
| Artist/producer roles | 150001 (constraints), 091001 / 191200 (function) | **UNCERTAIN** |
| `legal_acceptances` / creator_upload | **101002** | **UNCERTAIN** — **high impact if missing** (API **403**) |
| Songs/videos metadata INSERT RLS | 100005, **091001 `owners_insert`** | **UNCERTAIN** |
| Videos storage bucket + policies | **100003** (+ possible later `app_bucket_*` in other repo files) | **UNCERTAIN** — indirect evidence of Production `videos` URLs in test scripts (**not** schema proof) |
| Video compatibility columns | **140002** | **UNCERTAIN** |
| Founding approval gate | 150001 table + **191200** function | **UNCERTAIN** |

---

## 5. Why nine versions are absent from Production history (analysis)

### 5.1 What “0 / 9” means

`supabase_migrations.schema_migrations` is an **apply log** for the Supabase CLI migration workflow. A row appears when migrations are applied through the CLI (or something inserts matching version rows). It does **not** automatically update when:

- Operators run migration **SQL files** in the SQL Editor without inserting history rows.
- Schema is created from an **older** migration set (Production’s **13** rows may be an early track).
- Objects are created manually or restored from backup.

### 5.2 Plausible Production scenarios (not mutually exclusive)

| Scenario | History 0/9 | Schema might still have |
|----------|-------------|-------------------------|
| **A. Never applied** nine files on Production | Yes | Partial uploads stack from older SQL / 13 migrations only |
| **B. DDL applied without logging** | Yes | Some or all objects; **history stays 0/9** |
| **C. Staging is CLI-complete (110); Production is not** | Yes | Staging = reference track; Production lagging |
| **D. Same SQL, different version ids** on Production | Unlikely for exact id match | Would still show 0/9 on **this** checklist |

### 5.3 Why Staging shows 9/9

Staging’s **110** migration rows indicate routine CLI (or equivalent) application of the repo chain, including all nine timestamps. Staging is the stronger **history** reference; Production must be validated by **live object** queries, not by assuming 97 files need blind apply.

### 5.4 Relationship: 13 vs 110 vs 98 repo files

| Count | Meaning |
|-------|---------|
| **97** | Difference in history row counts only — **not** “97 missing migrations to apply” |
| **13** Production | Suggests minimal logged history; **identify those 13 versions** and map to repo |
| **98** repo SQL files | Intended full chain; Staging **110** may include renames/repairs/extra CLI entries |

---

## 6. Production vs Staging — object matrix (status)

Use this after running the **read-only snapshot SQL** in §7.

| Object / behavior | Staging (expected if 9/9 + 110 track) | Production | Status |
|-------------------|----------------------------------------|------------|--------|
| Nine version ids in history | Present | Absent | **VERIFIED LIVE** |
| `public.legal_acceptances` | Expected | **Exists** | **VERIFIED LIVE** (Production) |
| `public.founding_members` | Expected | ? | **UNCERTAIN** |
| `public.songs` / `public.videos` | Expected | ? | **UNCERTAIN** |
| `can_upload_creator_content` with `founding_members` in body | Expected (191200) | ? | **UNCERTAIN** |
| Policy `owners_insert` on songs/videos | Expected (091001) | ? | **UNCERTAIN** |
| Policies `Music Data Base authenticated insert * metadata` | May coexist (100005) | ? | **UNCERTAIN** |
| `videos` compatibility columns | Expected (140002) | ? | **UNCERTAIN** |
| Storage bucket `videos` / `songs` | Expected for upload APIs | ? | **UNCERTAIN** |

**Equivalent objects under other names?** Possible on Production:

- Insert RLS via **100005** policy names without **`owners_insert`** → DB may allow inserts without `can_upload_creator_content` if those policies remain permissive (**weaker** than repo intent).
- **`can_upload_creator_content`** from **091001 only** (no founding block) if 191200 DDL ran but history not logged — **unlikely** if 191200 never applied at all.
- **`legal_acceptances`** with no history row if table created manually.

Only **`pg_get_functiondef`**, `pg_policies`, and `information_schema` can confirm.

---

## 7. Read-only SQL to close uncertainty (run in SQL Editor)

Run on **Production first**, then **Staging**. **SELECT only.**

### 7.1 Object snapshot (single row JSON)

```sql
select json_build_object(
  'migration_total', (select count(*)::int from supabase_migrations.schema_migrations),
  'upload_critical_9', (
    with expected(v) as (values
      ('202606100003'),('202606100005'),('202607140002'),('202607150001'),
      ('202607150002'),('202607150003'),('202609091001'),('202609101002'),('202609191200')
    )
    select count(*)::int from expected e
    join supabase_migrations.schema_migrations m on m.version::text = e.v
  ),
  'table_legal_acceptances', to_regclass('public.legal_acceptances') is not null,
  'table_founding_members', to_regclass('public.founding_members') is not null,
  'table_founding_invites', to_regclass('public.founding_invites') is not null,
  'table_songs', to_regclass('public.songs') is not null,
  'table_videos', to_regclass('public.videos') is not null,
  'fn_can_upload', exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'can_upload_creator_content'
  ),
  'fn_founding_gate', coalesce((
    select position('founding_members' in pg_get_functiondef(p.oid)) > 0
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'can_upload_creator_content'
    limit 1
  ), false),
  'policy_owners_insert_songs', exists (
    select 1 from pg_policy pol
    join pg_class c on c.oid = pol.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'songs' and pol.polname = 'owners_insert'
  ),
  'policy_owners_insert_videos', exists (
    select 1 from pg_policy pol
    join pg_class c on c.oid = pol.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'videos' and pol.polname = 'owners_insert'
  ),
  'bucket_songs', exists (select 1 from storage.buckets where id = 'songs'),
  'bucket_videos', exists (select 1 from storage.buckets where id = 'videos'),
  'videos_compatibility_columns', (
    select count(*) = 4 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos'
      and column_name in ('mime_type','container','compatibility_status','compatibility_reason')
  )
) as upload_schema_snapshot;
```

### 7.2 Further sections

Use `docs/audits/production-staging-upload-audit-queries.md` §2–§8 for legal aggregates, RLS detail, storage policies, and full `pg_get_functiondef`.

---

## 8. Exact upload blockers (conditional on live schema)

Do **not** treat as confirmed on Production until §7.1 is run.

| Blocker | If live condition | Symptom |
|---------|-------------------|---------|
| **B1 Legal table** | `legal_acceptances` missing | API **403** Creator / Upload Agreement; possible 500 on write — **Production table exists (verified); B1 downgraded for Production** |
| **B2 Legal row** | Table exists; user lacks `creator_upload` @ `2026-09-10` | API **403** (data; not migration history) |
| **B3 Founding gate** | Function lacks founding block; user not admin | DB may allow insert when app thought otherwise |
| **B4 Founding gate** | 191200 function; user not `approved` in `founding_members` | RLS `owners_insert` fails / metadata insert blocked |
| **B5 RLS** | No workable INSERT policy on songs/videos | Metadata save fails after storage upload |
| **B6 Storage** | Missing `songs`/`videos` bucket or INSERT SP | Signed URL / storage upload fails |
| **B7 Compatibility** | Missing columns only | App may degrade; not always hard block |
| **B8 History-only gap** | Objects match staging; history 0/9 | **No runtime blocker** until next CLI migrate attempts re-apply |

**Staging:** History **9/9** reduces migration-tracking risk; still validate objects before Production parity work.

---

## 9. Migration-history discrepancy summary

| Question | Answer |
|----------|--------|
| Are the nine files missing from Production **history**? | **Yes** — **VERIFIED LIVE** |
| Are the nine files’ DDL certainly missing from Production **schema**? | **Unknown** — run §7.1 |
| Is Staging the reference for **logged** apply order? | **Yes** (9/9, ~110 rows) |
| Should Production apply 97 migrations because 110 − 13 = 97? | **No** — diff versions and objects first |
| Why Staging 9/9 and Production 0/9? | **Different migration apply practices** on Production (minimal logged history vs full CLI on Staging); possible dashboard SQL without version rows |

---

## 10. Safest recommended remediation order (human review — not executed here)

**Phase 0 — Read-only (mandatory)**  
1. Production §7.1 snapshot + `production-staging-upload-audit-queries.md` §5–§7.  
2. Export Production **13** migration versions (§1.1 audit doc).  
3. Compare `pg_get_functiondef(can_upload_creator_content)` Production vs Staging offline.

**Phase 1 — Close **blockers** only (if verified missing)**  
1. **`202609101002`** — `legal_acceptances` (unblocks API legal gate).  
2. **`202607150001`** → **`150002`** → **`150003`** — founding tables/RLS (required for 191200 semantics).  
3. **`202609091001`** then **`202609191200`** — function + `owners_insert` (order fixed).  
4. **`202606100003`** + **`202606100005`** — videos storage + songs/videos metadata RLS baseline.  
5. **`202607140002`** — compatibility columns (lower risk if app fallbacks exist).

**Phase 2 — History hygiene (optional)**  
- After DDL parity is confirmed, discuss with owner whether to **repair** `schema_migrations` rows vs leave history as-is (operational preference; **not** required for runtime if schema matches).

**Never in this flow:** copying staging **data**, enabling paid checkout/payout/subscription locks, or bulk-applying 97 migrations without diff.

**Preserve:** all public beta payment, purchase, subscription, and creator payout **locks** (env/app; unchanged by this report).

---

## 11. Related documents

- `docs/audits/upload-critical-migration-verification.md`  
- `docs/audits/production-staging-upload-audit-queries.md`  
- `docs/audits/production-upload-readiness-final.md`  

---

## 12. Classification key

| Tag | Meaning |
|-----|---------|
| **VERIFIED LIVE** | Confirmed via owner SQL Editor or successful live probe this session |
| **VERIFIED REPOSITORY** | Application or migration source in repo |
| **REPOSITORY EXPECTED** | Derived from nine SQL files in repo |
| **UNCERTAIN** | Not confirmed on Production/Staging DB from this host |

---

## 13. Creator upload readiness — PASS / FAIL / UNKNOWN matrix

**Legend:** **PASS** = verified ready or verified present for Production. **FAIL** = verified blocker. **UNKNOWN** = not verified live (run `docs/audits/production-creator-upload-next-checks.sql`).

### 13.1 Infrastructure and history

| Requirement | Production | Staging | Notes |
|-------------|------------|---------|-------|
| Migration history includes 9 upload-critical version ids | **FAIL** (0/9) | **PASS** (9/9) | **VERIFIED LIVE** |
| Migration history row count | **PASS** (13 exist) | **PASS** (110) | Count ≠ schema completeness |
| `legal_acceptances` table | **PASS** | **UNKNOWN** | Production **VERIFIED LIVE** |
| `founding_members` table | **UNKNOWN** | **UNKNOWN** | Required for 191200 DB gate |
| `songs` / `videos` tables | **UNKNOWN** | **UNKNOWN** | |
| `can_upload_creator_content` exists | **UNKNOWN** | **UNKNOWN** | |
| Function includes founding approval (191200) | **UNKNOWN** | **UNKNOWN** | `founding_members` in `pg_get_functiondef` |
| `owners_insert` on songs/videos | **UNKNOWN** | **UNKNOWN** | Repo 091001 |
| Storage buckets `songs`, `videos` | **UNKNOWN** | **UNKNOWN** | |
| Storage INSERT policies for upload | **UNKNOWN** | **UNKNOWN** | |
| Video compatibility columns (4) | **UNKNOWN** | **UNKNOWN** | 140002 |

### 13.2 Legal and roles (Production)

| Requirement | Status | Notes |
|-------------|--------|-------|
| API policy version `2026-09-10` for `creator_upload` | **VERIFIED REPOSITORY** | `lib/legal-signup-validation.mjs` |
| Row: platform admin / owner has `creator_upload` @ `2026-09-10` | **UNKNOWN** | SQL: `platform_admin_has_creator_upload_agreement` (no PII) |
| Row: typical approved creator has current acceptance | **UNKNOWN** | Per-user; API 403 if missing |
| App: artist/producer role (`requireCreatorUploadAccess`) | **VERIFIED REPOSITORY** | 403 if listener-only |
| App: founding `canUpload` when upload lock on | **VERIFIED REPOSITORY** | `lib/upload-lock-server.ts` |
| DB: approved `founding_members` when 191200 function live | **UNKNOWN** | |

### 13.3 End-to-end upload verdict (Production)

Superseded by **§17.6** final verdicts. Summary: **NOT READY** for normal creator song and video on Production until §17.1 snapshot + E2E evidence.

---

## 14. Application upload rejection conditions (**VERIFIED REPOSITORY**)

Gates apply to **`/api/upload-audio`** (`prepare-storage-upload`, `save-metadata`) and **`/api/video-upload`** (prepare, direct upload, save metadata) unless noted.

| Order | Condition | HTTP | Route signal / message (typical) |
|-------|-----------|------|----------------------------------|
| 1 | Not authenticated / user id mismatch | **401** | `requireMatchingUserId` / bearer mismatch |
| 2 | Missing `userId` / session ids (video) | **401** | `missing-user-id` |
| 3 | Upload lock (`NEXT_PUBLIC_UPLOADS_LOCKED`) and not owner allowlist / founding `canUpload` | **503** | Upload temporarily disabled — audio: before role/legal; video: after auth+role+legal on prepare |
| 4 | Not artist/producer (`requireCreatorUploadAccess`) | **403** | Upload is available for Artist and Producer accounts only |
| 5 | No current Creator / Upload Agreement (`requireCreatorUploadLegalAgreement`) | **403** | You must accept the current Creator / Upload Agreement… |
| 6 | `storagePath` folder ≠ `auth.uid()` | **403** | Folder must match session user id |
| 7 | Missing/invalid body fields (paths, URLs, usage) | **400** | Validation |
| 8 | Audio multipart file to API | **413** | Must upload to Storage directly |
| 9 | Signed URL / storage upload failure | **500** | Supabase storage errors |
| 10 | Video codec/compatibility inspection fail | **4xx** | `VIDEO_UPLOAD_INCOMPATIBLE_USER_MESSAGE` |
| 11 | `public.songs` / `public.videos` insert RLS or missing columns | **500** | Metadata save failed (after bytes uploaded) |

**DB-only (no extra HTTP message if app passed):** `owners_insert` + `can_upload_creator_content()` on metadata insert — **503/500** depending on client path.

**Not in scope:** Subscription checkout, purchases, payouts (remain locked by beta policy).

---

## 15. Platform owner `creator_upload` acceptance

**Do not expose user ids or emails.**

Run on **Production** (requires `public.is_platform_admin(uuid)`):

```sql
select exists (
  select 1 from public.legal_acceptances la
  where la.policy_type = 'creator_upload'
    and la.policy_version = '2026-09-10'
    and public.is_platform_admin(la.user_id)
) as platform_admin_has_creator_upload_agreement;
```

- **`true`** → **PASS** for owner legal gate (API layer).
- **`false`** → Owner may hit the same **403** as creators until acceptance is recorded via approved product flow (out of scope here).
- **Query error** (e.g. function missing) → **UNKNOWN**; check `is_platform_admin` exists.

Also in **RUN FIRST** snapshot: `platform_admin_has_creator_upload_v2026_09_10`.

---

## 16. Remaining requirements for Production creator uploads

1. **Complete live object audit** — run `docs/audits/production-creator-upload-next-checks.sql` on Production; compare to Staging; diff `pg_get_functiondef` vs `202609191200`.
2. **Confirm INSERT path** — either `owners_insert` + founding gate **or** legacy permissive policies (weaker); staging reference in same SQL file.
3. **Per-creator data** (not only schema): approved founding, artist/producer profile, `legal_acceptances` row @ `2026-09-10`.
4. **Vercel env (not verified here):** upload lock flags; service role valid for signed URLs.
5. **E2E on https://www.digitalmusicdatabase.com** — prepare → storage → metadata for one approved creator.
6. **Migration history 0/9** — repair tracking after schema parity; **not** a substitute for object checks.

**Verified blockers today (Production):**

| Blocker | Status |
|---------|--------|
| Nine versions missing from `schema_migrations` | **FAIL** (tracking / apply-path; may or may not block runtime) |
| `legal_acceptances` table missing | **Not a blocker** (table **exists**, verified) |
| All other upload-critical objects | **UNKNOWN** until next SQL |

**SQL companions:**  
- `docs/audits/production-creator-upload-next-checks.sql` (detailed probes)  
- `docs/audits/production-staging-upload-object-audit.sql` (**one row per check**, PASS/FAIL/UNKNOWN table)

---

## 17. Final Production vs Staging upload audit

### 17.1 Owner-supplied SQL Editor evidence (complete list)

Only the following live values are on record for this audit. **All other snapshot fields remain UNKNOWN.**

| Field | Production `aehuszoadgqtbkxsliyy` | Staging `jzlegcbotqfzevtczwhx` |
|-------|----------------------------------|-------------------------------|
| `migration_total` | **13** | **110** |
| `upload_critical_9` (exact version match) | **0** | **9** |
| `all_nine_present` (derived) | **false** | **true** |
| `table_legal_acceptances` | **true** | *(not reported)* |

*(Paste full RUN FIRST JSON from `production-creator-upload-next-checks.sql` into this subsection when available.)*

### 17.2 Object-level matrix — repository vs Production vs Staging

**Repo** = expected after applying the nine migration files on `main`.  
**App** = required for Production upload APIs at https://www.digitalmusicdatabase.com.

| Check | Repo / migration | App requirement | Production | Staging |
|-------|------------------|-----------------|------------|---------|
| **History:** 9 version ids logged | 9 files | — | **FAIL** (0) | **PASS** (9) |
| **Table** `legal_acceptances` | `202609101002` | API legal gate read/write | **PASS** | **UNKNOWN** |
| **Table** `founding_members` | `202607150001` | DB gate when 191200 active | **UNKNOWN** | **UNKNOWN** |
| **Table** `founding_invites` | `202607150001` | Onboarding | **UNKNOWN** | **UNKNOWN** |
| **Table** `songs` | earlier + 100005 | `save-metadata` | **UNKNOWN** | **UNKNOWN** |
| **Table** `videos` | 100003 + 100005 | video metadata | **UNKNOWN** | **UNKNOWN** |
| **Fn** `can_upload_creator_content` | 091001 → 191200 | RLS `owners_insert` | **UNKNOWN** | **UNKNOWN** |
| **Fn body** founding `approval_status = 'approved'` | `202609191200` | Matches `lib/founding-access` + RLS | **UNKNOWN** | **UNKNOWN** |
| **Fn** `SECURITY DEFINER` + EXECUTE grants | 091001 | Authenticated inserts | **UNKNOWN** | **UNKNOWN** |
| **Policy** `owners_insert` songs | 091001 | Stricter DB path | **UNKNOWN** | **UNKNOWN** |
| **Policy** `owners_insert` videos | 091001 | Stricter DB path | **UNKNOWN** | **UNKNOWN** |
| **Policies** `Music Data Base authenticated insert *` | 100005 | Alternate insert path | **UNKNOWN** | **UNKNOWN** |
| **Grants** songs/videos INSERT authenticated | 100005 | Metadata API | **UNKNOWN** | **UNKNOWN** |
| **RLS** `legal_acceptances` select/insert own | 101002 | Signup/API acceptance | **UNKNOWN** | **UNKNOWN** |
| **Data** `creator_upload` @ `2026-09-10` (any rows) | 101002 | API §14 row 5 | **UNKNOWN** | **UNKNOWN** |
| **Data** platform admin has current acceptance | — | Owner upload API | **UNKNOWN** | **UNKNOWN** |
| **Bucket** `songs` | app + 607140005 family | `upload-audio` signed URL | **UNKNOWN** | **UNKNOWN** |
| **Bucket** `videos` | `202606100003` | `video-upload` | **UNKNOWN** | **UNKNOWN** |
| **Storage policies** INSERT songs/videos | 100003 + hardening | Client/signed upload | **UNKNOWN** | **UNKNOWN** |
| **Columns** video compatibility (×4) | `202607140002` | Publish metadata (optional degrade) | **UNKNOWN** | **UNKNOWN** |
| **Column** `songs.user_id` | 100005 | Ownership + RLS | **UNKNOWN** | **UNKNOWN** |
| **Per-creator** approved founding + artist/producer | data + 191200 | App + DB | **UNKNOWN** | **UNKNOWN** |
| **Vercel** upload lock / valid service role | env | §14 rows 3, 9 | **UNKNOWN** | N/A |

### 17.3 Verified incorrect or missing (Production only)

| Item | Classification | Evidence |
|------|----------------|----------|
| Nine upload-critical rows in `schema_migrations` | **FAIL** (missing history) | 0/9 verified |
| Staging parity on migration **tracking** | **FAIL** vs Staging | 0 vs 9 |

**Not verified missing (do not treat as FAIL until §17.1 snapshot):** `founding_members`, `can_upload_creator_content`, `owners_insert`, buckets, storage policies, compatibility columns, legal **rows**, platform-admin acceptance.

**Verified present:** `public.legal_acceptances` table.

### 17.4 Upload API requirements vs database (Production)

Application gates (**VERIFIED REPOSITORY** — see §14) run **before** metadata insert. Database objects from the nine migrations mainly affect **steps 9–11** and founding enforcement when `owners_insert` + 191200 function are live.

| Layer | Song upload | Video upload |
|-------|-------------|--------------|
| Verified API prerequisites met | **UNKNOWN** (role, legal row, lock, env) | **UNKNOWN** (+ codec) |
| Verified DB prerequisites met | **UNKNOWN** | **UNKNOWN** |
| Verified E2E on Production | **No** | **No** |

### 17.5 Minimum required remediation (human review; **not applied** in this audit)

**Step 0 — Evidence (mandatory before DDL decisions)**  
1. Run **RUN FIRST** + RLS/storage/function blocks in `production-creator-upload-next-checks.sql` on **both** projects.  
2. Paste results into §17.1.  
3. Diff `pg_get_functiondef(can_upload_creator_content)` Production vs Staging vs file `202609191200_require_approved_creator_upload.sql`.

**Step 1 — Close verified schema gaps only** (apply **only** migrations/objects still **FAIL** after Step 0, in order):

| If snapshot shows FAIL | Minimum migration / action |
|------------------------|---------------------------|
| No `founding_members` | `202607150001` → `150002` → `150003` |
| No / wrong `can_upload_creator_content` | `202609091001` then **`202609191200`** (must be in this order) |
| No `owners_insert` | `202609091001` (or equivalent policy SQL) |
| No `legal_acceptances` | Already **PASS** on Production — skip table create |
| No videos bucket / storage policies | `202606100003` (+ repo storage hardening if INSERT still fails) |
| No songs metadata RLS / `user_id` | `202606100005` |
| No compatibility columns | `202607140002` |

**Do not** bulk-apply 97 migrations because 110 − 13 = 97.

**Step 2 — Data (no staging copy)**  
- Approved `founding_members` rows for creators who should upload.  
- `legal_acceptances` rows for `creator_upload` / `2026-09-10` per creator (and platform admin if snapshot shows `platform_admin_has_creator_upload_v2026_09_10 = false`).

**Step 3 — History hygiene (optional)**  
- After schema matches Staging intent, reconcile `schema_migrations` with owner-approved process (optional; runtime can work without rows if DDL is correct).

**Preserved:** public beta paid subscriptions, purchases, checkout, creator payouts **disabled**.

### 17.6 Final readiness verdicts (Production creators)

| Flow | Verdict | Verified basis |
|------|---------|----------------|
| **1. Creator song uploads** | **NOT READY** | **FAIL:** migration history 0/9 vs required tracking on Staging reference. **PASS:** `legal_acceptances` table exists. **UNKNOWN:** founding gate, RLS, storage, per-user legal rows, env, E2E. Cannot declare ready without §17.1 snapshot + Production E2E. |
| **2. Creator video uploads** | **NOT READY** | Same as songs, plus **UNKNOWN** video storage policies, compatibility columns, and API codec gate. |

**Staging reference:** Migration log **9/9 PASS** supports Staging as **schema-history reference** only; **Staging upload readiness for Production was not verified** (no Staging object snapshot in evidence packet).

### 17.7 Staging vs Production summary

| Dimension | Staging | Production |
|-----------|---------|------------|
| Upload-critical migration log | **PASS** (9/9) | **FAIL** (0/9) |
| Total migration log rows | 110 | 13 |
| `legal_acceptances` table | **UNKNOWN** | **PASS** |
| Object parity with repo nine-pack | **UNKNOWN** (assume CLI track; not object-verified) | **UNKNOWN** |
| Safe to treat as Production DDL source without diff | **No** — diff snapshot first | — |