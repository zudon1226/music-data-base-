-- =============================================================================
-- MDB Production — minimal creator-upload repair (manual apply only)
-- Project: aehuszoadgqtbkxsliyy
--
-- Addresses audit FAILs:
--   - can_upload_creator_content (founding approval + null guard)
--   - songs/videos owners_insert → calls can_upload_creator_content
--   - videos compatibility columns (mime_type, container, compatibility_*)
--
-- DOES NOT:
--   - Insert legal_acceptances / owner consent
--   - Touch subscriptions, checkout, payouts, or beta payment locks
--   - Modify storage buckets or storage policies
--   - Copy Staging data
--
-- SOURCE MIGRATIONS (repository):
--   202607140002_video_upload_compatibility_status.sql
--   202609191200_require_approved_creator_upload.sql
--   202609091001_align_creator_rls_with_account_roles.sql (function grants + policies)
--   202606100005_fix_songs_videos_rls_insert.sql (legacy policy names only — drops)
--
-- Run pre-flight SELECTs first. Review output. Then run REPAIR block in a
-- transaction if your workflow allows (Supabase SQL Editor: wrap explicitly).
-- =============================================================================


-- =============================================================================
-- PRE-FLIGHT (SELECT-only) — run first; do not skip
-- =============================================================================

-- Live function shape (compare to repo 202609191200):
select
  p.proname,
  pg_get_function_identity_arguments(p.oid) as args,
  position('founding_members' in pg_get_functiondef(p.oid)) > 0 as body_has_founding_members,
  position('approval_status' in pg_get_functiondef(p.oid)) > 0 as body_has_approval_status,
  (
    lower(pg_get_functiondef(p.oid)) like '%check_user_id is null%'
    and lower(pg_get_functiondef(p.oid)) like '%return false%'
  ) as body_has_null_guard
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'can_upload_creator_content';

-- is_platform_admin required by 202609191200 body:
select exists (
  select 1 from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'is_platform_admin'
) as is_platform_admin_exists;

-- All INSERT policies on songs/videos (watch for legacy bypass policies):
select schemaname, tablename, policyname, roles, cmd, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('songs', 'videos')
  and cmd = 'INSERT'
order by tablename, policyname;

-- Video compatibility columns (expect 0 before repair):
select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'videos'
  and column_name in (
    'mime_type', 'container', 'compatibility_status', 'compatibility_reason'
  )
order by column_name;


-- =============================================================================
-- REPAIR (DDL) — apply only after manual review of pre-flight results
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1) Video compatibility columns — 202607140002_video_upload_compatibility_status.sql
-- -----------------------------------------------------------------------------
alter table public.videos
  add column if not exists mime_type text,
  add column if not exists container text,
  add column if not exists compatibility_status text,
  add column if not exists compatibility_reason text;

create index if not exists videos_compatibility_status_idx
  on public.videos (compatibility_status);

-- -----------------------------------------------------------------------------
-- 2) Upload authorization function — 202609191200_require_approved_creator_upload.sql
-- -----------------------------------------------------------------------------
create or replace function public.can_upload_creator_content(check_user_id uuid default auth.uid())
returns boolean
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_account_type text := '';
  v_is_admin boolean := false;
  v_primary_role text := 'listener';
  v_role text;
  v_normalized text;
  v_approved boolean := false;
begin
  if check_user_id is null then
    return false;
  end if;

  if public.is_platform_admin(check_user_id) then
    return true;
  end if;

  select lower(coalesce(account_type, '')), coalesce(is_admin, false)
  into v_account_type, v_is_admin
  from public.profiles
  where id = check_user_id or user_id = check_user_id
  limit 1;

  if v_is_admin or v_account_type = 'admin' then
    return true;
  end if;

  select exists (
    select 1
    from public.founding_members fm
    where fm.user_id = check_user_id
      and fm.approval_status = 'approved'
  )
  into v_approved;

  if not v_approved then
    return false;
  end if;

  if v_account_type in ('artist', 'founding_artist', 'artist_pro') then
    v_primary_role := 'artist';
  elsif v_account_type in ('producer', 'founding_producer', 'producer_pro') then
    v_primary_role := 'producer';
  else
    v_primary_role := 'listener';
  end if;

  if v_primary_role in ('artist', 'producer') then
    return true;
  end if;

  for v_role in
    select lower(trim(role))
    from public.user_roles
    where user_id = check_user_id
      and status = 'active'
  loop
    if v_role in ('admin', 'founding_artist', 'artist_pro', 'artist') then
      v_normalized := 'artist';
    elsif v_role in ('founding_producer', 'producer_pro', 'producer') then
      v_normalized := 'producer';
    else
      v_normalized := 'listener';
    end if;

    if v_primary_role = 'listener'
       and v_normalized in ('artist', 'producer', 'admin') then
      continue;
    end if;

    if v_normalized in ('artist', 'producer') then
      return true;
    end if;
  end loop;

  return false;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3) Function execute grants — 202609091001_align_creator_rls_with_account_roles.sql
-- -----------------------------------------------------------------------------
grant execute on function public.can_upload_creator_content(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4) Legacy permissive INSERT policies (bypass risk) — 202606100005 names only
-- -----------------------------------------------------------------------------
drop policy if exists "Music Data Base authenticated insert song metadata" on public.songs;
drop policy if exists "Music Data Base authenticated insert video metadata" on public.videos;
drop policy if exists "Authenticated users can insert songs" on public.songs;
drop policy if exists "Authenticated users can insert videos" on public.videos;
drop policy if exists "Authenticated users can insert own videos" on public.videos;

-- -----------------------------------------------------------------------------
-- 5) songs/videos owners_insert — 202609091001_align_creator_rls_with_account_roles.sql
--     Preserves ownership check; adds can_upload_creator_content(auth.uid()).
-- -----------------------------------------------------------------------------
drop policy if exists owners_insert on public.songs;
create policy owners_insert on public.songs
  for insert
  to authenticated
  with check (
    user_id::text = auth.uid()::text
    and public.can_upload_creator_content(auth.uid())
  );

drop policy if exists owners_insert on public.videos;
create policy owners_insert on public.videos
  for insert
  to authenticated
  with check (
    user_id::text = auth.uid()::text
    and public.can_upload_creator_content(auth.uid())
  );

commit;


-- =============================================================================
-- POST-FLIGHT (SELECT-only) — run after COMMIT; re-run full object audit too
-- =============================================================================

select public.can_upload_creator_content(null::uuid) as null_user_should_be_false;

select
  position('founding_members' in pg_get_functiondef(p.oid)) > 0 as body_has_founding_members,
  position('approval_status' in pg_get_functiondef(p.oid)) > 0 as body_has_approval_status
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'can_upload_creator_content'
  and pg_get_function_identity_arguments(p.oid) = 'check_user_id uuid';

select schemaname, tablename, policyname, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('songs', 'videos')
  and policyname = 'owners_insert';

select count(*)::int as videos_compat_column_count
from information_schema.columns
where table_schema = 'public'
  and table_name = 'videos'
  and column_name in (
    'mime_type', 'container', 'compatibility_status', 'compatibility_reason'
  );

-- =============================================================================
-- OWNER ACTION (not SQL): platform_admin_has_creator_upload_v2026_09_10
-- Log in as platform owner, review /legal/creator-upload, then POST
-- /api/legal/acceptances with policyType creator_upload, policyVersion 2026-09-10.
-- See production-creator-upload-failure-analysis.md
-- =============================================================================