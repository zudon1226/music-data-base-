-- Phase 4: DMCA workflow extensions, copyright notifications, repeat-infringer (local/disposable only until owner applies).

create table if not exists public.dmca_notice_events (
  id uuid primary key default gen_random_uuid(),
  notice_id uuid not null references public.dmca_notices(id) on delete cascade,
  actor_user_id uuid null references auth.users(id) on delete set null,
  event_type text not null,
  note text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.dmca_notices add column if not exists notice_kind text not null default 'formal_dmca'
  check (notice_kind in ('formal_dmca', 'takedown_request'));
alter table public.dmca_notices add column if not exists affected_user_id uuid null references auth.users(id) on delete set null;
alter table public.dmca_notices add column if not exists evidence jsonb not null default '{}'::jsonb;
alter table public.dmca_notices add column if not exists submitter_verified boolean not null default false;
alter table public.dmca_notices add column if not exists statutory_deadline_at timestamptz null;
alter table public.dmca_notices add column if not exists takedown_applied_at timestamptz null;
alter table public.dmca_notices add column if not exists restoration_at timestamptz null;
alter table public.dmca_notices add column if not exists reviewer_user_id uuid null references auth.users(id) on delete set null;

create table if not exists public.copyright_notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_user_id uuid not null references auth.users(id) on delete cascade,
  notification_type text not null,
  content_type text not null default '',
  content_id uuid null,
  claim_id uuid null references public.copyright_claims(id) on delete set null,
  dmca_notice_id uuid null references public.dmca_notices(id) on delete set null,
  title text not null default '',
  body text not null default '',
  redacted_public boolean not null default true,
  read_at timestamptz null,
  created_at timestamptz not null default now()
);

create index if not exists copyright_notifications_recipient_idx
  on public.copyright_notifications (recipient_user_id, created_at desc);

create table if not exists public.repeat_infringer_violations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('dmca_notice', 'copyright_claim', 'admin_review')),
  source_id uuid not null,
  status text not null default 'confirmed'
    check (status in ('confirmed', 'disputed', 'reversed')),
  confirmed_at timestamptz not null default now(),
  reversed_at timestamptz null,
  note text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.repeat_infringer_actions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action_type text not null check (action_type in ('warning', 'upload_restriction', 'suspension', 'termination', 'appeal_granted')),
  violation_id uuid null references public.repeat_infringer_violations(id) on delete set null,
  active boolean not null default true,
  expires_at timestamptz null,
  actor_user_id uuid null references auth.users(id) on delete set null,
  note text not null default '',
  created_at timestamptz not null default now()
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
    and coalesce(m.copyright_review_status, '') not in ('blocked', 'expired')
    and (
      m.mixtape_kind = 'artist_multitrack'
      or (
        m.mixtape_kind = 'dj_continuous'
        and m.copyright_review_status = 'cleared'
        and m.allow_public_streaming = true
        and coalesce(m.rights_basis_code, '') <> ''
        and coalesce(m.rights_basis_code, '') not in ('revoked', 'expired')
      )
    );
$$;

alter table public.dmca_notice_events enable row level security;
alter table public.copyright_notifications enable row level security;
alter table public.repeat_infringer_violations enable row level security;
alter table public.repeat_infringer_actions enable row level security;

drop policy if exists dmca_notice_events_admin on public.dmca_notice_events;
create policy dmca_notice_events_admin on public.dmca_notice_events for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists copyright_notifications_recipient on public.copyright_notifications;
create policy copyright_notifications_recipient on public.copyright_notifications for select to authenticated
using (recipient_user_id = auth.uid() or public.is_platform_admin());

drop policy if exists copyright_notifications_admin on public.copyright_notifications;
create policy copyright_notifications_admin on public.copyright_notifications for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists repeat_infringer_admin on public.repeat_infringer_violations;
create policy repeat_infringer_admin on public.repeat_infringer_violations for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists repeat_infringer_self_read on public.repeat_infringer_violations;
create policy repeat_infringer_self_read on public.repeat_infringer_violations for select to authenticated
using (user_id = auth.uid());

drop policy if exists repeat_infringer_actions_admin on public.repeat_infringer_actions;
create policy repeat_infringer_actions_admin on public.repeat_infringer_actions for all to authenticated
using (public.is_platform_admin()) with check (public.is_platform_admin());

drop policy if exists repeat_infringer_actions_self on public.repeat_infringer_actions;
create policy repeat_infringer_actions_self on public.repeat_infringer_actions for select to authenticated
using (user_id = auth.uid());

notify pgrst, 'reload schema';