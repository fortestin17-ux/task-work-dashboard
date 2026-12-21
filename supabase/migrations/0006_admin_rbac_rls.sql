-- 0006: Role-based access policies for member management

drop trigger if exists member_app_access_guard_star on public.member_app_access;
drop trigger if exists workspace_members_strip_star  on public.workspace_members;
drop function if exists private.guard_star_grants()   cascade;
drop function if exists private.strip_star_on_demote() cascade;

-- -----------------------------------------------------------------------------
-- 2) Drop every existing policy on the two RBAC tables (clears any drift).
-- -----------------------------------------------------------------------------
do $$
declare
  v_pol record;
begin
  for v_pol in
    select schemaname, tablename, policyname
      from pg_policies
     where schemaname = 'public'
       and tablename in ('workspace_members', 'member_app_access')
  loop
    execute format('drop policy if exists %I on %I.%I',
                   v_pol.policyname, v_pol.schemaname, v_pol.tablename);
  end loop;
end $$;

alter table public.workspace_members enable row level security;
alter table public.member_app_access enable row level security;

-- -----------------------------------------------------------------------------
-- 3) Canonical policies.
--    Read: any active member of the workspace.
--    Write: any ACTIVE ADMIN of the same workspace, full INSERT/UPDATE/DELETE.
-- -----------------------------------------------------------------------------

-- workspace_members
create policy members_select on public.workspace_members
  for select to authenticated
  using (private.is_member(workspace_id));

create policy members_insert_admin on public.workspace_members
  for insert to authenticated
  with check (private.has_role(workspace_id, array['admin']::public.member_role[]));

create policy members_update_admin on public.workspace_members
  for update to authenticated
  using      (private.has_role(workspace_id, array['admin']::public.member_role[]))
  with check (private.has_role(workspace_id, array['admin']::public.member_role[]));

create policy members_delete_admin on public.workspace_members
  for delete to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]));

-- member_app_access
create policy access_select on public.member_app_access
  for select to authenticated
  using (private.is_member(workspace_id));

create policy access_insert_admin on public.member_app_access
  for insert to authenticated
  with check (private.has_role(workspace_id, array['admin']::public.member_role[]));

create policy access_update_admin on public.member_app_access
  for update to authenticated
  using      (private.has_role(workspace_id, array['admin']::public.member_role[]))
  with check (private.has_role(workspace_id, array['admin']::public.member_role[]));

create policy access_delete_admin on public.member_app_access
  for delete to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]));

-- -----------------------------------------------------------------------------
-- 4) Table privileges. RLS still gates every row; these only open the verbs.
--    The old build granted UPDATE on three columns only, which made a role change
--    that also touched `active` fail before RLS was even consulted.
-- -----------------------------------------------------------------------------
revoke all on public.workspace_members, public.member_app_access from anon, authenticated;
grant select, insert, update, delete on public.workspace_members to authenticated;
grant select, insert, update, delete on public.member_app_access to authenticated;

-- -----------------------------------------------------------------------------
-- 5) private.can() — restore the documented semantics: admin → everything,
--    grants '*' → everything, otherwise explicit per-module grants.
--    (A prior out-of-band change made '*' deny for non-admins, which silently
--    stripped access from accounts that legitimately hold '*'.)
-- -----------------------------------------------------------------------------
create or replace function private.can(p_workspace uuid, p_app text, p_module text, p_action text)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role   public.member_role;
  v_grants jsonb;
  v_perm   text;
  v_list   jsonb;
begin
  if p_action not in ('read', 'create', 'update', 'delete') then
    return false;
  end if;

  v_role := private.member_role(p_workspace);
  if v_role is null then
    return false;
  end if;
  if v_role = 'admin' then
    return true;
  end if;

  select a.grants into v_grants
    from public.member_app_access a
   where a.workspace_id = p_workspace
     and a.user_id = (select auth.uid())
     and a.app_key = p_app;
  if v_grants is null then
    return false;
  end if;
  if v_grants = '"*"'::jsonb then
    return true;
  end if;

  v_perm := coalesce(
    (select am.perm_module from public.app_modules am
      where am.app_key = p_app and am.module = p_module),
    p_module);
  v_list := v_grants -> v_perm;
  if v_list is null or jsonb_typeof(v_list) <> 'array' then
    return false;
  end if;
  if p_action = 'read' then
    return jsonb_array_length(v_list) > 0;
  end if;
  return v_list ? p_action;
end;
$$;
