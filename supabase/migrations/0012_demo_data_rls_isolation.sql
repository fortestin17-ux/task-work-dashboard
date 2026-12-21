-- 0012: Enforce demo/live data isolation in row-level security

drop policy if exists records_select on public.records;
create policy records_select on public.records
  for select to authenticated
  using (
    private.can(workspace_id, app_key, module, 'read')
    and (
      (data -> 'demo') is distinct from 'true'::jsonb
      or private.has_role(workspace_id, array['admin']::public.member_role[])
    )
  );

-- -----------------------------------------------------------------------------
-- 2) WRITE: only an admin may set, clear, or otherwise change whether a
--    record carries the demo tag. An ordinary update that leaves the tag as
--    it was (true→true, false/absent→false/absent) is unaffected — this only
--    gates an actual change to the flag.
-- -----------------------------------------------------------------------------
create or replace function private.assert_demo_tag_unchanged(
  p_workspace uuid, p_old_demo boolean, p_new_demo boolean
) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_old_demo is not distinct from p_new_demo then
    return;
  end if;
  if not private.has_role(p_workspace, array['admin']::public.member_role[]) then
    raise exception 'permission denied: only an admin can change a record''s demo flag' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.assert_demo_tag_unchanged(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function private.assert_demo_tag_unchanged(uuid, boolean, boolean) to authenticated;

-- record_upsert, redefined to call the guard above. Unchanged otherwise from
-- 20260917000000_workspace_core.sql's version — diff is v_old_demo/v_new_demo
-- plus the `perform` call right after the row lookup.
--
-- NOTE: `found` is captured into v_exists immediately after the `select ...
-- for update`, and every later branch reads v_exists instead of `found` —
-- the `perform private.assert_demo_tag_unchanged(...)` call in between would
-- otherwise silently overwrite `found` (PL/pgSQL sets FOUND for any
-- `perform`'d function call), breaking the exists/not-exists branching that
-- follows.
create or replace function public.record_upsert(
  p_workspace uuid, p_app text, p_module text, p_record jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid      uuid := auth.uid();
  v_id       text;
  v_base_rev integer := 0;
  v_data     jsonb;
  v_cur      public.records%rowtype;
  v_row      public.records%rowtype;
  v_exists   boolean;
  v_old_demo boolean;
  v_new_demo boolean;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if p_record is null or jsonb_typeof(p_record) <> 'object' then
    raise exception 'record must be a JSON object' using errcode = '22023';
  end if;
  v_id := p_record ->> 'id';
  if v_id is null or length(v_id) = 0 then
    raise exception 'record id is required' using errcode = '22023';
  end if;
  if jsonb_typeof(p_record -> 'rev') = 'number' then
    v_base_rev := floor((p_record ->> 'rev')::numeric)::integer;
  end if;
  v_data := p_record - array['id', 'rev', 'createdAt', 'updatedAt', '_deleted'];
  v_new_demo := (v_data -> 'demo') = 'true'::jsonb;

  select * into v_cur
    from public.records r
   where r.workspace_id = p_workspace and r.app_key = p_app
     and r.module = p_module and r.id = v_id
   for update;
  v_exists := found;

  v_old_demo := v_exists and not v_cur.deleted and (v_cur.data -> 'demo') = 'true'::jsonb;
  perform private.assert_demo_tag_unchanged(p_workspace, v_old_demo, v_new_demo);

  if v_exists and not v_cur.deleted then
    if not private.can(p_workspace, p_app, p_module, 'update') then
      raise exception 'permission denied: %.update', p_module using errcode = '42501';
    end if;
    if v_base_rev > 0 and v_base_rev < v_cur.rev then
      return jsonb_build_object('status', 'conflict', 'record', private.record_json(v_cur));
    end if;
    update public.records r
       set data = v_data, rev = v_cur.rev + 1, updated_at = now(), updated_by = v_uid
     where r.workspace_id = p_workspace and r.app_key = p_app
       and r.module = p_module and r.id = v_id
    returning * into v_row;

  elsif v_exists then
    if not private.can(p_workspace, p_app, p_module, 'create') then
      raise exception 'permission denied: %.create', p_module using errcode = '42501';
    end if;
    update public.records r
       set data = v_data, rev = v_cur.rev + 1, deleted = false,
           created_at = now(), created_by = v_uid, updated_at = now(), updated_by = v_uid
     where r.workspace_id = p_workspace and r.app_key = p_app
       and r.module = p_module and r.id = v_id
    returning * into v_row;

  else
    if not private.can(p_workspace, p_app, p_module, 'create') then
      raise exception 'permission denied: %.create', p_module using errcode = '42501';
    end if;
    insert into public.records (workspace_id, app_key, module, id, data, created_by, updated_by)
    values (p_workspace, p_app, p_module, v_id, v_data, v_uid, v_uid)
    on conflict (workspace_id, app_key, module, id) do nothing
    returning * into v_row;

    if not found then
      -- Another client inserted the same id a moment ago: report it as a conflict.
      select * into v_cur
        from public.records r
       where r.workspace_id = p_workspace and r.app_key = p_app
         and r.module = p_module and r.id = v_id;
      return jsonb_build_object('status', 'conflict', 'record', private.record_json(v_cur));
    end if;
  end if;

  return jsonb_build_object('status', 'ok', 'record', private.record_json(v_row));
end;
$$;

revoke all on function public.record_upsert(uuid, text, text, jsonb) from public, anon;
grant execute on function public.record_upsert(uuid, text, text, jsonb) to authenticated;
