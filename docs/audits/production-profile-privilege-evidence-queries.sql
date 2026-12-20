-- =============================================================================
-- MDB Production profile / user_roles privilege evidence (READ-ONLY)
-- Phase 8W.65 / 8W.67 — run in Supabase Dashboard → SQL Editor
--
-- Project ref (dashboard): aehuszoadgqtbkxsliyy
-- Migration contract: supabase/migrations/202610272000_lock_profile_privilege_columns.sql
-- Application contract: lib/profile-privilege-db-contract.mjs
--
-- SELECT / catalog introspection only. No writes. No migrations.
-- Paste results into docs/audits/phase-8w67-production-privilege-evidence-intake.md
--   (owner appendix) or attach redacted JSON — see redaction checklist in that doc.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- §4.1 Ref gate (confirm Production project context in dashboard before run)
-- -----------------------------------------------------------------------------
select current_database() as db, inet_server_addr()::text as host_hint;

-- -----------------------------------------------------------------------------
-- §4.2 Migration history (202610272000)
-- Expected PASS: at least one row: version 202610272000, name lock_profile_privilege_columns
-- History-only gap: zero rows possible while enforcement still PASS — see intake doc §7
-- -----------------------------------------------------------------------------
select version, name
from supabase_migrations.schema_migrations
where version = '202610272000'
   or name ilike '%lock_profile_privilege%';

-- -----------------------------------------------------------------------------
-- §4.3 Functions (recommended if §4.8 snapshot is ambiguous)
-- Expected: prevent_client_profile_privilege_change + prevent_client_admin_role_grant
--   security_definer = false; proconfig includes search_path=public
-- -----------------------------------------------------------------------------
select p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       coalesce(array_to_string(p.proconfig, ','), '') as proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'prevent_client_profile_privilege_change',
    'prevent_client_admin_role_grant',
    'prevent_client_account_type_change'
  )
order by p.proname;

-- -----------------------------------------------------------------------------
-- §4.4 Triggers (recommended if §4.8 snapshot is ambiguous)
-- Expected: prevent_client_profile_privilege_change on profiles (tgenabled O)
--           prevent_client_admin_role_grant on user_roles (tgenabled O)
--           prevent_client_account_type_change NOT active on profiles
-- -----------------------------------------------------------------------------
select c.relname as table_name, t.tgname, t.tgenabled,
       pg_get_triggerdef(t.oid, true) as trigger_def
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('profiles', 'user_roles')
  and not t.tgisinternal
  and t.tgname in (
    'prevent_client_profile_privilege_change',
    'prevent_client_admin_role_grant',
    'prevent_client_account_type_change'
  )
order by c.relname, t.tgname;

-- -----------------------------------------------------------------------------
-- §4.5 Table privileges (authenticated)
-- -----------------------------------------------------------------------------
select 'profiles' as rel,
       has_table_privilege('authenticated', 'public.profiles', 'SELECT') as sel,
       has_table_privilege('authenticated', 'public.profiles', 'INSERT') as ins,
       has_table_privilege('authenticated', 'public.profiles', 'UPDATE') as upd,
       has_table_privilege('authenticated', 'public.profiles', 'DELETE') as del
union all
select 'user_roles',
       has_table_privilege('authenticated', 'public.user_roles', 'SELECT'),
       has_table_privilege('authenticated', 'public.user_roles', 'INSERT'),
       has_table_privilege('authenticated', 'public.user_roles', 'UPDATE'),
       has_table_privilege('authenticated', 'public.user_roles', 'DELETE');

-- -----------------------------------------------------------------------------
-- §4.6 Column privileges — public.profiles (authenticated)
-- -----------------------------------------------------------------------------
select col,
       has_column_privilege('authenticated', 'public.profiles', col, 'UPDATE') as can_update,
       has_column_privilege('authenticated', 'public.profiles', col, 'INSERT') as can_insert
from unnest(array[
  'id','user_id','display_name','username','avatar_url','banner_url','bio','website',
  'social_links','city','country','public_slug','preferred_language','created_at','updated_at',
  'is_admin','account_type'
]) as col
order by col;

-- -----------------------------------------------------------------------------
-- §4.7 service_role trusted writer + is_admin comment (enforcement supplement)
-- -----------------------------------------------------------------------------
select has_table_privilege('service_role', 'public.profiles', 'UPDATE') as profiles_upd,
       has_table_privilege('service_role', 'public.profiles', 'INSERT') as profiles_ins,
       has_table_privilege('service_role', 'public.user_roles', 'INSERT') as roles_ins,
       has_table_privilege('service_role', 'public.user_roles', 'UPDATE') as roles_upd;

select col_description(
  'public.profiles'::regclass,
  attnum
) as is_admin_comment
from pg_attribute
where attrelid = 'public.profiles'::regclass
  and attname = 'is_admin'
  and attnum > 0
  and not attisdropped;

-- -----------------------------------------------------------------------------
-- §4.8 Production privilege snapshot (paste this single JSON row first)
-- -----------------------------------------------------------------------------
select json_build_object(
  'project_ref', 'aehuszoadgqtbkxsliyy',
  'migration_202610272000', exists (
    select 1 from supabase_migrations.schema_migrations where version = '202610272000'
  ),
  'fn_profile_priv', exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'prevent_client_profile_privilege_change'
  ),
  'fn_admin_role', exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'prevent_client_admin_role_grant'
  ),
  'trg_profile_priv', exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'profiles'
      and t.tgname = 'prevent_client_profile_privilege_change' and not t.tgisinternal
  ),
  'trg_admin_role', exists (
    select 1 from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname = 'user_roles'
      and t.tgname = 'prevent_client_admin_role_grant' and not t.tgisinternal
  ),
  'auth_upd_is_admin', has_column_privilege('authenticated', 'public.profiles', 'is_admin', 'UPDATE'),
  'auth_upd_account_type', has_column_privilege('authenticated', 'public.profiles', 'account_type', 'UPDATE'),
  'auth_ins_user_roles', has_table_privilege('authenticated', 'public.user_roles', 'INSERT'),
  'auth_upd_display_name', has_column_privilege('authenticated', 'public.profiles', 'display_name', 'UPDATE'),
  'auth_profiles_del', has_table_privilege('authenticated', 'public.profiles', 'DELETE'),
  'auth_user_roles_upd', has_table_privilege('authenticated', 'public.user_roles', 'UPDATE'),
  'service_profiles_upd', has_table_privilege('service_role', 'public.profiles', 'UPDATE'),
  'service_roles_ins', has_table_privilege('service_role', 'public.user_roles', 'INSERT')
) as production_profile_privilege_snapshot;