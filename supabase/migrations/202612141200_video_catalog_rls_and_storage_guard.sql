-- Phase 8G: staging-first video catalog metadata + videos bucket storage guard.
-- Metadata guard + videos_bucket_select_guard; also narrows app_public_bucket_read_v2 (videos removed)
-- and app_bucket_select_boundary_v2 (videos not anon-whitelisted) — required for Storage HTTP /object/videos.
-- Object layout (app): videos bucket paths are "{auth.uid()}/{filename}" — see lib/desktop-video-upload-runner.ts.

begin;

do $$
begin
  if to_regclass('public.videos') is null then
    raise exception 'preflight abort: public.videos missing';
  end if;

  if to_regclass('storage.objects') is null then
    raise exception 'preflight abort: storage.objects missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'videos'
      and column_name = 'moderation_state'
  ) then
    raise exception 'preflight abort: public.videos.moderation_state missing (apply 202610172000)';
  end if;

  -- Policy text calls is_platform_admin(); PostgreSQL resolves via default on check_user_id uuid default auth.uid().
  if to_regprocedure('public.is_platform_admin(uuid)') is null then
    raise exception 'preflight abort: public.is_platform_admin(uuid) missing (required for is_platform_admin() in policy)';
  end if;

  if to_regprocedure('public.storage_policy_is_platform_admin()') is null then
    raise exception 'preflight abort: public.storage_policy_is_platform_admin() missing';
  end if;

  -- First apply: public_catalog_read still present. Re-apply: replaced by videos_anon_read_clear_catalog.
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'videos'
      and policyname in ('public_catalog_read', 'videos_anon_read_clear_catalog')
  ) then
    raise exception 'preflight abort: expected videos SELECT baseline missing (public_catalog_read or videos_anon_read_clear_catalog)';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- public.videos: catalog metadata (align with evaluateVideoSignedPlaybackAccess)
-- ---------------------------------------------------------------------------
drop policy if exists public_catalog_read on public.videos;

drop policy if exists videos_anon_read_clear_catalog on public.videos;
create policy videos_anon_read_clear_catalog
on public.videos
for select
to anon
using (moderation_state = 'clear');

drop policy if exists videos_authenticated_read_catalog_and_own on public.videos;
create policy videos_authenticated_read_catalog_and_own
on public.videos
for select
to authenticated
using (
  moderation_state = 'clear'
  or user_id = auth.uid()
  or is_platform_admin()
);

-- owners_insert, owners_update, owners_delete, platform_admin_full_access: unchanged.

-- ---------------------------------------------------------------------------
-- storage.objects: deny anon (and non-owner authenticated) reads on videos bucket.
-- Combines with existing permissive app_public_bucket_read_v2 + restrictive boundary:
-- this RESTRICTIVE policy fails for anon on bucket_id = videos → no SELECT/list/sign.
-- Authenticated owners: (storage.foldername(name))[1] = auth.uid()::text (same as upload policies).
-- ---------------------------------------------------------------------------
drop policy if exists videos_bucket_select_guard on storage.objects;
create policy videos_bucket_select_guard
on storage.objects
as restrictive
for select
to anon, authenticated
using (
  bucket_id is distinct from 'videos'
  or (
    auth.role() = 'authenticated'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or storage_policy_is_platform_admin()
    )
  )
);

-- Storage HTTP /object/videos/* honors permissive app_public_bucket_read_v2; guard alone is not
-- sufficient on staging (anon PG SELECT denied but object route returned 200). Remove videos from
-- anon-capable permissive read; restore authenticated owner/admin video reads explicitly.
drop policy if exists app_authenticated_videos_bucket_read_v2 on storage.objects;
create policy app_authenticated_videos_bucket_read_v2
on storage.objects
for select
to authenticated
using (
  bucket_id = 'videos'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or storage_policy_is_platform_admin()
  )
);

drop policy if exists app_public_bucket_read_v2 on storage.objects;
create policy app_public_bucket_read_v2
on storage.objects
for select
to anon, authenticated
using (
  bucket_id in (
    'songs', 'covers', 'albums', 'producer-beats', 'ringtone-previews'
  )
);

drop policy if exists app_bucket_select_boundary_v2 on storage.objects;
create policy app_bucket_select_boundary_v2
on storage.objects
as restrictive
for select
to anon, authenticated
using (
  bucket_id not in (
    'songs', 'videos', 'covers', 'albums', 'producer-beats',
    'licenses', 'downloads', 'user-media-queues',
    'ringtone-source', 'ringtone-previews', 'ringtone-downloads',
    'podcast-audio', 'podcast-video', 'mixtapes'
  )
  or bucket_id in (
    'songs', 'covers', 'albums', 'producer-beats', 'ringtone-previews'
  )
  or (
    bucket_id = 'videos'
    and auth.role() = 'authenticated'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or storage_policy_is_platform_admin()
    )
  )
  or (
    bucket_id in (
      'licenses', 'downloads', 'user-media-queues',
      'ringtone-source', 'ringtone-downloads',
      'podcast-audio', 'podcast-video', 'mixtapes'
    )
    and (
      (
        auth.role() = 'authenticated'
        and (storage.foldername(name))[1] = auth.uid()::text
      )
      or storage_policy_is_platform_admin()
    )
  )
);

commit;