-- 0013: Manager menu management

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
  if p_action = 'read' or v_role = 'manager' then
    return jsonb_array_length(v_list) > 0;
  end if;
  return v_list ? p_action;
end;
$$;
