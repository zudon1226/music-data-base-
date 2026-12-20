-- Reconcile support_tickets authenticated access (idempotent).
-- Intent: match app model in app/api/support/tickets/route.ts — signed-in users insert/read/update
-- only rows with user_id = auth.uid(); platform admins retain full access via is_platform_admin();
-- anon has no table access; service_role unchanged.
-- Safe on Production if already correct (re-grants and policy replace are no-ops when aligned).

revoke all on table public.support_tickets from anon;
revoke all on table public.support_tickets from public;

grant select, insert, update on table public.support_tickets to authenticated;
grant all on table public.support_tickets to service_role;

alter table public.support_tickets enable row level security;

drop policy if exists "Users can create own support tickets" on public.support_tickets;
drop policy if exists "Users can read own support tickets or admins read all" on public.support_tickets;
drop policy if exists "Users can update own open tickets or admins update all" on public.support_tickets;
drop policy if exists "Admins can delete support tickets" on public.support_tickets;
drop policy if exists owners_insert on public.support_tickets;
drop policy if exists owners_read on public.support_tickets;
drop policy if exists owners_update on public.support_tickets;
drop policy if exists platform_admin_full_access on public.support_tickets;

create policy platform_admin_full_access
  on public.support_tickets
  for all
  to authenticated
  using (public.is_platform_admin())
  with check (public.is_platform_admin());

create policy owners_insert
  on public.support_tickets
  for insert
  to authenticated
  with check (user_id = auth.uid());

create policy owners_read
  on public.support_tickets
  for select
  to authenticated
  using (user_id = auth.uid());

create policy owners_update
  on public.support_tickets
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Sequence added in 202609131400 after grant-hardening migrations; users need USAGE for ticket_number trigger.
do $$
begin
  if to_regclass('public.support_ticket_number_seq') is not null then
    revoke all on sequence public.support_ticket_number_seq from anon, public;
    grant usage, select on sequence public.support_ticket_number_seq to authenticated;
    grant all on sequence public.support_ticket_number_seq to service_role;
  end if;
end
$$;