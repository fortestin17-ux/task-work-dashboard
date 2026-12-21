-- 0011: Client-side error log

create table if not exists public.client_errors (
  id          bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  app_key     text not null references public.apps (app_key) on delete cascade,
  at          timestamptz not null default now(),
  actor_id    uuid default auth.uid() references auth.users (id) on delete set null,
  actor_email text,
  kind        text not null check (kind in ('error', 'unhandledrejection', 'manual')),
  message     text not null check (length(message) between 1 and 2000),
  stack       text check (stack is null or length(stack) <= 8000),
  url         text check (url is null or length(url) <= 500),
  user_agent  text check (user_agent is null or length(user_agent) <= 300),
  context     jsonb
);
create index if not exists client_errors_ws_idx on public.client_errors (workspace_id, app_key, at desc);

alter table public.client_errors enable row level security;

-- Same shape as audit_log: any active member reports as themselves; admins/managers read.
drop policy if exists client_errors_insert on public.client_errors;
create policy client_errors_insert on public.client_errors
  for insert to authenticated
  with check (private.is_member(workspace_id) and actor_id = (select auth.uid()));

drop policy if exists client_errors_select on public.client_errors;
create policy client_errors_select on public.client_errors
  for select to authenticated
  using (private.has_role(workspace_id, array['admin', 'manager']::public.member_role[]));

drop policy if exists client_errors_delete on public.client_errors;
create policy client_errors_delete on public.client_errors
  for delete to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]));

revoke all on public.client_errors from anon, authenticated;
grant select, insert, delete on public.client_errors to authenticated;

-- -----------------------------------------------------------------------------
-- Retention: nightly cleanup of anything older than 90 days, so this table
-- doesn't grow unbounded the way a real APM service's own retention would
-- normally bound it for you. Reuses the pg_cron extension already enabled by
-- 20261008000000_demo_workspace_mode.sql.
-- -----------------------------------------------------------------------------
create or replace function private.client_errors_prune()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.client_errors where at < now() - interval '90 days';
$$;

revoke all on function private.client_errors_prune() from public, anon, authenticated;

create extension if not exists pg_cron with schema extensions;

select cron.unschedule(jobid) from cron.job where jobname = 'client_errors_prune';

select cron.schedule(
  'client_errors_prune',
  '0 4 * * *',
  $$select private.client_errors_prune();$$
);
