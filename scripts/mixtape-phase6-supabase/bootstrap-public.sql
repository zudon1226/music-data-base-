-- Phase 6 public bootstrap atop Supabase-local auth (not Staging/Production).
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  account_type text not null default 'listener',
  is_admin boolean not null default false,
  display_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.founding_invites (
  id uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  intended_role text not null,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.founding_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  founding_role text not null,
  approval_status text not null default 'pending',
  joined_at timestamptz not null default now()
);

create table if not exists public.legal_acceptances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  policy_type text not null,
  policy_version text not null,
  accepted_at timestamptz not null default now(),
  unique (user_id, policy_type, policy_version)
);

create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.is_platform_admin(check_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where (p.id = check_user_id or p.user_id = check_user_id)
      and (p.is_admin = true or lower(p.account_type) = 'admin')
  );
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_platform_admin(auth.uid());
$$;

create or replace function public.can_upload_creator_content(check_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where (p.id = check_user_id or p.user_id = check_user_id)
      and lower(p.account_type) in ('artist','producer','artist_pro','creator_free','artist_pro','producer_pro','admin','founding_artist','founding_producer','dj','founding_dj','sound_system','founding_sound_system','podcaster','founding_podcaster')
  );
$$;

do $$ begin
  create role mixtape_rls_probe login password 'mixtape_disposable_rls_only' in role authenticated;
exception when duplicate_object then null;
end $$;
grant connect on database postgres to mixtape_rls_probe;