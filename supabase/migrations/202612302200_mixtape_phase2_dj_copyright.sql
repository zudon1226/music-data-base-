-- Mixtape Phase 2: DJ / sound-system kinds, tracklists, copyright infrastructure, catalog DJ authorizations.
-- Additive. Does not enable public uncleared DJ mixes (RLS + publish trigger enforce gates).
-- Apply only after owner review (separate from Phase 10S producer_credits migration).

-- Sound-system roles (DJ roles already in phase 1 foundation).
alter table public.profiles drop constraint if exists profiles_account_type_check;
alter table public.profiles
  add constraint profiles_account_type_check
  check (account_type in (
    'listener', 'premium_listener', 'artist', 'producer', 'creator_free', 'artist_pro', 'producer_pro',
    'admin', 'founding_artist', 'founding_producer', 'podcaster', 'founding_podcaster',
    'dj', 'founding_dj', 'sound_system', 'founding_sound_system'
  ));

alter table public.user_roles drop constraint if exists user_roles_role_check;
alter table public.user_roles
  add constraint user_roles_role_check
  check (role in (
    'listener', 'premium_listener', 'artist', 'producer', 'creator_free', 'artist_pro', 'producer_pro',
    'admin', 'founding_artist', 'founding_producer', 'podcaster', 'founding_podcaster',
    'dj', 'founding_dj', 'sound_system', 'founding_sound_system'
  ));

alter table public.founding_members drop constraint if exists founding_members_founding_role_check;
alter table public.founding_members
  add constraint founding_members_founding_role_check
  check (founding_role in (
    'founding_artist', 'founding_producer', 'founding_podcaster', 'founding_dj', 'founding_sound_system'
  ));

create or replace function public.can_create_mixtapes(check_user_id uuid default auth.uid())
returns boolean
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_subject uuid;
  v_approved boolean := false;
begin
  if auth.uid() is not null then v_subject := auth.uid();
  elsif coalesce(auth.role(), '') = 'service_role' then v_subject := check_user_id;
  else return false;
  end if;
  if v_subject is null then return false; end if;
  if public.is_platform_admin(v_subject) then return true; end if;
  if public.can_upload_creator_content(v_subject) then return true; end if;

  select exists (
    select 1 from public.founding_members fm
    where fm.user_id = v_subject and fm.approval_status = 'approved'
  ) into v_approved;
  if not v_approved then return false; end if;

  if exists (
    select 1 from public.profiles p
    where (p.id = v_subject or p.user_id = v_subject)
      and lower(coalesce(p.account_type, '')) in (
        'dj', 'founding_dj', 'sound_system', 'founding_sound_system'
      )
  ) then return true; end if;

  if exists (
    select 1 from public.user_roles ur
    where ur.user_id = v_subject and ur.status = 'active'
      and lower(trim(ur.role)) in (
        'dj', 'founding_dj', 'sound_system', 'founding_sound_system'
      )
  ) then return true; end if;

  return false;
end;
$$;

grant execute on function public.can_create_mixtapes(uuid) to authenticated, service_role;

alter table public.mixtapes add column if not exists mixtape_kind text not null default 'artist_multitrack'
  check (mixtape_kind in ('artist_multitrack', 'dj_continuous'));

alter table public.mixtapes add column if not exists upload_rights_basis text not null default 'creator_attestation'
  check (upload_rights_basis in (
    'creator_attestation', 'pending_review', 'rights_holder_authorized', 'platform_license', 'blocked'
  ));

alter table public.mixtapes add column if not exists copyright_review_status text not null default 'not_required'
  check (copyright_review_status in (
    'not_required', 'pending', 'in_review', 'cleared', 'blocked', 'expired'
  ));

alter table public.mixtapes add column if not exists rights_basis_code text not null default '';

alter table public.mixtapes add column if not exists allow_public_streaming boolean not null default true;
alter table public.mixtapes add column if not exists allow_download boolean not null default false;
alter table public.mixtapes add column if not exists allow_monetization boolean not null default false;

alter table public.mixtapes add column if not exists playback_territories_allow text[] not null default '{}';
alter table public.mixtapes add column if not exists playback_territories_deny text[] not null default '{}';

alter table public.mixtapes add column if not exists dj_display_name text not null default '';
alter table public.mixtapes add column if not exists selector_display_name text not null default '';
alter table public.mixtapes add column if not exists sound_system_name text not null default '';
alter table public.mixtapes add column if not exists event_name text not null default '';
alter table public.mixtapes add column if not exists recorded_at timestamptz null;

alter table public.mixtapes add column if not exists continuous_storage_path text not null default ''
  check (
    continuous_storage_path = ''
    or (
      split_part(continuous_storage_path, '/', 1) = user_id::text
      and split_part(continuous_storage_path, '/', 2) = id::text
      and split_part(continuous_storage_path, '/', 3) = 'continuous'
    )
  );

alter table public.mixtapes add column if not exists continuous_file_name text not null default '';
alter table public.mixtapes add column if not exists continuous_mime_type text not null default '';
alter table public.mixtapes add column if not exists continuous_file_size bigint null
  check (continuous_file_size is null or continuous_file_size >= 0);
alter table public.mixtapes add column if not exists continuous_duration_seconds double precision null
  check (continuous_duration_seconds is null or continuous_duration_seconds >= 0);

update public.mixtapes set mixtape_kind = 'artist_multitrack' where mixtape_kind is null;

update public.mixtapes set
  copyright_review_status = 'pending',
  allow_public_streaming = false,
  allow_download = false,
  allow_monetization = false,
  upload_rights_basis = 'pending_review'
where mixtape_kind = 'dj_continuous'
  and copyright_review_status = 'not_required';

alter table public.mixtape_tracks add column if not exists producer_credits jsonb not null default '[]'::jsonb;

create table if not exists public.mixtape_tracklist_segments (
  id uuid primary key default gen_random_uuid(),
  mixtape_id uuid not null references public.mixtapes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  position integer not null check (position >= 1),
  start_ms integer not null check (start_ms >= 0),
  end_ms integer null check (end_ms is null or end_ms > start_ms),
  segment_title text not null default '',
  featured_artist_name text not null default '',
  isrc text not null default '',
  recording_rights_holder_ref text not null default '',
  composition_rights_holder_ref text not null default '',
  identification_match_id uuid null,
  claim_status text not null default 'unreviewed'
    check (claim_status in ('unreviewed', 'cleared', 'claimed', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mixtape_id, position)
);

create index if not exists mixtape_tracklist_segments_mixtape_idx
  on public.mixtape_tracklist_segments (mixtape_id, position);

create table if not exists public.rights_holder_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_name text not null default '',
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'verified', 'suspended', 'revoked')),
  scope_recording boolean not null default false,
  scope_composition boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

create table if not exists public.rights_holder_policies (
  id uuid primary key default gen_random_uuid(),
  rights_holder_id uuid not null references public.rights_holder_accounts(id) on delete cascade,
  policy_action text not null check (policy_action in (
    'allow_authorized_use', 'allow_and_track_usage', 'claim_future_revenue',
    'geo_restrict', 'block_unauthorized'
  )),
  territories_allow text[] not null default '{}',
  territories_deny text[] not null default '{}',
  catalog_scope text not null default '',
  effective_from timestamptz not null default now(),
  expires_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.licensing_registry_entries (
  id uuid primary key default gen_random_uuid(),
  rights_holder_id uuid not null references public.rights_holder_accounts(id) on delete cascade,
  catalog_identifier text not null default '',
  isrc text not null default '',
  territories text[] not null default '{}',
  permitted_uses text[] not null default '{}',
  effective_from timestamptz not null default now(),
  expires_at timestamptz null,
  royalty_obligation_ref text not null default '',
  source_agreement_ref text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Recording authorization for DJ use (composition tracked separately).
create table if not exists public.catalog_recording_dj_authorizations (
  id uuid primary key default gen_random_uuid(),
  rights_holder_id uuid not null references public.rights_holder_accounts(id) on delete cascade,
  song_id uuid null references public.songs(id) on delete set null,
  recording_title text not null default '',
  isrc text not null default '',
  composition_rights_note text not null default '',
  authorized_for_dj_mix boolean not null default false,
  territories text[] not null default '{}',
  expires_at timestamptz null,
  granted_by_user_id uuid null references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.content_fingerprint_jobs (
  id uuid primary key default gen_random_uuid(),
  content_type text not null,
  content_id uuid not null,
  provider text not null default 'mock',
  status text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed', 'skipped')),
  segment_window_ms integer not null default 10000,
  result_summary jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.content_identification_matches (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.content_fingerprint_jobs(id) on delete cascade,
  provider text not null default 'mock',
  vendor_track_id text not null default '',
  isrc text not null default '',
  title text not null default '',
  artist_name text not null default '',
  start_ms integer not null default 0,
  end_ms integer null,
  confidence numeric(5,4) not null default 0 check (confidence >= 0 and confidence <= 1),
  created_at timestamptz not null default now()
);

create table if not exists public.copyright_claims (
  id uuid primary key default gen_random_uuid(),
  content_type text not null,
  content_id uuid not null,
  claimant_rights_holder_id uuid null references public.rights_holder_accounts(id) on delete set null,
  claimant_user_id uuid null references auth.users(id) on delete set null,
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'upheld', 'rejected', 'withdrawn', 'resolved')),
  policy_action_applied text not null default '',
  territory text not null default '',
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.copyright_claim_events (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.copyright_claims(id) on delete cascade,
  actor_user_id uuid null references auth.users(id) on delete set null,
  event_type text not null,
  note text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.copyright_disputes (
  id uuid primary key default gen_random_uuid(),
  claim_id uuid not null references public.copyright_claims(id) on delete cascade,
  submitter_user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'open'
    check (status in ('open', 'reviewing', 'accepted', 'rejected', 'closed')),
  statement text not null default '',
  evidence jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dmca_notices (
  id uuid primary key default gen_random_uuid(),
  content_type text not null,
  content_id uuid not null,
  submitter_name text not null default '',
  submitter_email text not null default '',
  notice_body text not null default '',
  status text not null default 'received'
    check (status in ('received', 'processing', 'actioned', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dmca_counter_notifications (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references public.dmca_notices(id) on delete cascade,
  submitter_user_id uuid not null references auth.users(id) on delete cascade,
  counter_body text not null default '',
  status text not null default 'received'
    check (status in ('received', 'processing', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.mixtape_is_publicly_listable(m public.mixtapes)
returns boolean
language sql
stable
as $$
  select
    m.status = 'published'
    and m.moderation_state = 'clear'
    and m.upload_rights_basis <> 'blocked'
    and (
      m.mixtape_kind = 'artist_multitrack'
      or (
        m.mixtape_kind = 'dj_continuous'
        and m.copyright_review_status = 'cleared'
        and m.allow_public_streaming = true
        and coalesce(m.rights_basis_code, '') <> ''
      )
    );
$$;

drop policy if exists mixtapes_public_read on public.mixtapes;
create policy mixtapes_public_read
on public.mixtapes for select to anon, authenticated
using (public.mixtape_is_publicly_listable(mixtapes));

drop policy if exists mixtape_tracks_public_read on public.mixtape_tracks;
create policy mixtape_tracks_public_read
on public.mixtape_tracks for select to anon, authenticated
using (
  status = 'published'
  and moderation_state = 'clear'
  and exists (
    select 1 from public.mixtapes m
    where m.id = mixtape_id and public.mixtape_is_publicly_listable(m)
  )
);

create or replace function public.enforce_mixtape_publish_rules()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or new.status is distinct from old.status) then
    if new.upload_rights_basis = 'blocked' then
      raise exception 'mixtape publish blocked: upload_rights_basis';
    end if;
    if new.allow_monetization then
      raise exception 'mixtape monetization locked during public beta';
    end if;
    if new.mixtape_kind = 'dj_continuous' then
      if new.copyright_review_status <> 'cleared' then
        raise exception 'dj mixtape requires copyright_review_status cleared';
      end if;
      if not new.allow_public_streaming then
        raise exception 'dj mixtape public streaming not authorized';
      end if;
      if coalesce(trim(new.rights_basis_code), '') = '' then
        raise exception 'dj mixtape requires rights_basis_code';
      end if;
    end if;
    if new.published_at is null then
      new.published_at := now();
    end if;
  end if;
  if new.mixtape_kind = 'dj_continuous' and tg_op = 'INSERT' then
    new.copyright_review_status := coalesce(nullif(new.copyright_review_status, 'not_required'), 'pending');
    new.allow_public_streaming := false;
    new.allow_download := false;
    new.allow_monetization := false;
    if new.upload_rights_basis = 'creator_attestation' then
      new.upload_rights_basis := 'pending_review';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists mixtapes_enforce_publish_rules on public.mixtapes;
create trigger mixtapes_enforce_publish_rules
before insert or update on public.mixtapes
for each row execute function public.enforce_mixtape_publish_rules();

alter table public.mixtape_tracklist_segments enable row level security;
alter table public.rights_holder_accounts enable row level security;
alter table public.rights_holder_policies enable row level security;
alter table public.licensing_registry_entries enable row level security;
alter table public.catalog_recording_dj_authorizations enable row level security;
alter table public.content_fingerprint_jobs enable row level security;
alter table public.content_identification_matches enable row level security;
alter table public.copyright_claims enable row level security;
alter table public.copyright_claim_events enable row level security;
alter table public.copyright_disputes enable row level security;
alter table public.dmca_notices enable row level security;
alter table public.dmca_counter_notifications enable row level security;

-- Owners manage their mixtape tracklists.
drop policy if exists mixtape_tracklist_owner_all on public.mixtape_tracklist_segments;
create policy mixtape_tracklist_owner_all on public.mixtape_tracklist_segments for all to authenticated
using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists mixtape_tracklist_admin on public.mixtape_tracklist_segments;
create policy mixtape_tracklist_admin on public.mixtape_tracklist_segments for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists rights_holder_self on public.rights_holder_accounts;
create policy rights_holder_self on public.rights_holder_accounts for select to authenticated
using (user_id = auth.uid() or public.is_platform_admin());

drop policy if exists rights_holder_admin on public.rights_holder_accounts;
create policy rights_holder_admin on public.rights_holder_accounts for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists copyright_claims_admin on public.copyright_claims;
create policy copyright_claims_admin on public.copyright_claims for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists copyright_claims_claimant_read on public.copyright_claims;
create policy copyright_claims_claimant_read on public.copyright_claims for select to authenticated
using (
  claimant_user_id = auth.uid()
  or exists (
    select 1 from public.rights_holder_accounts r
    where r.id = claimant_rights_holder_id and r.user_id = auth.uid()
  )
);

notify pgrst, 'reload schema';