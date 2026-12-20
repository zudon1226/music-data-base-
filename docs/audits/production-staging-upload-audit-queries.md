# Production / staging creator-upload SQL audit (read-only)

**Purpose:** Verify creator song and video upload readiness in Supabase using **SELECT-only** queries in the SQL Editor.

**Projects:**

| Environment | Supabase project ref |
|-------------|----------------------|
| **Production** | `aehuszoadgqtbkxsliyy` |
| **Staging** | `jzlegcbotqfzevtczwhx` |

**How to use this document**

1. Open **Supabase Dashboard → SQL Editor** for **one project at a time**.
2. Run queries from the labeled block (**Production** or **Staging**). SQL text is the same unless noted; only the **project** you are connected to changes.
3. Save result sets offline (CSV or private notes). **Do not** paste user emails, auth metadata, or row-level PII into shared tickets.
4. Compare Production vs Staging row counts, policy names, function text, and migration version lists.
5. Cross-check function bodies and missing migrations against the repository under `supabase/migrations/` (98 files on `main`). Repository files are **intent**, not proof of live state.

**Safety**

- All statements below are **read-only** (`SELECT` / catalog introspection only).
- No `INSERT`, `UPDATE`, `DELETE`, `ALTER`, `DROP`, `CREATE`, or migration runners.
- Does not change public beta payment, purchase, subscription, payout, or upload **locks** (env/app config is out of scope).

**App contract (repository — for interpreting legal query results)**

- Current Creator / Upload Agreement version in code: **`2026-09-10`** (`policy_type = 'creator_upload'`).
- Upload APIs require a matching row in `public.legal_acceptances` for the authenticated user.

---

## Run order (recommended)

| Step | Section | Why first |
|------|---------|-----------|
| **1** | §1 Migration history | Establishes schema baseline before interpreting missing tables/policies |
| 2 | §4 Tables and columns | Confirms objects exist |
| 3 | §8 Functions and triggers | Confirms `can_upload_creator_content` semantics |
| 4 | §5 RLS policies and grants | Confirms insert paths for songs/videos/legal |
| 5 | §6–7 Storage buckets and policies | Confirms `songs` / `videos` storage |
| 6 | §2 Legal acceptance (aggregates) | Gate readiness without PII |
| 7 | §3 Roles and permissions (aggregates) | Eligibility patterns without PII |

Optional: §2 / §3 **single-user** blocks only when debugging a known UUID in a **private** session (commented templates at end).

---

## 1. Migration history

Run on **Production** (`aehuszoadgqtbkxsliyy`), then repeat on **Staging** (`jzlegcbotqfzevtczwhx`).

### 1.1 Full applied migration list

```sql
-- READ-ONLY — Migration history (run in Production, then Staging)
select
  version,
  name,
  statements is not null as has_statements
from supabase_migrations.schema_migrations
order by version;
```

**Expected:** One row per applied migration; `version` aligns with filenames in `supabase/migrations/` (prefix before first `_`).

**Interpretation:**

- **Production row count ≠ Staging row count** → diff version lists; upload-critical gaps usually appear in P0/P1 files listed in `production-upload-readiness-final.md`.
- **Table missing** → project never had Supabase migrations applied via CLI; use dashboard history or support; do not infer from repo alone.

### 1.2 Upload-critical migration presence (boolean checklist)

Substitute nothing; this checks whether specific **version prefixes** appear in `schema_migrations`.

```sql
-- READ-ONLY — Upload-critical migration versions present?
with expected(version) as (
  values
    ('202606100003'),
    ('202606100005'),
    ('202607140002'),
    ('202607150001'),
    ('202607150002'),
    ('202607150003'),
    ('202609091001'),
    ('202609101002'),
    ('202609191200')
)
select
  e.version,
  (m.version is not null) as applied,
  m.name
from expected e
left join supabase_migrations.schema_migrations m
  on m.version::text like e.version || '%'
order by e.version;
```

**Expected:** `applied = true` for every row before creator uploads on that environment.

**Interpretation:** `applied = false` on **Production** but `true` on **Staging** → candidate migration to review for Production apply (human review only; **not** auto-apply from this doc).

### 1.3 Migration count summary

```sql
-- READ-ONLY — Migration count
select count(*)::int as applied_migration_count
from supabase_migrations.schema_migrations;
```

**Interpretation:** Compare to repository (**98** SQL files). Counts **will not** equal 98 if some migrations were squashed, renamed, or applied outside the repo; use **1.1** diff, not count alone.

---

## 2. Creator-upload legal acceptance

Run on **Production**, then **Staging**.

### 2.1 Table exists and RLS enabled

```sql
-- READ-ONLY — legal_acceptances catalog
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled,
  c.relforcerowsecurity as rls_forced
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname = 'legal_acceptances';
```

**Expected:** One row; `rls_enabled = true`.

**Interpretation:** Zero rows → migration `202609101002` (or equivalent) not applied; upload legal gate will fail at API or DB layer.

### 2.2 Aggregate acceptances for creator upload (no PII)

```sql
-- READ-ONLY — creator_upload acceptance counts by policy version
select
  policy_type,
  policy_version,
  count(*)::int as acceptance_count,
  min(accepted_at) as first_accepted_at,
  max(accepted_at) as last_accepted_at
from public.legal_acceptances
where policy_type = 'creator_upload'
group by policy_type, policy_version
order by policy_version;
```

**Expected for current app gate:** At least one row with `policy_version = '2026-09-10'` and `acceptance_count >= 1` if any creator has signed up under current policy.

**Interpretation:**

- **No row for `2026-09-10`** but older versions present → users need current acceptance (API 403 consistent with `requireCurrentCreatorUploadAgreement`).
- **Production has `2026-09-10`; Staging does not** (or reverse) → environment-specific signup/legal flow difference, not necessarily a schema bug.
- **Zero rows entirely** → no creator has accepted yet, or table empty on that project.

### 2.3 Required policy types enum (column check constraint)

```sql
-- READ-ONLY — legal_acceptances constraints (policy_type allowed values)
select
  con.conname as constraint_name,
  pg_get_constraintdef(con.oid) as constraint_definition
from pg_constraint con
join pg_class rel on rel.oid = con.conrelid
join pg_namespace nsp on nsp.oid = rel.relnamespace
where nsp.nspname = 'public'
  and rel.relname = 'legal_acceptances'
  and con.contype = 'c';
```

**Expected:** Check constraint includes `'creator_upload'` in the allowed set.

---

## 3. Creator roles and permissions

Run on **Production**, then **Staging**. These queries return **aggregates only** (no user ids).

### 3.1 Profiles by account_type

```sql
-- READ-ONLY — profile account_type distribution
select
  lower(coalesce(account_type, '')) as account_type,
  count(*)::int as profile_count
from public.profiles
group by 1
order by profile_count desc;
```

**Interpretation:** Upload gate requires artist/producer-capable types (see app `requireCreatorUploadAccess`). Listener-only population is expected for beta; uploads require creator types.

### 3.2 Active user_roles (aggregate)

```sql
-- READ-ONLY — active user_roles distribution
select
  lower(trim(role)) as role,
  count(*)::int as active_count
from public.user_roles
where lower(coalesce(status, '')) = 'active'
group by 1
order by active_count desc;
```

**Interpretation:** `can_upload_creator_content` (post-`202609191200`) can consult `user_roles` when profile type is listener-shaped; compare with profiles.

### 3.3 Founding member approval status (aggregate)

```sql
-- READ-ONLY — founding_members approval_status counts
select
  coalesce(approval_status, '(null)') as approval_status,
  count(*)::int as member_count
from public.founding_members
group by 1
order by member_count desc;
```

**Expected for creator uploads (repository):** Creators who upload should have `approval_status = 'approved'` unless platform admin bypass.

**Interpretation:**

- Many `pending` / no `approved` on **Production** → uploads blocked by DB function even if app role looks correct.
- **Staging** has more `approved` than **Production** → staging data pattern; do **not** copy rows to Production.

### 3.4 Eligibility pattern count (approved founding + creator account_type)

```sql
-- READ-ONLY — count profiles that match common upload eligibility pattern
-- (approved founding + artist/producer account_type); not a guarantee of legal acceptance
select count(*)::int as likely_creator_upload_candidates
from public.profiles p
inner join public.founding_members fm on fm.user_id = p.id
where fm.approval_status = 'approved'
  and lower(coalesce(p.account_type, '')) in (
    'artist', 'founding_artist', 'artist_pro',
    'producer', 'founding_producer', 'producer_pro'
  );
```

**Interpretation:** Compare environments. Low count on Production may mean few creators are fully provisioned—not a schema failure by itself.

### 3.5 Function execute grants (upload helpers)

```sql
-- READ-ONLY — EXECUTE grants on upload-related functions
select
  routine_name,
  grantee,
  privilege_type
from information_schema.routine_privileges
where specific_schema = 'public'
  and routine_name in (
    'can_upload_creator_content',
    'can_create_ringtones',
    'is_platform_admin'
  )
order by routine_name, grantee;
```

**Expected (repository):** `can_upload_creator_content` and `can_create_ringtones` granted to `authenticated` and `service_role`.

---

## 4. Upload-related tables and columns

Run on **Production**, then **Staging**.

### 4.1 Core tables exist

```sql
-- READ-ONLY — upload-related public tables exist?
select
  t.table_name,
  (t.table_name is not null) as exists_in_information_schema
from information_schema.tables t
where t.table_schema = 'public'
  and t.table_name in (
    'songs', 'videos', 'founding_members', 'legal_acceptances',
    'user_roles', 'profiles'
  )
order by t.table_name;
```

**Expected:** Six rows.

### 4.2 RLS enabled on core tables

```sql
-- READ-ONLY — RLS flags on upload tables
select
  c.relname as table_name,
  c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('songs', 'videos', 'founding_members', 'legal_acceptances', 'profiles', 'user_roles')
order by c.relname;
```

**Expected:** `rls_enabled = true` for all listed tables (repository intent).

### 4.3 songs — upload-related columns

```sql
-- READ-ONLY — songs column inventory (upload / usage / moderation)
select
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'songs'
  and column_name in (
    'id', 'user_id', 'title', 'artist', 'audio_url', 'storage_path',
    'cover_url', 'duration', 'created_at',
    'streaming_enabled', 'ringtone_enabled', 'ringtone_creation_enabled',
    'ringtone_sale_enabled', 'ringtone_price',
    'moderation_state'
  )
order by column_name;
```

**Expected:** `user_id`, `storage_path`, `audio_url` present for upload pipeline; usage columns if `202609050001` applied; `moderation_state` if `202610172000` applied.

**Interpretation:** Missing `user_id` / `storage_path` → older schema; insert/upload path may fail. Missing usage columns → migration not applied; app may use fallback inserts.

### 4.4 videos — upload-related columns

```sql
-- READ-ONLY — videos column inventory
select
  column_name,
  data_type,
  is_nullable,
  column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'videos'
  and column_name in (
    'id', 'user_id', 'title', 'artist_name', 'video_url', 'storage_path',
    'file_name', 'file_size', 'created_at',
    'mime_type', 'container', 'compatibility_status', 'compatibility_reason',
    'moderation_state'
  )
order by column_name;
```

**Expected:** Compatibility columns if `202607140002` applied.

### 4.5 founding_members — key columns

```sql
-- READ-ONLY — founding_members columns
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'founding_members'
  and column_name in (
    'user_id', 'approval_status', 'founding_role', 'invite_id', 'created_at'
  )
order by column_name;
```

### 4.6 Indexes on upload paths (optional performance / migration signals)

```sql
-- READ-ONLY — indexes on songs/videos upload columns
select
  schemaname,
  tablename,
  indexname,
  indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('songs', 'videos')
  and (
    indexdef ilike '%user_id%'
    or indexdef ilike '%storage_path%'
    or indexdef ilike '%compatibility%'
    or indexdef ilike '%moderation%'
  )
order by tablename, indexname;
```

---

## 5. RLS policies and grants

Run on **Production**, then **Staging**.

### 5.1 Policies on public.songs and public.videos

```sql
-- READ-ONLY — RLS policies on songs and videos
select
  n.nspname as schema_name,
  c.relname as table_name,
  p.polname as policy_name,
  case p.polcmd
    when 'r' then 'SELECT'
    when 'a' then 'INSERT'
    when 'w' then 'UPDATE'
    when 'd' then 'DELETE'
    when '*' then 'ALL'
    else p.polcmd::text
  end as command,
  pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expression,
  (select array_agg(rol.rolname order by rol.rolname)
   from pg_roles rol
   where rol.oid = any (p.polroles)) as roles
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('songs', 'videos')
order by c.relname, p.polname;
```

**Expected (repository, post-`202609091001`):**

- `owners_insert` on **INSERT** with `with_check` referencing `can_upload_creator_content(auth.uid())` and `user_id` matching `auth.uid()`.

**Interpretation:**

- Permissive legacy policies (`with check (true)` on INSERT) on **Production** → security gap vs repository.
- **Staging** has `owners_insert`; **Production** does not → Production migration gap.

### 5.2 Policies on legal_acceptances and founding_members

```sql
-- READ-ONLY — RLS on legal_acceptances and founding_members
select
  c.relname as table_name,
  p.polname as policy_name,
  case p.polcmd
    when 'r' then 'SELECT'
    when 'a' then 'INSERT'
    when 'w' then 'UPDATE'
    when 'd' then 'DELETE'
    when '*' then 'ALL'
    else p.polcmd::text
  end as command,
  pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expression
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('legal_acceptances', 'founding_members')
order by c.relname, p.polname;
```

**Expected:** `legal_acceptances_select_own`, `legal_acceptances_insert_own`; founding policies scoped to owner/admin patterns from `20260715000x` migrations.

### 5.3 Table privileges (unexpected broad grants)

```sql
-- READ-ONLY — table grants on upload tables
select
  table_schema,
  table_name,
  grantee,
  privilege_type
from information_schema.table_privileges
where table_schema = 'public'
  and table_name in ('songs', 'videos', 'legal_acceptances', 'founding_members')
  and grantee in ('anon', 'authenticated', 'service_role', 'public')
order by table_name, grantee, privilege_type;
```

**Interpretation:** Compare Production vs Staging. **`anon` INSERT** on `songs`/`videos` would be unexpected for hardened config (RLS still applies, but worth flagging).

### 5.4 Policy count summary (quick diff)

```sql
-- READ-ONLY — policy counts per upload table
select
  c.relname as table_name,
  count(p.oid)::int as policy_count
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
left join pg_policy p on p.polrelid = c.oid
where n.nspname = 'public'
  and c.relname in ('songs', 'videos', 'legal_acceptances', 'founding_members')
group by c.relname
order by c.relname;
```

---

## 6. Songs and videos Storage buckets

Run on **Production**, then **Staging**.

### 6.1 Bucket rows

```sql
-- READ-ONLY — songs and videos bucket configuration
select
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at,
  updated_at
from storage.buckets
where name in ('songs', 'videos')
order by name;
```

**Expected (repository baseline):**

| name | public | notes |
|------|--------|--------|
| `videos` | `true` | `file_size_limit` often 1GB in migrations |
| `songs` | `true` | required by `app/api/upload-audio` |

**Interpretation:** Missing bucket on **Production** → signed upload URL step fails. **public = false** → different URL/CDN behavior; may still work via signed URLs.

### 6.2 Bucket id/name consistency

```sql
-- READ-ONLY — bucket id equals name for songs/videos
select
  name,
  (id = name) as id_matches_name
from storage.buckets
where name in ('songs', 'videos');
```

**Expected:** `id_matches_name = true` (Supabase convention).

---

## 7. Storage policies

Run on **Production**, then **Staging**.

### 7.1 All policies on storage.objects (filter songs/videos in expressions)

```sql
-- READ-ONLY — storage.objects policies touching songs or videos buckets
select
  p.polname as policy_name,
  case p.polcmd
    when 'r' then 'SELECT'
    when 'a' then 'INSERT'
    when 'w' then 'UPDATE'
    when 'd' then 'DELETE'
    when '*' then 'ALL'
    else p.polcmd::text
  end as command,
  p.polpermissive as is_permissive,
  pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expression
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage'
  and c.relname = 'objects'
  and (
    coalesce(pg_get_expr(p.polqual, p.polrelid), '') ilike '%songs%'
    or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%songs%'
    or coalesce(pg_get_expr(p.polqual, p.polrelid), '') ilike '%videos%'
    or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%videos%'
    or p.polname ilike '%song%'
    or p.polname ilike '%video%'
  )
order by p.polname;
```

**Expected:** Authenticated INSERT/UPDATE/DELETE paths that scope folder to `auth.uid()` (directly or via `storage.foldername(name)`), plus public SELECT for public buckets. Hardened migrations add names like `app_bucket_select_boundary_v2`, `app_public_bucket_owner_update_v2`.

**Interpretation:** **Production** missing authenticated INSERT for `videos` → client/direct upload fails. Extra permissive policies on one env only → diff review.

### 7.2 Global storage boundary policies (app_bucket_*)

```sql
-- READ-ONLY — restrictive boundary policies on storage.objects
select
  p.polname,
  case p.polcmd
    when 'r' then 'SELECT'
    when 'w' then 'UPDATE'
    else p.polcmd::text
  end as command,
  p.polpermissive as is_permissive,
  left(pg_get_expr(p.polqual, p.polrelid), 200) as using_prefix
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage'
  and c.relname = 'objects'
  and p.polname like 'app_bucket%'
order by p.polname;
```

**Expected after `202607140004` / `202607140005`:** Policies referencing `songs`, `videos` in bucket allowlists.

### 7.3 storage.objects privilege grants

```sql
-- READ-ONLY — grants on storage.objects
select
  grantee,
  privilege_type
from information_schema.table_privileges
where table_schema = 'storage'
  and table_name = 'objects'
  and grantee in ('anon', 'authenticated', 'service_role')
order by grantee, privilege_type;
```

---

## 8. Upload-related database functions and triggers

Run on **Production**, then **Staging**.

### 8.1 `can_upload_creator_content` definition

```sql
-- READ-ONLY — full definition of can_upload_creator_content(uuid)
select pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'can_upload_creator_content'
  and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid';
```

**Expected (repository, `202609191200`):** Body references `founding_members`, `approval_status = 'approved'`, `is_platform_admin`, artist/producer account types and `user_roles`.

**Interpretation:** If output matches older `202609091001` only (no founding approval block) → wrong migration state on that project. Diff Production vs Staging text side by side offline.

### 8.2 Related helper functions exist

```sql
-- READ-ONLY — upload-related public functions
select
  p.proname as function_name,
  pg_get_function_identity_arguments(p.oid) as arguments,
  p.prosecdef as security_definer,
  p.provolatile::text as volatility
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'can_upload_creator_content',
    'can_create_ringtones',
    'is_platform_admin'
  )
order by p.proname;
```

### 8.3 Triggers on upload-related tables

```sql
-- READ-ONLY — triggers on upload-related tables
select
  n.nspname as schema_name,
  c.relname as table_name,
  t.tgname as trigger_name,
  pg_get_triggerdef(t.oid, true) as trigger_definition,
  t.tgenabled as enabled
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where not t.tgisinternal
  and n.nspname = 'public'
  and c.relname in (
    'songs', 'videos', 'founding_members', 'legal_acceptances', 'profiles', 'user_roles'
  )
order by c.relname, t.tgname;
```

**Interpretation:** Upload path may have **zero** triggers (repository has no upload-specific triggers required for insert). Differences between envs are informational unless triggers enforce moderation blocks.

### 8.4 Sanity check — function returns false for null UUID (optional)

```sql
-- READ-ONLY — can_upload_creator_content(null) should be false
select public.can_upload_creator_content(null::uuid) as upload_null_user;
```

**Expected:** `false` (or function error if signature differs — signals drift).

**Note:** Do not run bulk calls with real user UUIDs in shared logs.

---

## Optional: single-user debugging (PII — private use only)

Run only in a **private** SQL Editor session. Replace the placeholder UUID locally; **do not** commit UUIDs to git or shared docs.

```sql
-- READ-ONLY — OPTIONAL single-user eligibility (replace locally; do not share results with PII)
-- set your test creator UUID in a client variable or replace once in the editor:
-- Example pattern using a subquery wrapper (paste uuid once):

select 'legal_acceptance' as check_type,
       exists (
         select 1
         from public.legal_acceptances la
         where la.user_id = '00000000-0000-0000-0000-000000000000'::uuid
           and la.policy_type = 'creator_upload'
           and la.policy_version = '2026-09-10'
       ) as ok
union all
select 'founding_approved',
       exists (
         select 1
         from public.founding_members fm
         where fm.user_id = '00000000-0000-0000-0000-000000000000'::uuid
           and fm.approval_status = 'approved'
       )
union all
select 'can_upload_db_function',
       coalesce(
         public.can_upload_creator_content('00000000-0000-0000-0000-000000000000'::uuid),
         false
       );
```

**Interpretation:** `legal_acceptance ok = false` → matches API 403 for Creator / Upload Agreement. `founding_approved ok = false` → blocked by `202609191200` function even with artist profile.

---

## Comparing Production vs Staging (offline checklist)

After running both projects:

1. Export **§1.1** version lists → diff filenames against `supabase/migrations/`.
2. Confirm **§1.2** all `applied = true` on **Production** (stricter bar for go-live).
3. Compare **§8.1** function text byte-for-byte.
4. Compare **§5.1** `owners_insert` expressions.
5. Compare **§6.1** bucket `public` and size limits.
6. Compare **§7.1** storage INSERT policies for `songs` and `videos`.
7. **§2.2** counts — environment data may differ; do not copy staging legal rows to Production.

**Upload readiness on Production** requires Production **schema + policies + storage** parity with repository intent and at least one fully provisioned creator (role, founding approved, legal `2026-09-10`) validated via optional UUID block or app E2E—not staging row counts alone.

---

## Related documents

- `docs/audits/production-upload-readiness-final.md` — prior audit verdict (**BLOCKED**) and P0/P1 migration list
- Repository migrations: `supabase/migrations/`
- App legal version: `lib/legal-signup-validation.mjs` (`2026-09-10`)