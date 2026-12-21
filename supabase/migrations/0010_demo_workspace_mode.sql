-- 0010: Demo vs live workspace flag and scheduled demo reset

alter table public.workspaces
  add column if not exists is_demo boolean not null default false;

-- -----------------------------------------------------------------------------
-- Factor records_reset()'s actual work out of the RLS-facing RPC so the same
-- logic can run from a trusted, non-authenticated context (pg_cron) without
-- duplicating it or routing a system job through the admin-only role check,
-- which has no auth.uid() to check against when it isn't a user session.
-- -----------------------------------------------------------------------------
create or replace function private.reset_workspace_app(p_workspace uuid, p_app text, p_actor uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.records r
     set deleted = true, rev = r.rev + 1, updated_at = now(), updated_by = p_actor
   where r.workspace_id = p_workspace and r.app_key = p_app and not r.deleted;
  get diagnostics v_count = row_count;

  delete from public.workspace_settings s
   where s.workspace_id = p_workspace and s.app_key = p_app;

  return v_count;
end;
$$;

create or replace function public.records_reset(p_workspace uuid, p_app text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_workspace, array['admin']::public.member_role[]) then
    raise exception 'permission denied: admin only' using errcode = '42501';
  end if;
  return private.reset_workspace_app(p_workspace, p_app, (select auth.uid()));
end;
$$;

revoke all on function private.reset_workspace_app(uuid, text, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Nightly reset for every (workspace, app) pair that has data in a workspace
-- flagged is_demo. Scoped by the join, not by trusting a caller-supplied id —
-- this function takes no arguments, so it can only ever touch demo workspaces.
-- -----------------------------------------------------------------------------
create or replace function private.demo_workspaces_reset()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  for v_row in
    select distinct r.workspace_id, r.app_key
      from public.records r
      join public.workspaces w on w.id = r.workspace_id
     where w.is_demo
  loop
    perform private.reset_workspace_app(v_row.workspace_id, v_row.app_key, null);
  end loop;
end;
$$;

-- service_role / pg_cron only — never callable from the app with a user session.
revoke all on function private.demo_workspaces_reset() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Schedule: 03:00 UTC daily. Idempotent — safe to re-run this migration.
-- -----------------------------------------------------------------------------
create extension if not exists pg_cron with schema extensions;

select cron.unschedule(jobid) from cron.job where jobname = 'demo_workspaces_reset';

select cron.schedule(
  'demo_workspaces_reset',
  '0 3 * * *',
  $$select private.demo_workspaces_reset();$$
);
