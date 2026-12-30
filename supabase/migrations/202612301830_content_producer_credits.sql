-- Producer display credits (metadata only; no ownership / payout linkage).
-- Apply only after owner review. Safe to deploy app before migration (API strips unknown column).

alter table public.songs
  add column if not exists producer_credits jsonb not null default '[]'::jsonb;

alter table public.videos
  add column if not exists producer_credits jsonb not null default '[]'::jsonb;

alter table public.albums
  add column if not exists producer_credits jsonb not null default '[]'::jsonb;

alter table public.producer_beats
  add column if not exists producer_credits jsonb not null default '[]'::jsonb;

comment on column public.songs.producer_credits is 'Ordered producer display credits; does not grant ownership or payouts.';
comment on column public.videos.producer_credits is 'Ordered producer display credits; does not grant ownership or payouts.';
comment on column public.albums.producer_credits is 'Album-level producer display credits.';
comment on column public.producer_beats.producer_credits is 'Beat-level producer display credits.';

-- Backfill first credit from legacy single columns (idempotent).
update public.songs
set producer_credits = jsonb_build_array(
  jsonb_strip_nulls(jsonb_build_object(
    'producerProfileId', producer_id::text,
    'displayName', coalesce(nullif(trim(producer), ''), 'Producer')
  ))
)
where (producer_credits is null or producer_credits = '[]'::jsonb)
  and (coalesce(trim(producer), '') <> '' or producer_id is not null);

-- Videos legacy columns differ by environment (staging: producer + producer_id only).
do $videos_producer_credits_backfill$
declare
  has_producer_name boolean;
  has_producer_profile_id boolean;
begin
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos' and column_name = 'producer_name'
  ) into has_producer_name;
  select exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'videos' and column_name = 'producer_profile_id'
  ) into has_producer_profile_id;

  if has_producer_name and has_producer_profile_id then
    update public.videos
    set producer_credits = jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'producerProfileId', coalesce(producer_profile_id::text, producer_id::text),
        'displayName', coalesce(nullif(trim(coalesce(producer_name, producer)), ''), 'Producer')
      ))
    )
    where (producer_credits is null or producer_credits = '[]'::jsonb)
      and (
        coalesce(trim(coalesce(producer_name, producer)), '') <> ''
        or producer_id is not null
        or producer_profile_id is not null
      );
  elsif has_producer_name then
    update public.videos
    set producer_credits = jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'producerProfileId', producer_id::text,
        'displayName', coalesce(nullif(trim(coalesce(producer_name, producer)), ''), 'Producer')
      ))
    )
    where (producer_credits is null or producer_credits = '[]'::jsonb)
      and (
        coalesce(trim(coalesce(producer_name, producer)), '') <> ''
        or producer_id is not null
      );
  else
    update public.videos
    set producer_credits = jsonb_build_array(
      jsonb_strip_nulls(jsonb_build_object(
        'producerProfileId', producer_id::text,
        'displayName', coalesce(nullif(trim(producer), ''), 'Producer')
      ))
    )
    where (producer_credits is null or producer_credits = '[]'::jsonb)
      and (coalesce(trim(producer), '') <> '' or producer_id is not null);
  end if;
end
$videos_producer_credits_backfill$;

update public.albums
set producer_credits = jsonb_build_array(
  jsonb_strip_nulls(jsonb_build_object(
    'producerProfileId', coalesce(producer_profile_id::text, producer_id::text),
    'displayName', coalesce(nullif(trim(producer_name), ''), 'Producer')
  ))
)
where (producer_credits is null or producer_credits = '[]'::jsonb)
  and (
    coalesce(trim(producer_name), '') <> ''
    or producer_id is not null
    or producer_profile_id is not null
  );

update public.producer_beats
set producer_credits = jsonb_build_array(
  jsonb_strip_nulls(jsonb_build_object(
    'producerProfileId', producer_id::text,
    'displayName', coalesce(nullif(trim(producer_name), ''), 'Producer')
  ))
)
where (producer_credits is null or producer_credits = '[]'::jsonb)
  and (coalesce(trim(producer_name), '') <> '' or producer_id is not null);