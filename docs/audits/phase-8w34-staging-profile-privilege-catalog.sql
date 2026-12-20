-- Phase 8W.34 read-only staging catalog (do not mutate)
select 'ref_gate' as section, current_database() as db, inet_server_addr()::text as host_hint;

select 'migration_history' as section, version, name
from supabase_migrations.schema_migrations
where version in ('202610272000', '202612141200', '202612152030')
order by version;

select 'functions' as section, p.proname,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       coalesce(array_to_string(p.proconfig, ','), '') as proconfig
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in (
    'prevent_client_profile_privilege_change',
    'prevent_client_account_type_change',
    'prevent_client_admin_role_grant'
  )
order by p.proname;

select 'triggers_profiles' as section, t.tgname, t.tgenabled,
       pg_get_triggerdef(t.oid, true) as trigger_def
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'profiles' and not t.tgisinternal
order by t.tgname;

select 'triggers_user_roles' as section, t.tgname, t.tgenabled,
       pg_get_triggerdef(t.oid, true) as trigger_def
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'user_roles' and not t.tgisinternal
order by t.tgname;

-- Table-level privileges (authenticated)
select 'table_privs_profiles' as section,
       has_table_privilege('authenticated', 'public.profiles', 'SELECT') as sel,
       has_table_privilege('authenticated', 'public.profiles', 'INSERT') as ins,
       has_table_privilege('authenticated', 'public.profiles', 'UPDATE') as upd,
       has_table_privilege('authenticated', 'public.profiles', 'DELETE') as del;

select 'table_privs_user_roles' as section,
       has_table_privilege('authenticated', 'public.user_roles', 'SELECT') as sel,
       has_table_privilege('authenticated', 'public.user_roles', 'INSERT') as ins,
       has_table_privilege('authenticated', 'public.user_roles', 'UPDATE') as upd,
       has_table_privilege('authenticated', 'public.user_roles', 'DELETE') as del;

-- Column UPDATE privileges (profiles) — migration grant set + protected
select 'col_upd_profiles' as section, col,
       has_column_privilege('authenticated', 'public.profiles', col, 'UPDATE') as can_update,
       has_column_privilege('authenticated', 'public.profiles', col, 'INSERT') as can_insert
from unnest(array[
  'id','user_id','display_name','username','avatar_url','banner_url','bio','website',
  'social_links','city','country','public_slug','preferred_language','created_at','updated_at',
  'is_admin','account_type'
]) as col
order by col;

-- service_role table access (trusted writer)
select 'table_privs_service_role' as section,
       has_table_privilege('service_role', 'public.profiles', 'INSERT') as profiles_ins,
       has_table_privilege('service_role', 'public.profiles', 'UPDATE') as profiles_upd,
       has_table_privilege('service_role', 'public.user_roles', 'INSERT') as roles_ins,
       has_table_privilege('service_role', 'public.user_roles', 'UPDATE') as roles_upd;