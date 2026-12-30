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

update public.videos
set producer_credits = jsonb_build_array(
  jsonb_strip_nulls(jsonb_build_object(
    'producerProfileId', coalesce(producer_profile_id::text, producer_id),
    'displayName', coalesce(nullif(trim(coalesce(producer_name, producer)), ''), 'Producer')
  ))
)
where (producer_credits is null or producer_credits = '[]'::jsonb)
  and (
    coalesce(trim(coalesce(producer_name, producer)), '') <> ''
    or producer_id is not null
    or producer_profile_id is not null
  );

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