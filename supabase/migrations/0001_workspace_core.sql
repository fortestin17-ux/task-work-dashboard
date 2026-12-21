-- 0001: Workspace core: workspaces, members, apps, grants, settings, secrets, records, audit log, RLS

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Types
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'member_role' and n.nspname = 'public') then
    create type public.member_role as enum ('admin', 'manager', 'employee');
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table if not exists public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name        text not null check (length(name) between 1 and 200),
  created_at  timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  email         text not null,
  display_name  text not null default '',
  role          public.member_role not null default 'employee',
  emp_code      text check (emp_code is null or length(emp_code) between 1 and 40),
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index if not exists workspace_members_user_idx on public.workspace_members (user_id);
create unique index if not exists workspace_members_emp_code_uq
  on public.workspace_members (workspace_id, emp_code) where emp_code is not null;

create table if not exists public.apps (
  app_key  text primary key check (app_key ~ '^[a-z0-9][a-z0-9-]{1,62}$'),
  name     text not null
);

create table if not exists public.app_modules (
  app_key      text not null references public.apps (app_key) on delete cascade,
  module       text not null check (module ~ '^[a-z][a-z0-9_]{0,62}$'),
  perm_module  text not null check (perm_module ~ '^[a-z][a-z0-9_]{0,62}$'),
  primary key (app_key, module)
);

create table if not exists public.member_app_access (
  workspace_id  uuid not null,
  user_id       uuid not null,
  app_key       text not null references public.apps (app_key) on delete cascade,
  grants        jsonb not null default '{}'::jsonb
                check (jsonb_typeof(grants) = 'object' or grants = '"*"'::jsonb),
  menus         jsonb check (menus is null or jsonb_typeof(menus) = 'object'),
  updated_at    timestamptz not null default now(),
  primary key (workspace_id, user_id, app_key),
  foreign key (workspace_id, user_id)
    references public.workspace_members (workspace_id, user_id) on delete cascade
);

create table if not exists public.workspace_settings (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  app_key       text not null references public.apps (app_key) on delete cascade,
  data          jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  version       integer not null default 1,
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null,
  primary key (workspace_id, app_key)
);

create table if not exists public.workspace_secrets (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  app_key       text not null references public.apps (app_key) on delete cascade,
  data          jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  updated_at    timestamptz not null default now(),
  updated_by    uuid references auth.users (id) on delete set null,
  primary key (workspace_id, app_key)
);

create table if not exists public.records (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  app_key       text not null,
  module        text not null,
  id            text not null check (length(id) between 1 and 200),
  data          jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  rev           integer not null default 1,
  deleted       boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  created_by    uuid references auth.users (id) on delete set null,
  updated_by    uuid references auth.users (id) on delete set null,
  primary key (workspace_id, app_key, module, id),
  foreign key (app_key, module) references public.app_modules (app_key, module) on delete cascade
);
create index if not exists records_delta_idx
  on public.records (workspace_id, app_key, module, updated_at);

create table if not exists public.audit_log (
  id            bigint generated always as identity primary key,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  app_key       text not null references public.apps (app_key) on delete cascade,
  at            timestamptz not null default now(),
  actor_id      uuid default auth.uid() references auth.users (id) on delete set null,
  actor_email   text,
  actor_name    text,
  action        text not null check (length(action) between 1 and 60),
  module        text,
  target_id     text,
  label         text,
  before        jsonb,
  after         jsonb
);
create index if not exists audit_log_ws_idx on public.audit_log (workspace_id, app_key, at desc);

-- -----------------------------------------------------------------------------
-- Private helpers (not exposed through the Data API; used by RLS and RPCs)
-- -----------------------------------------------------------------------------
create or replace function private.member_role(p_workspace uuid)
returns public.member_role
language sql stable security definer set search_path = ''
as $$
  select m.role
    from public.workspace_members m
   where m.workspace_id = p_workspace
     and m.user_id = (select auth.uid())
     and m.active
$$;

create or replace function private.is_member(p_workspace uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.member_role(p_workspace) is not null
$$;

create or replace function private.has_role(p_workspace uuid, p_roles public.member_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(private.member_role(p_workspace) = any (p_roles), false)
$$;

-- Mirrors the dashboard's can(user, module, action):
--   admin → everything · grants "*" → everything
--   read  → any grant on the permission module · other actions → explicit grant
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

-- Timestamps in the same ISO-8601 shape JavaScript produces (…:ss.mmmZ), so the
-- dashboard can keep comparing createdAt/updatedAt as strings.
create or replace function private.iso(p_ts timestamptz)
returns text
language sql stable set search_path = ''
as $$
  select to_char(p_ts at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;

create or replace function private.record_json(p_row public.records)
returns jsonb
language sql stable set search_path = ''
as $$
  select p_row.data || jsonb_build_object(
    'id', p_row.id,
    'rev', p_row.rev,
    'createdAt', private.iso(p_row.created_at),
    'updatedAt', private.iso(p_row.updated_at))
$$;

create or replace function private.touch_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Lock-out protection: the last active admin of a workspace cannot be demoted,
-- disabled or removed (unless the whole workspace is being deleted).
create or replace function private.guard_last_admin()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'admin' and old.active
     and (tg_op = 'DELETE' or new.role <> 'admin' or not new.active) then
    if exists (select 1 from public.workspaces w where w.id = old.workspace_id)
       and not exists (
         select 1 from public.workspace_members m
          where m.workspace_id = old.workspace_id
            and m.user_id <> old.user_id
            and m.role = 'admin'
            and m.active) then
      raise exception 'last_admin: a workspace needs at least one active admin'
        using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
drop trigger if exists workspace_members_touch on public.workspace_members;
create trigger workspace_members_touch before update on public.workspace_members
  for each row execute function private.touch_updated_at();

drop trigger if exists member_app_access_touch on public.member_app_access;
create trigger member_app_access_touch before update on public.member_app_access
  for each row execute function private.touch_updated_at();

drop trigger if exists workspace_members_last_admin on public.workspace_members;
create trigger workspace_members_last_admin before update or delete on public.workspace_members
  for each row execute function private.guard_last_admin();

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.workspaces         enable row level security;
alter table public.workspace_members  enable row level security;
alter table public.apps               enable row level security;
alter table public.app_modules        enable row level security;
alter table public.member_app_access  enable row level security;
alter table public.workspace_settings enable row level security;
alter table public.workspace_secrets  enable row level security;
alter table public.records            enable row level security;
alter table public.audit_log          enable row level security;

-- workspaces: members see their own workspace
drop policy if exists workspaces_select on public.workspaces;
create policy workspaces_select on public.workspaces
  for select to authenticated
  using (private.is_member(id));

-- members: colleagues are visible; only admins edit profile/role/link fields.
-- Creating, disabling and deleting accounts goes through the admin-users Edge Function.
drop policy if exists members_select on public.workspace_members;
create policy members_select on public.workspace_members
  for select to authenticated
  using (private.is_member(workspace_id));

drop policy if exists members_update_admin on public.workspace_members;
create policy members_update_admin on public.workspace_members
  for update to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]))
  with check (private.has_role(workspace_id, array['admin']::public.member_role[]));

-- app registry: readable by any signed-in user
drop policy if exists apps_select on public.apps;
create policy apps_select on public.apps
  for select to authenticated using (true);

drop policy if exists app_modules_select on public.app_modules;
create policy app_modules_select on public.app_modules
  for select to authenticated using (true);

-- per-dashboard grants: visible to members, editable by admins
drop policy if exists access_select on public.member_app_access;
create policy access_select on public.member_app_access
  for select to authenticated
  using (private.is_member(workspace_id));

drop policy if exists access_insert_admin on public.member_app_access;
create policy access_insert_admin on public.member_app_access
  for insert to authenticated
  with check (private.has_role(workspace_id, array['admin']::public.member_role[]));

drop policy if exists access_update_admin on public.member_app_access;
create policy access_update_admin on public.member_app_access
  for update to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]))
  with check (private.has_role(workspace_id, array['admin']::public.member_role[]));

drop policy if exists access_delete_admin on public.member_app_access;
create policy access_delete_admin on public.member_app_access
  for delete to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]));

-- settings: every active member reads (this is what makes employee PCs see the
-- admin's configuration); writes only through settings_patch().
drop policy if exists settings_select on public.workspace_settings;
create policy settings_select on public.workspace_settings
  for select to authenticated
  using (private.is_member(workspace_id));

-- secrets: admins only. Employees never receive API tokens.
drop policy if exists secrets_select_admin on public.workspace_secrets;
create policy secrets_select_admin on public.workspace_secrets
  for select to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]));

-- records: module-level read permission; writes only through record_* RPCs
drop policy if exists records_select on public.records;
create policy records_select on public.records
  for select to authenticated
  using (private.can(workspace_id, app_key, module, 'read'));

-- audit: any member appends as themselves; admins/managers read
drop policy if exists audit_insert on public.audit_log;
create policy audit_insert on public.audit_log
  for insert to authenticated
  with check (private.is_member(workspace_id) and actor_id = (select auth.uid()));

drop policy if exists audit_select on public.audit_log;
create policy audit_select on public.audit_log
  for select to authenticated
  using (private.has_role(workspace_id, array['admin', 'manager']::public.member_role[]));

-- Table privileges (RLS still applies on top of these). Supabase grants ALL to anon and
-- authenticated on new public tables by default, so reset to least privilege first:
-- e.g. admins may edit display_name/role/emp_code of a member but never user_id or active.
revoke all on public.workspaces, public.workspace_members, public.apps, public.app_modules,
              public.member_app_access, public.workspace_settings, public.workspace_secrets,
              public.records, public.audit_log from anon, authenticated;
grant select on public.workspaces, public.apps, public.app_modules, public.workspace_settings,
                public.workspace_secrets, public.records to authenticated;
grant select, update (display_name, role, emp_code) on public.workspace_members to authenticated;
grant select, insert, update, delete on public.member_app_access to authenticated;
grant select, insert on public.audit_log to authenticated;

-- -----------------------------------------------------------------------------
-- RPCs — records (security definer + explicit permission checks)
-- -----------------------------------------------------------------------------

-- Upsert with optimistic locking. The client sends the rev it last saw; if the
-- server row has moved on, nothing is written and the server copy is returned.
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

  select * into v_cur
    from public.records r
   where r.workspace_id = p_workspace and r.app_key = p_app
     and r.module = p_module and r.id = v_id
   for update;

  if found and not v_cur.deleted then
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

  elsif found then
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

-- Tombstone delete so the removal reaches every other client through realtime/delta.
create or replace function public.record_delete(
  p_workspace uuid, p_app text, p_module text, p_id text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if not private.can(p_workspace, p_app, p_module, 'delete') then
    raise exception 'permission denied: %.delete', p_module using errcode = '42501';
  end if;

  update public.records r
     set deleted = true, rev = r.rev + 1, updated_at = now(), updated_by = v_uid
   where r.workspace_id = p_workspace and r.app_key = p_app
     and r.module = p_module and r.id = p_id and not r.deleted;

  return jsonb_build_object('status', 'ok', 'id', p_id, 'deletedAt', private.iso(now()));
end;
$$;

-- Admin bulk import (JSON backup restore / migration of pre-Supabase local data).
-- Overwrites without the rev check.
create or replace function public.records_import(
  p_workspace uuid, p_app text, p_module text, p_rows jsonb)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid   uuid := auth.uid();
  v_item  jsonb;
  v_id    text;
  v_count integer := 0;
begin
  if not private.has_role(p_workspace, array['admin']::public.member_role[]) then
    raise exception 'permission denied: admin only' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then
    raise exception 'rows must be a JSON array' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_rows) loop
    continue when jsonb_typeof(v_item) <> 'object';
    v_id := v_item ->> 'id';
    continue when v_id is null or length(v_id) = 0 or length(v_id) > 200;

    insert into public.records as r (workspace_id, app_key, module, id, data, created_by, updated_by)
    values (p_workspace, p_app, p_module, v_id,
            v_item - array['id', 'rev', 'createdAt', 'updatedAt', '_deleted'], v_uid, v_uid)
    on conflict (workspace_id, app_key, module, id) do update
      set data = excluded.data, rev = r.rev + 1, deleted = false,
          updated_at = now(), updated_by = v_uid;
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

create or replace function public.records_purge_demo(p_workspace uuid, p_app text)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.has_role(p_workspace, array['admin']::public.member_role[]) then
    raise exception 'permission denied: admin only' using errcode = '42501';
  end if;
  update public.records r
     set deleted = true, rev = r.rev + 1, updated_at = now(), updated_by = auth.uid()
   where r.workspace_id = p_workspace and r.app_key = p_app
     and not r.deleted and r.data -> 'demo' = 'true'::jsonb;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- "Full reset": tombstones every record and clears shared settings for this dashboard.
-- Accounts and secrets are kept. Tombstoned rows keep their data (recoverable in SQL).
create or replace function public.records_reset(p_workspace uuid, p_app text)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.has_role(p_workspace, array['admin']::public.member_role[]) then
    raise exception 'permission denied: admin only' using errcode = '42501';
  end if;
  update public.records r
     set deleted = true, rev = r.rev + 1, updated_at = now(), updated_by = auth.uid()
   where r.workspace_id = p_workspace and r.app_key = p_app and not r.deleted;
  get diagnostics v_count = row_count;

  delete from public.workspace_settings s
   where s.workspace_id = p_workspace and s.app_key = p_app;

  return v_count;
end;
$$;

-- -----------------------------------------------------------------------------
-- RPCs — settings & secrets (key-level merge so two admins editing different
-- settings at the same time do not overwrite each other)
-- -----------------------------------------------------------------------------
create or replace function public.settings_patch(
  p_workspace uuid, p_app text, p_set jsonb, p_unset text[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_data jsonb;
begin
  if not private.has_role(p_workspace, array['admin', 'manager']::public.member_role[]) then
    raise exception 'permission denied: settings are admin/manager only' using errcode = '42501';
  end if;
  if p_set is null or jsonb_typeof(p_set) <> 'object' then
    raise exception 'p_set must be a JSON object' using errcode = '22023';
  end if;

  insert into public.workspace_settings as s (workspace_id, app_key, data, updated_by)
  values (p_workspace, p_app, p_set - coalesce(p_unset, array[]::text[]), auth.uid())
  on conflict (workspace_id, app_key) do update
    set data = (s.data || p_set) - coalesce(p_unset, array[]::text[]),
        version = s.version + 1, updated_at = now(), updated_by = auth.uid()
  returning s.data into v_data;

  return v_data;
end;
$$;

create or replace function public.secrets_patch(
  p_workspace uuid, p_app text, p_set jsonb, p_unset text[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_data jsonb;
begin
  if not private.has_role(p_workspace, array['admin']::public.member_role[]) then
    raise exception 'permission denied: secrets are admin only' using errcode = '42501';
  end if;
  if p_set is null or jsonb_typeof(p_set) <> 'object' then
    raise exception 'p_set must be a JSON object' using errcode = '22023';
  end if;

  insert into public.workspace_secrets as s (workspace_id, app_key, data, updated_by)
  values (p_workspace, p_app, p_set - coalesce(p_unset, array[]::text[]), auth.uid())
  on conflict (workspace_id, app_key) do update
    set data = (s.data || p_set) - coalesce(p_unset, array[]::text[]),
        updated_at = now(), updated_by = auth.uid()
  returning s.data into v_data;

  return v_data;
end;
$$;

-- -----------------------------------------------------------------------------
-- Service-role-only helpers (Edge Function + one-time bootstrap)
-- -----------------------------------------------------------------------------
create or replace function public.admin_find_user_id(p_email text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select u.id from auth.users u where lower(u.email) = lower(trim(p_email)) limit 1
$$;

-- Creates (or reuses) a workspace and makes an existing Auth user its admin with
-- full access to one dashboard. Run once from the SQL editor — see supabase/bootstrap.sql.
create or replace function public.bootstrap_workspace(
  p_slug text, p_name text, p_admin_email text, p_app_key text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_ws   uuid;
  v_user uuid;
begin
  v_user := public.admin_find_user_id(p_admin_email);
  if v_user is null then
    raise exception 'No Supabase Auth user with email %. Create it first under Authentication → Users.', p_admin_email;
  end if;

  insert into public.workspaces (slug, name) values (p_slug, p_name)
  on conflict (slug) do update set name = excluded.name
  returning id into v_ws;

  insert into public.workspace_members (workspace_id, user_id, email, display_name, role, active)
  values (v_ws, v_user, lower(trim(p_admin_email)), split_part(p_admin_email, '@', 1), 'admin', true)
  on conflict (workspace_id, user_id) do update set role = 'admin', active = true;

  insert into public.member_app_access (workspace_id, user_id, app_key, grants)
  values (v_ws, v_user, p_app_key, '"*"'::jsonb)
  on conflict (workspace_id, user_id, app_key) do update set grants = '"*"'::jsonb;

  return v_ws;
end;
$$;

revoke all on function public.record_upsert(uuid, text, text, jsonb)            from public, anon;
revoke all on function public.record_delete(uuid, text, text, text)             from public, anon;
revoke all on function public.records_import(uuid, text, text, jsonb)           from public, anon;
revoke all on function public.records_purge_demo(uuid, text)                    from public, anon;
revoke all on function public.records_reset(uuid, text)                         from public, anon;
revoke all on function public.settings_patch(uuid, text, jsonb, text[])         from public, anon;
revoke all on function public.secrets_patch(uuid, text, jsonb, text[])          from public, anon;
revoke all on function public.admin_find_user_id(text)                          from public, anon, authenticated;
revoke all on function public.bootstrap_workspace(text, text, text, text)       from public, anon, authenticated;

grant execute on function public.record_upsert(uuid, text, text, jsonb)         to authenticated;
grant execute on function public.record_delete(uuid, text, text, text)          to authenticated;
grant execute on function public.records_import(uuid, text, text, jsonb)        to authenticated;
grant execute on function public.records_purge_demo(uuid, text)                 to authenticated;
grant execute on function public.records_reset(uuid, text)                      to authenticated;
grant execute on function public.settings_patch(uuid, text, jsonb, text[])      to authenticated;
grant execute on function public.secrets_patch(uuid, text, jsonb, text[])       to authenticated;
grant execute on function public.admin_find_user_id(text)                       to service_role;
grant execute on function public.bootstrap_workspace(text, text, text, text)    to service_role;

-- -----------------------------------------------------------------------------
-- Realtime: push changes to every connected PC (RLS is enforced per subscriber).
-- workspace_secrets is deliberately NOT published.
-- -----------------------------------------------------------------------------
do $$
declare
  v_table text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array array['records', 'workspace_settings', 'workspace_members', 'member_app_access'] loop
      if not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end $$;
