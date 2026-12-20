-- Phase 10S.5: staging-first songs bucket storage SELECT guard (parity with videos 8G).
-- Denies anon / non-owner authenticated direct Storage reads on bucket songs;
-- /api/audio and sales download continue via service_role (bypasses RLS).
-- Does NOT modify videos_bucket_select_guard, video metadata policies, or unrelated buckets.

begin;

do $$
begin
  if to_regclass('storage.objects') is null then
    raise exception 'preflight abort: storage.objects missing';
  end if;

  if to_regprocedure('public.storage_policy_is_platform_admin()') is null then
    raise exception 'preflight abort: public.storage_policy_is_platform_admin() missing';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'videos_bucket_select_guard'
  ) then
    raise exception 'preflight abort: videos_bucket_select_guard missing (apply 202612141200 first)';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- storage.objects: deny anon (and non-owner authenticated) reads on songs bucket.
-- Pattern mirrors videos_bucket_select_guard (202612141200).
-- ---------------------------------------------------------------------------
drop policy if exists songs_bucket_select_guard on storage.objects;
create policy songs_bucket_select_guard
on storage.objects
as restrictive
for select
to anon, authenticated
using (
  bucket_id is distinct from 'songs'
  or (
    auth.role() = 'authenticated'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or storage_policy_is_platform_admin()
    )
  )
);

-- Explicit authenticated owner/admin reads after removing songs from permissive public read.
drop policy if exists app_authenticated_songs_bucket_read_v2 on storage.objects;
create policy app_authenticated_songs_bucket_read_v2
on storage.objects
for select
to authenticated
using (
  bucket_id = 'songs'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or storage_policy_is_platform_admin()
  )
);

-- Remove songs from anon-capable permissive read (videos already removed in 202612141200).
drop policy if exists app_public_bucket_read_v2 on storage.objects;
create policy app_public_bucket_read_v2
on storage.objects
for select
to anon, authenticated
using (
  bucket_id in (
    'covers', 'albums', 'producer-beats', 'ringtone-previews'
  )
);

-- Replace boundary: songs no longer anon-whitelisted; authenticated owner/admin branch for songs.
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
    'covers', 'albums', 'producer-beats', 'ringtone-previews'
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
    bucket_id = 'songs'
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