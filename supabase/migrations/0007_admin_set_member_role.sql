-- 0007: Atomic role change with permission sync

create or replace function public.admin_set_member_role(
  p_workspace uuid,
  p_app       text,
  p_user      uuid,
  p_role      public.member_role,
  p_actor     uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor  uuid := coalesce(p_actor, (select auth.uid()));
  v_prev   public.member_role;
  v_active boolean;
  v_grants jsonb;
  v_others integer;
begin
  if v_actor is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- The actor must be an ACTIVE ADMIN of this workspace. Checked here as well as in
  -- the Edge Function so the function is safe even when called with the service key.
  if not exists (
    select 1 from public.workspace_members m
     where m.workspace_id = p_workspace
       and m.user_id      = v_actor
       and m.role         = 'admin'
       and m.active) then
    raise exception 'permission denied: admin only' using errcode = '42501';
  end if;

  -- The target must already belong to this workspace (never creates memberships).
  select m.role, m.active into v_prev, v_active
    from public.workspace_members m
   where m.workspace_id = p_workspace
     and m.user_id      = p_user
   for update;
  if not found then
    raise exception 'not a member of this workspace' using errcode = 'P0002';
  end if;

  -- Lock-out protection: the last active admin can never be demoted.
  if v_prev = 'admin' and p_role <> 'admin' and v_active then
    select count(*) into v_others
      from public.workspace_members m
     where m.workspace_id = p_workspace
       and m.role         = 'admin'
       and m.active
       and m.user_id     <> p_user;
    if v_others = 0 then
      raise exception 'last_admin: a workspace needs at least one active admin'
        using errcode = 'P0001';
    end if;
  end if;

  update public.workspace_members m
     set role = p_role, updated_at = now()
   where m.workspace_id = p_workspace
     and m.user_id      = p_user;

  -- Resolve the permission matrix for the NEW role.
  if p_role = 'admin' then
    v_grants := '"*"'::jsonb;
  else
    select s.data #> array['ROLE_GRANTS', p_role::text]
      into v_grants
      from public.workspace_settings s
     where s.workspace_id = p_workspace
       and s.app_key      = p_app;
    if v_grants is null or jsonb_typeof(v_grants) <> 'object' then
      v_grants := '{}'::jsonb;
    end if;
  end if;

  insert into public.member_app_access as a (workspace_id, user_id, app_key, grants)
  values (p_workspace, p_user, p_app, v_grants)
  on conflict (workspace_id, user_id, app_key) do update
     set grants = excluded.grants, updated_at = now();

  return jsonb_build_object('userId', p_user, 'role', p_role, 'grants', v_grants);
end;
$$;

revoke all on function public.admin_set_member_role(uuid, text, uuid, public.member_role, uuid)
  from public, anon;
grant execute on function public.admin_set_member_role(uuid, text, uuid, public.member_role, uuid)
  to authenticated, service_role;
