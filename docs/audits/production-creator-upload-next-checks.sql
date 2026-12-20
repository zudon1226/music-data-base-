-- =============================================================================
-- MDB — Production / Staging creator-upload readiness (READ-ONLY)
-- SELECT / WITH / catalog introspection only. No writes. No migrations.
--
-- Run in Supabase Dashboard → SQL Editor. Switch project before each section.
--
-- Production ref: aehuszoadgqtbkxsliyy
-- Staging ref:    jzlegcbotqfzevtczwhx
--
-- App legal gate version (repository): creator_upload @ 2026-09-10
-- =============================================================================


-- =============================================================================
-- PRODUCTION (aehuszoadgqtbkxsliyy)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- PRODUCTION — RUN FIRST (master snapshot; single result row)
-- -----------------------------------------------------------------------------
select json_build_object(
  'environment', 'production',
  'project_ref', 'aehuszoadgqtbkxsliyy',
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
  'fn_can_upload_exists', exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'can_upload_creator_content'
  ),
  'fn_founding_gate_in_body', coalesce((
    select position('founding_members' in pg_get_functiondef(p.oid)) > 0
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'can_upload_creator_content'
    limit 1
  ), false),
  'fn_security_definer', coalesce((
    select p.prosecdef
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
  'videos_compatibility_columns_ok', (
    select count(*) = 4 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos'
      and column_name in ('mime_type','container','compatibility_status','compatibility_reason')
  ),
  'creator_upload_acceptance_rows_v2026_09_10', (
    select count(*)::int from public.legal_acceptances
    where policy_type = 'creator_upload' and policy_version = '2026-09-10'
  ),
  'platform_admin_has_creator_upload_v2026_09_10', exists (
    select 1 from public.legal_acceptances la
    where la.policy_type = 'creator_upload'
      and la.policy_version = '2026-09-10'
      and public.is_platform_admin(la.user_id)
  )
) as production_upload_readiness_snapshot;


-- -----------------------------------------------------------------------------
-- PRODUCTION — founding_members table and columns
-- -----------------------------------------------------------------------------
select
  to_regclass('public.founding_members') is not null as founding_members_exists;

select column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name = 'founding_members'
  and column_name in (
    'user_id', 'founding_role', 'approval_status', 'invite_id',
    'display_name', 'joined_at', 'approved_at', 'badge_label'
  )
order by column_name;

select coalesce(approval_status, '(null)') as approval_status, count(*)::int as n
from public.founding_members
group by 1
order by n desc;


-- -----------------------------------------------------------------------------
-- PRODUCTION — can_upload_creator_content (definition + security + grants)
-- -----------------------------------------------------------------------------
select pg_get_functiondef(p.oid) as function_definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'can_upload_creator_content'
  and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid';

select
  p.proname,
  p.prosecdef as security_definer,
  p.provolatile::text as volatility,
  pg_get_function_identity_arguments(p.oid) as arguments
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'can_upload_creator_content';

select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where specific_schema = 'public'
  and routine_name in ('can_upload_creator_content', 'can_create_ringtones', 'is_platform_admin')
order by routine_name, grantee;

select public.can_upload_creator_content(null::uuid) as null_user_returns_false;


-- -----------------------------------------------------------------------------
-- PRODUCTION — songs and videos RLS policies
-- -----------------------------------------------------------------------------
select
  c.relname as table_name,
  p.polname as policy_name,
  case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE'
    when 'd' then 'DELETE' when '*' then 'ALL' else p.polcmd::text end as command,
  pg_get_expr(p.polqual, p.polrelid) as using_expr,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expr
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('songs', 'videos')
order by c.relname, p.polname;


-- -----------------------------------------------------------------------------
-- PRODUCTION — songs and videos table grants
-- -----------------------------------------------------------------------------
select table_name, grantee, privilege_type
from information_schema.table_privileges
where table_schema = 'public'
  and table_name in ('songs', 'videos')
  and grantee in ('anon', 'authenticated', 'service_role', 'public')
order by table_name, grantee, privilege_type;


-- -----------------------------------------------------------------------------
-- PRODUCTION — legal_acceptances columns, constraints, RLS
-- -----------------------------------------------------------------------------
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'legal_acceptances'
order by ordinal_position;

select con.conname, pg_get_constraintdef(con.oid) as constraint_def
from pg_constraint con
join pg_class rel on rel.oid = con.conrelid
join pg_namespace nsp on nsp.oid = rel.relnamespace
where nsp.nspname = 'public' and rel.relname = 'legal_acceptances';

select
  c.relname as table_name,
  p.polname,
  case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' else p.polcmd::text end as command,
  pg_get_expr(p.polqual, p.polrelid) as using_expr,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expr
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'legal_acceptances'
order by p.polname;

-- Aggregate only — creator_upload versions (no user ids)
select policy_type, policy_version, count(*)::int as acceptance_count
from public.legal_acceptances
where policy_type = 'creator_upload'
group by policy_type, policy_version
order by policy_version;

-- Platform admin current creator_upload acceptance (boolean; no PII)
select exists (
  select 1 from public.legal_acceptances la
  where la.policy_type = 'creator_upload'
    and la.policy_version = '2026-09-10'
    and public.is_platform_admin(la.user_id)
) as platform_admin_has_creator_upload_agreement;


-- -----------------------------------------------------------------------------
-- PRODUCTION — Storage buckets (songs, videos)
-- -----------------------------------------------------------------------------
select id, name, public, file_size_limit, allowed_mime_types, created_at, updated_at
from storage.buckets
where id in ('songs', 'videos')
order by name;


-- -----------------------------------------------------------------------------
-- PRODUCTION — Storage upload policies (songs / videos)
-- -----------------------------------------------------------------------------
select
  p.polname,
  case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE'
    when 'd' then 'DELETE' else p.polcmd::text end as command,
  p.polpermissive as permissive,
  pg_get_expr(p.polqual, p.polrelid) as using_expr,
  pg_get_expr(p.polwithcheck, p.polrelid) as with_check_expr
from pg_policy p
join pg_class c on c.oid = p.polrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'storage' and c.relname = 'objects'
  and (
    coalesce(pg_get_expr(p.polqual, p.polrelid), '') ilike '%songs%'
    or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%songs%'
    or coalesce(pg_get_expr(p.polqual, p.polrelid), '') ilike '%videos%'
    or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%videos%'
    or p.polname ilike '%song%' or p.polname ilike '%video%'
    or p.polname like 'app_%bucket%'
  )
order by p.polname;

select grantee, privilege_type
from information_schema.table_privileges
where table_schema = 'storage' and table_name = 'objects'
  and grantee in ('anon', 'authenticated', 'service_role')
order by grantee, privilege_type;


-- -----------------------------------------------------------------------------
-- PRODUCTION — video compatibility columns
-- -----------------------------------------------------------------------------
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name = 'videos'
  and column_name in ('mime_type', 'container', 'compatibility_status', 'compatibility_reason')
order by column_name;


-- =============================================================================
-- STAGING (jzlegcbotqfzevtczwhx)
-- =============================================================================
-- Repeat the same query blocks after switching to the Staging project.
-- (SQL is identical; only the connected project changes.)

-- -----------------------------------------------------------------------------
-- STAGING — RUN FIRST (master snapshot)
-- -----------------------------------------------------------------------------
select json_build_object(
  'environment', 'staging',
  'project_ref', 'jzlegcbotqfzevtczwhx',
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
  'fn_can_upload_exists', exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'can_upload_creator_content'
  ),
  'fn_founding_gate_in_body', coalesce((
    select position('founding_members' in pg_get_functiondef(p.oid)) > 0
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'can_upload_creator_content'
    limit 1
  ), false),
  'fn_security_definer', coalesce((
    select p.prosecdef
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
  'videos_compatibility_columns_ok', (
    select count(*) = 4 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos'
      and column_name in ('mime_type','container','compatibility_status','compatibility_reason')
  ),
  'creator_upload_acceptance_rows_v2026_09_10', (
    select count(*)::int from public.legal_acceptances
    where policy_type = 'creator_upload' and policy_version = '2026-09-10'
  ),
  'platform_admin_has_creator_upload_v2026_09_10', exists (
    select 1 from public.legal_acceptances la
    where la.policy_type = 'creator_upload'
      and la.policy_version = '2026-09-10'
      and public.is_platform_admin(la.user_id)
  )
) as staging_upload_readiness_snapshot;

-- STAGING — For founding_members, can_upload_creator_content, RLS, grants,
-- legal_acceptances, storage buckets/policies, and video columns:
-- Re-run every PRODUCTION block above on project jzlegcbotqfzevtczwhx.