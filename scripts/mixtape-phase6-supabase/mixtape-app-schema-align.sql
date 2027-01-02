-- Align disposable Phase 6 schema with app SELECT lists (not in mixtape SQL migrations yet).
alter table public.mixtape_tracks
  add column if not exists start_offset_ms integer,
  add column if not exists end_offset_ms integer;

notify pgrst, 'reload schema';