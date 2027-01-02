-- Phase 6 isolated Supabase seed (not Staging/Production).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'mixtapes',
  'mixtapes',
  false,
  524288000,
  array['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/m4a', 'audio/x-m4a', 'image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;