-- Extend storage boundary policies for private mixtapes bucket (Phase 6 local only).
do $$
begin
  if to_regclass('storage.objects') is null then
    return;
  end if;

  drop policy if exists app_bucket_select_boundary_v2 on storage.objects;
  create policy app_bucket_select_boundary_v2 on storage.objects
  as restrictive for select to anon, authenticated
  using (
    bucket_id not in (
      'songs', 'videos', 'covers', 'albums', 'producer-beats',
      'licenses', 'downloads', 'user-media-queues',
      'ringtone-source', 'ringtone-previews', 'ringtone-downloads',
      'podcast-audio', 'podcast-video', 'mixtapes'
    )
    or bucket_id in (
      'songs', 'videos', 'covers', 'albums', 'producer-beats', 'ringtone-previews'
    )
    or (
      bucket_id in (
        'licenses', 'downloads', 'user-media-queues',
        'ringtone-source', 'ringtone-downloads',
        'podcast-audio', 'podcast-video', 'mixtapes'
      )
      and case
        when auth.role() = 'authenticated' then
          (storage.foldername(name))[1] = auth.uid()::text
          or public.is_platform_admin()
        else false
      end
    )
  );

  drop policy if exists app_bucket_insert_boundary_v2 on storage.objects;
  create policy app_bucket_insert_boundary_v2 on storage.objects
  as restrictive for insert to anon, authenticated
  with check (
    bucket_id not in (
      'songs', 'videos', 'covers', 'albums', 'producer-beats',
      'licenses', 'downloads', 'user-media-queues',
      'ringtone-source', 'ringtone-previews', 'ringtone-downloads',
      'podcast-audio', 'podcast-video', 'mixtapes'
    )
    or (storage.foldername(name))[1] = auth.uid()::text
    or public.is_platform_admin()
  );
end $$;