-- =============================================================================
-- MDB — Production / Staging object-level upload audit (READ-ONLY)
--
-- Output: one row per check with environment, check_name, actual_value,
--         expected_value, status (PASS | FAIL | UNKNOWN)
--
-- Run in Supabase Dashboard → SQL Editor.
-- Switch project before each main query block.
--
-- Production ref: aehuszoadgqtbkxsliyy
-- Staging ref:    jzlegcbotqfzevtczwhx
--
-- Repository app legal gate: creator_upload policy_version = 2026-09-10
-- Do not expose user ids, emails, or credentials.
--
-- Safety: Missing tables/functions must not abort the audit. Subqueries use
-- to_regclass / pg_proc guards before touching optional objects.
-- platform_admin_has_creator_upload_* uses profiles.is_admin / account_type
-- (no call to public.is_platform_admin) so the audit parses even when that
-- helper function is absent. is_platform_admin_function_exists is reported
-- as its own row. can_upload_creator_content_null_user_returns_false uses
-- function-source inference (no runtime call) so the audit parses when that
-- function is missing. Optional runtime confirm (only if function exists):
--   select public.can_upload_creator_content(null::uuid);
-- expected: false
-- =============================================================================


-- =============================================================================
-- PRODUCTION (aehuszoadgqtbkxsliyy) — RUN THIS QUERY FIRST ON PRODUCTION
-- =============================================================================

with defs as (
  select
    to_regclass('public.legal_acceptances') is not null as legal_tbl,
    to_regclass('public.founding_members') is not null as founding_members_tbl,
    to_regclass('public.founding_invites') is not null as founding_invites_tbl,
    to_regclass('public.songs') is not null as songs_tbl,
    to_regclass('public.videos') is not null as videos_tbl,
    exists (
      select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
    ) as fn_can_upload_exists,
    (
      select p.prosecdef
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
      limit 1
    ) as fn_security_definer,
    (
      select position('founding_members' in pg_get_functiondef(p.oid)) > 0
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
      limit 1
    ) as fn_founding_in_body,
    (
      select position('approval_status' in pg_get_functiondef(p.oid)) > 0
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
      limit 1
    ) as fn_approval_in_body,
    exists (
      select 1 from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'songs' and pol.polname = 'owners_insert'
    ) as pol_owners_insert_songs,
    exists (
      select 1 from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'videos' and pol.polname = 'owners_insert'
    ) as pol_owners_insert_videos,
    (
      select coalesce(
        position('can_upload_creator_content' in pg_get_expr(pol.polwithcheck, pol.polrelid)) > 0,
        false
      )
      from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'songs' and pol.polname = 'owners_insert'
      limit 1
    ) as pol_owners_insert_songs_uses_fn,
    (
      select coalesce(
        position('can_upload_creator_content' in pg_get_expr(pol.polwithcheck, pol.polrelid)) > 0,
        false
      )
      from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'videos' and pol.polname = 'owners_insert'
      limit 1
    ) as pol_owners_insert_videos_uses_fn,
    exists (select 1 from storage.buckets where id = 'songs') as bucket_songs,
    exists (select 1 from storage.buckets where id = 'videos') as bucket_videos,
    (
      select count(*)::int from information_schema.columns
      where table_schema = 'public' and table_name = 'videos'
        and column_name in (
          'mime_type', 'container', 'compatibility_status', 'compatibility_reason'
        )
    ) as videos_compat_col_count,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'legal_acceptances'
      limit 1
    ) as rls_legal,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'founding_members'
      limit 1
    ) as rls_founding_members,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'founding_invites'
      limit 1
    ) as rls_founding_invites,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'songs'
      limit 1
    ) as rls_songs,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'videos'
      limit 1
    ) as rls_videos,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'storage' and c.relname = 'objects'
      limit 1
    ) as rls_storage_objects,
    (
      select count(*)::int
      from pg_policy p
      join pg_class c on c.oid = p.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'storage' and c.relname = 'objects'
        and p.polcmd = 'a'
        and (
          coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%videos%'
          or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%songs%'
          or p.polname ilike '%video%' or p.polname ilike '%song%'
        )
    ) as storage_insert_policies_songs_videos,
    (
      select count(*)::int
      from information_schema.table_privileges
      where table_schema = 'public' and table_name = 'songs'
        and grantee = 'authenticated' and privilege_type = 'INSERT'
    ) as grant_songs_insert_authenticated,
    (
      select count(*)::int
      from information_schema.table_privileges
      where table_schema = 'public' and table_name = 'videos'
        and grantee = 'authenticated' and privilege_type = 'INSERT'
    ) as grant_videos_insert_authenticated,
    (
      select count(*)::int
      from information_schema.routine_privileges
      where specific_schema = 'public'
        and routine_name = 'can_upload_creator_content'
        and grantee = 'authenticated'
        and privilege_type = 'EXECUTE'
    ) as grant_fn_execute_authenticated,
    (
      select case
        when to_regclass('public.legal_acceptances') is not null then (
          select count(*)::int
          from public.legal_acceptances
          where policy_type = 'creator_upload' and policy_version = '2026-09-10'
        )
        else null
      end
    ) as creator_upload_v2026_09_10_count,
    (
      select exists (
        select 1
        from pg_constraint con
        join pg_class rel on rel.oid = con.conrelid
        join pg_namespace nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'public'
          and rel.relname = 'legal_acceptances'
          and con.contype = 'c'
          and pg_get_constraintdef(con.oid) ilike '%creator_upload%'
      )
    ) as legal_ck_includes_creator_upload,
    exists (
      select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'is_platform_admin'
        and pg_get_function_identity_arguments(p.oid) like '%uuid%'
    ) as fn_is_platform_admin_exists,
    (
      select case
        when to_regclass('public.legal_acceptances') is null then null
        when to_regclass('public.profiles') is null then null
        else exists (
          select 1
          from public.legal_acceptances la
          inner join public.profiles p
            on p.id = la.user_id or p.user_id = la.user_id
          where la.policy_type = 'creator_upload'
            and la.policy_version = '2026-09-10'
            and (
              coalesce(p.is_admin, false)
              or lower(coalesce(p.account_type, '')) = 'admin'
            )
        )
      end
    ) as platform_admin_has_creator_upload_v2026_09_10,
    (
      select case
        when not exists (
          select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname = 'can_upload_creator_content'
            and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
        ) then null
        else (
          select (
            lower(pg_get_functiondef(p.oid)) like '%check_user_id is null%'
            and lower(pg_get_functiondef(p.oid)) like '%return false%'
          )
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname = 'can_upload_creator_content'
            and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
          limit 1
        )
      end
    ) as fn_inferred_null_user_returns_false
),
checks as (
  select * from defs
)
select
  'production'::text as environment,
  v.check_name,
  v.actual_value,
  v.expected_value,
  v.status
from checks c
cross join lateral (
  values
    (
      'legal_acceptances_table_exists',
      coalesce(c.legal_tbl, false)::text,
      'true',
      case when coalesce(c.legal_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'legal_acceptances_rls_enabled',
      coalesce(c.rls_legal, false)::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_legal, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'legal_acceptances_ck_includes_creator_upload',
      coalesce(c.legal_ck_includes_creator_upload, false)::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when coalesce(c.legal_ck_includes_creator_upload, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'legal_acceptances_policies_select_own_present',
      (
        select exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_select_own'
        )
      )::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_select_own'
        ) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'legal_acceptances_policies_insert_own_present',
      (
        select exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_insert_own'
        )
      )::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_insert_own'
        ) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'creator_upload_acceptance_row_count_v2026_09_10',
      coalesce(c.creator_upload_v2026_09_10_count, 0)::text,
      'informational (>=0)',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        else 'PASS'
      end
    ),
    (
      'is_platform_admin_function_exists',
      coalesce(c.fn_is_platform_admin_exists, false)::text,
      'true (repo helper)',
      case
        when coalesce(c.fn_is_platform_admin_exists, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'platform_admin_has_creator_upload_v2026_09_10',
      case
        when c.platform_admin_has_creator_upload_v2026_09_10 is null then 'UNKNOWN'
        else c.platform_admin_has_creator_upload_v2026_09_10::text
      end,
      'true (owner API legal gate)',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when to_regclass('public.profiles') is null then 'UNKNOWN'
        when c.platform_admin_has_creator_upload_v2026_09_10 is null then 'UNKNOWN'
        when c.platform_admin_has_creator_upload_v2026_09_10 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'founding_members_table_exists',
      coalesce(c.founding_members_tbl, false)::text,
      'true',
      case when coalesce(c.founding_members_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'founding_invites_table_exists',
      coalesce(c.founding_invites_tbl, false)::text,
      'true',
      case when coalesce(c.founding_invites_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'founding_members_rls_enabled',
      coalesce(c.rls_founding_members, false)::text,
      'true',
      case
        when not coalesce(c.founding_members_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_founding_members, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'founding_invites_rls_enabled',
      coalesce(c.rls_founding_invites, false)::text,
      'true',
      case
        when not coalesce(c.founding_invites_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_founding_invites, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_function_exists',
      coalesce(c.fn_can_upload_exists, false)::text,
      'true',
      case when coalesce(c.fn_can_upload_exists, false) then 'PASS' else 'FAIL' end
    ),
    (
      'can_upload_creator_content_security_definer',
      coalesce(c.fn_security_definer, false)::text,
      'true',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.fn_security_definer, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_body_references_founding_members',
      coalesce(c.fn_founding_in_body, false)::text,
      'true (repo 202609191200)',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.fn_founding_in_body, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_body_references_approval_status',
      coalesce(c.fn_approval_in_body, false)::text,
      'true (repo 202609191200)',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.fn_approval_in_body, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_null_user_returns_false',
      case
        when c.fn_inferred_null_user_returns_false is null then 'UNKNOWN'
        when c.fn_inferred_null_user_returns_false then 'false'
        else 'true'
      end,
      'false',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when c.fn_inferred_null_user_returns_false is null then 'UNKNOWN'
        when c.fn_inferred_null_user_returns_false then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'grant_execute_can_upload_creator_content_to_authenticated',
      (coalesce(c.grant_fn_execute_authenticated, 0) >= 1)::text,
      'true',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.grant_fn_execute_authenticated, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_table_exists',
      coalesce(c.songs_tbl, false)::text,
      'true',
      case when coalesce(c.songs_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'videos_table_exists',
      coalesce(c.videos_tbl, false)::text,
      'true',
      case when coalesce(c.videos_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'songs_owners_insert_policy_exists',
      coalesce(c.pol_owners_insert_songs, false)::text,
      'true (repo 202609091001)',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_songs, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_owners_insert_policy_exists',
      coalesce(c.pol_owners_insert_videos, false)::text,
      'true (repo 202609091001)',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_videos, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_owners_insert_calls_can_upload_creator_content',
      coalesce(c.pol_owners_insert_songs_uses_fn, false)::text,
      'true when owners_insert present',
      case
        when not coalesce(c.pol_owners_insert_songs, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_songs_uses_fn, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_owners_insert_calls_can_upload_creator_content',
      coalesce(c.pol_owners_insert_videos_uses_fn, false)::text,
      'true when owners_insert present',
      case
        when not coalesce(c.pol_owners_insert_videos, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_videos_uses_fn, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_rls_enabled',
      coalesce(c.rls_songs, false)::text,
      'true',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_songs, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_rls_enabled',
      coalesce(c.rls_videos, false)::text,
      'true',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_videos, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'grant_insert_songs_to_authenticated',
      (coalesce(c.grant_songs_insert_authenticated, 0) >= 1)::text,
      'true (repo 202606100005)',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when coalesce(c.grant_songs_insert_authenticated, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'grant_insert_videos_to_authenticated',
      (coalesce(c.grant_videos_insert_authenticated, 0) >= 1)::text,
      'true (repo 202606100005)',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.grant_videos_insert_authenticated, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'storage_bucket_songs_exists',
      coalesce(c.bucket_songs, false)::text,
      'true',
      case when coalesce(c.bucket_songs, false) then 'PASS' else 'FAIL' end
    ),
    (
      'storage_bucket_videos_exists',
      coalesce(c.bucket_videos, false)::text,
      'true',
      case when coalesce(c.bucket_videos, false) then 'PASS' else 'FAIL' end
    ),
    (
      'storage_objects_rls_enabled',
      coalesce(c.rls_storage_objects, false)::text,
      'true',
      case when coalesce(c.rls_storage_objects, false) then 'PASS' else 'FAIL' end
    ),
    (
      'storage_insert_policy_count_songs_or_videos',
      coalesce(c.storage_insert_policies_songs_videos, 0)::text,
      '>=1',
      case
        when coalesce(c.storage_insert_policies_songs_videos, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_compatibility_columns_present',
      coalesce(c.videos_compat_col_count, 0)::text,
      '4',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.videos_compat_col_count, 0) = 4 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_user_id_column_present',
      (
        select exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'songs'
            and column_name = 'user_id'
        )
      )::text,
      'true',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'songs'
            and column_name = 'user_id'
        ) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_user_id_column_present',
      (
        select exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'videos'
            and column_name = 'user_id'
        )
      )::text,
      'true',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'videos'
            and column_name = 'user_id'
        ) then 'PASS'
        else 'FAIL'
      end
    )
) as v(check_name, actual_value, expected_value, status)
order by check_name;


-- =============================================================================
-- STAGING (jzlegcbotqfzevtczwhx)
-- =============================================================================
-- After switching to Staging in the SQL Editor, run the same query as above
-- with environment label 'staging' (copy block below).

with defs as (
  select
    to_regclass('public.legal_acceptances') is not null as legal_tbl,
    to_regclass('public.founding_members') is not null as founding_members_tbl,
    to_regclass('public.founding_invites') is not null as founding_invites_tbl,
    to_regclass('public.songs') is not null as songs_tbl,
    to_regclass('public.videos') is not null as videos_tbl,
    exists (
      select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
    ) as fn_can_upload_exists,
    (
      select p.prosecdef
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
      limit 1
    ) as fn_security_definer,
    (
      select position('founding_members' in pg_get_functiondef(p.oid)) > 0
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
      limit 1
    ) as fn_founding_in_body,
    (
      select position('approval_status' in pg_get_functiondef(p.oid)) > 0
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'can_upload_creator_content'
        and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
      limit 1
    ) as fn_approval_in_body,
    exists (
      select 1 from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'songs' and pol.polname = 'owners_insert'
    ) as pol_owners_insert_songs,
    exists (
      select 1 from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'videos' and pol.polname = 'owners_insert'
    ) as pol_owners_insert_videos,
    (
      select coalesce(
        position('can_upload_creator_content' in pg_get_expr(pol.polwithcheck, pol.polrelid)) > 0,
        false
      )
      from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'songs' and pol.polname = 'owners_insert'
      limit 1
    ) as pol_owners_insert_songs_uses_fn,
    (
      select coalesce(
        position('can_upload_creator_content' in pg_get_expr(pol.polwithcheck, pol.polrelid)) > 0,
        false
      )
      from pg_policy pol
      join pg_class c on c.oid = pol.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'videos' and pol.polname = 'owners_insert'
      limit 1
    ) as pol_owners_insert_videos_uses_fn,
    exists (select 1 from storage.buckets where id = 'songs') as bucket_songs,
    exists (select 1 from storage.buckets where id = 'videos') as bucket_videos,
    (
      select count(*)::int from information_schema.columns
      where table_schema = 'public' and table_name = 'videos'
        and column_name in (
          'mime_type', 'container', 'compatibility_status', 'compatibility_reason'
        )
    ) as videos_compat_col_count,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'legal_acceptances'
      limit 1
    ) as rls_legal,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'founding_members'
      limit 1
    ) as rls_founding_members,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'founding_invites'
      limit 1
    ) as rls_founding_invites,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'songs'
      limit 1
    ) as rls_songs,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'videos'
      limit 1
    ) as rls_videos,
    (
      select c.relrowsecurity
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'storage' and c.relname = 'objects'
      limit 1
    ) as rls_storage_objects,
    (
      select count(*)::int
      from pg_policy p
      join pg_class c on c.oid = p.polrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'storage' and c.relname = 'objects'
        and p.polcmd = 'a'
        and (
          coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%videos%'
          or coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ilike '%songs%'
          or p.polname ilike '%video%' or p.polname ilike '%song%'
        )
    ) as storage_insert_policies_songs_videos,
    (
      select count(*)::int
      from information_schema.table_privileges
      where table_schema = 'public' and table_name = 'songs'
        and grantee = 'authenticated' and privilege_type = 'INSERT'
    ) as grant_songs_insert_authenticated,
    (
      select count(*)::int
      from information_schema.table_privileges
      where table_schema = 'public' and table_name = 'videos'
        and grantee = 'authenticated' and privilege_type = 'INSERT'
    ) as grant_videos_insert_authenticated,
    (
      select count(*)::int
      from information_schema.routine_privileges
      where specific_schema = 'public'
        and routine_name = 'can_upload_creator_content'
        and grantee = 'authenticated'
        and privilege_type = 'EXECUTE'
    ) as grant_fn_execute_authenticated,
    (
      select case
        when to_regclass('public.legal_acceptances') is not null then (
          select count(*)::int
          from public.legal_acceptances
          where policy_type = 'creator_upload' and policy_version = '2026-09-10'
        )
        else null
      end
    ) as creator_upload_v2026_09_10_count,
    (
      select exists (
        select 1
        from pg_constraint con
        join pg_class rel on rel.oid = con.conrelid
        join pg_namespace nsp on nsp.oid = rel.relnamespace
        where nsp.nspname = 'public'
          and rel.relname = 'legal_acceptances'
          and con.contype = 'c'
          and pg_get_constraintdef(con.oid) ilike '%creator_upload%'
      )
    ) as legal_ck_includes_creator_upload,
    exists (
      select 1 from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname = 'is_platform_admin'
        and pg_get_function_identity_arguments(p.oid) like '%uuid%'
    ) as fn_is_platform_admin_exists,
    (
      select case
        when to_regclass('public.legal_acceptances') is null then null
        when to_regclass('public.profiles') is null then null
        else exists (
          select 1
          from public.legal_acceptances la
          inner join public.profiles p
            on p.id = la.user_id or p.user_id = la.user_id
          where la.policy_type = 'creator_upload'
            and la.policy_version = '2026-09-10'
            and (
              coalesce(p.is_admin, false)
              or lower(coalesce(p.account_type, '')) = 'admin'
            )
        )
      end
    ) as platform_admin_has_creator_upload_v2026_09_10,
    (
      select case
        when not exists (
          select 1 from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname = 'can_upload_creator_content'
            and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
        ) then null
        else (
          select (
            lower(pg_get_functiondef(p.oid)) like '%check_user_id is null%'
            and lower(pg_get_functiondef(p.oid)) like '%return false%'
          )
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public'
            and p.proname = 'can_upload_creator_content'
            and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid'
          limit 1
        )
      end
    ) as fn_inferred_null_user_returns_false
),
checks as (
  select * from defs
)
select
  'staging'::text as environment,
  v.check_name,
  v.actual_value,
  v.expected_value,
  v.status
from checks c
cross join lateral (
  values
    (
      'legal_acceptances_table_exists',
      coalesce(c.legal_tbl, false)::text,
      'true',
      case when coalesce(c.legal_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'legal_acceptances_rls_enabled',
      coalesce(c.rls_legal, false)::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_legal, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'legal_acceptances_ck_includes_creator_upload',
      coalesce(c.legal_ck_includes_creator_upload, false)::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when coalesce(c.legal_ck_includes_creator_upload, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'legal_acceptances_policies_select_own_present',
      (
        select exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_select_own'
        )
      )::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_select_own'
        ) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'legal_acceptances_policies_insert_own_present',
      (
        select exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_insert_own'
        )
      )::text,
      'true',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from pg_policy pol
          join pg_class cls on cls.oid = pol.polrelid
          join pg_namespace ns on ns.oid = cls.relnamespace
          where ns.nspname = 'public'
            and cls.relname = 'legal_acceptances'
            and pol.polname = 'legal_acceptances_insert_own'
        ) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'creator_upload_acceptance_row_count_v2026_09_10',
      coalesce(c.creator_upload_v2026_09_10_count, 0)::text,
      'informational (>=0)',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        else 'PASS'
      end
    ),
    (
      'is_platform_admin_function_exists',
      coalesce(c.fn_is_platform_admin_exists, false)::text,
      'true (repo helper)',
      case
        when coalesce(c.fn_is_platform_admin_exists, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'platform_admin_has_creator_upload_v2026_09_10',
      case
        when c.platform_admin_has_creator_upload_v2026_09_10 is null then 'UNKNOWN'
        else c.platform_admin_has_creator_upload_v2026_09_10::text
      end,
      'true (owner API legal gate)',
      case
        when not coalesce(c.legal_tbl, false) then 'UNKNOWN'
        when to_regclass('public.profiles') is null then 'UNKNOWN'
        when c.platform_admin_has_creator_upload_v2026_09_10 is null then 'UNKNOWN'
        when c.platform_admin_has_creator_upload_v2026_09_10 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'founding_members_table_exists',
      coalesce(c.founding_members_tbl, false)::text,
      'true',
      case when coalesce(c.founding_members_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'founding_invites_table_exists',
      coalesce(c.founding_invites_tbl, false)::text,
      'true',
      case when coalesce(c.founding_invites_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'founding_members_rls_enabled',
      coalesce(c.rls_founding_members, false)::text,
      'true',
      case
        when not coalesce(c.founding_members_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_founding_members, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'founding_invites_rls_enabled',
      coalesce(c.rls_founding_invites, false)::text,
      'true',
      case
        when not coalesce(c.founding_invites_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_founding_invites, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_function_exists',
      coalesce(c.fn_can_upload_exists, false)::text,
      'true',
      case when coalesce(c.fn_can_upload_exists, false) then 'PASS' else 'FAIL' end
    ),
    (
      'can_upload_creator_content_security_definer',
      coalesce(c.fn_security_definer, false)::text,
      'true',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.fn_security_definer, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_body_references_founding_members',
      coalesce(c.fn_founding_in_body, false)::text,
      'true (repo 202609191200)',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.fn_founding_in_body, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_body_references_approval_status',
      coalesce(c.fn_approval_in_body, false)::text,
      'true (repo 202609191200)',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.fn_approval_in_body, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'can_upload_creator_content_null_user_returns_false',
      case
        when c.fn_inferred_null_user_returns_false is null then 'UNKNOWN'
        when c.fn_inferred_null_user_returns_false then 'false'
        else 'true'
      end,
      'false',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when c.fn_inferred_null_user_returns_false is null then 'UNKNOWN'
        when c.fn_inferred_null_user_returns_false then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'grant_execute_can_upload_creator_content_to_authenticated',
      (coalesce(c.grant_fn_execute_authenticated, 0) >= 1)::text,
      'true',
      case
        when not coalesce(c.fn_can_upload_exists, false) then 'UNKNOWN'
        when coalesce(c.grant_fn_execute_authenticated, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_table_exists',
      coalesce(c.songs_tbl, false)::text,
      'true',
      case when coalesce(c.songs_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'videos_table_exists',
      coalesce(c.videos_tbl, false)::text,
      'true',
      case when coalesce(c.videos_tbl, false) then 'PASS' else 'FAIL' end
    ),
    (
      'songs_owners_insert_policy_exists',
      coalesce(c.pol_owners_insert_songs, false)::text,
      'true (repo 202609091001)',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_songs, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_owners_insert_policy_exists',
      coalesce(c.pol_owners_insert_videos, false)::text,
      'true (repo 202609091001)',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_videos, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_owners_insert_calls_can_upload_creator_content',
      coalesce(c.pol_owners_insert_songs_uses_fn, false)::text,
      'true when owners_insert present',
      case
        when not coalesce(c.pol_owners_insert_songs, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_songs_uses_fn, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_owners_insert_calls_can_upload_creator_content',
      coalesce(c.pol_owners_insert_videos_uses_fn, false)::text,
      'true when owners_insert present',
      case
        when not coalesce(c.pol_owners_insert_videos, false) then 'UNKNOWN'
        when coalesce(c.pol_owners_insert_videos_uses_fn, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_rls_enabled',
      coalesce(c.rls_songs, false)::text,
      'true',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_songs, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_rls_enabled',
      coalesce(c.rls_videos, false)::text,
      'true',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.rls_videos, false) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'grant_insert_songs_to_authenticated',
      (coalesce(c.grant_songs_insert_authenticated, 0) >= 1)::text,
      'true (repo 202606100005)',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when coalesce(c.grant_songs_insert_authenticated, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'grant_insert_videos_to_authenticated',
      (coalesce(c.grant_videos_insert_authenticated, 0) >= 1)::text,
      'true (repo 202606100005)',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.grant_videos_insert_authenticated, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'storage_bucket_songs_exists',
      coalesce(c.bucket_songs, false)::text,
      'true',
      case when coalesce(c.bucket_songs, false) then 'PASS' else 'FAIL' end
    ),
    (
      'storage_bucket_videos_exists',
      coalesce(c.bucket_videos, false)::text,
      'true',
      case when coalesce(c.bucket_videos, false) then 'PASS' else 'FAIL' end
    ),
    (
      'storage_objects_rls_enabled',
      coalesce(c.rls_storage_objects, false)::text,
      'true',
      case when coalesce(c.rls_storage_objects, false) then 'PASS' else 'FAIL' end
    ),
    (
      'storage_insert_policy_count_songs_or_videos',
      coalesce(c.storage_insert_policies_songs_videos, 0)::text,
      '>=1',
      case
        when coalesce(c.storage_insert_policies_songs_videos, 0) >= 1 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_compatibility_columns_present',
      coalesce(c.videos_compat_col_count, 0)::text,
      '4',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when coalesce(c.videos_compat_col_count, 0) = 4 then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'songs_user_id_column_present',
      (
        select exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'songs'
            and column_name = 'user_id'
        )
      )::text,
      'true',
      case
        when not coalesce(c.songs_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'songs'
            and column_name = 'user_id'
        ) then 'PASS'
        else 'FAIL'
      end
    ),
    (
      'videos_user_id_column_present',
      (
        select exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'videos'
            and column_name = 'user_id'
        )
      )::text,
      'true',
      case
        when not coalesce(c.videos_tbl, false) then 'UNKNOWN'
        when exists (
          select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'videos'
            and column_name = 'user_id'
        ) then 'PASS'
        else 'FAIL'
      end
    )
) as v(check_name, actual_value, expected_value, status)
order by check_name;