-- 0003: Task performance scores (admin/manager only)

create table if not exists public.task_scores (
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  app_key        text not null references public.apps (app_key) on delete cascade,
  task_id        text not null check (length(task_id) between 1 and 200),
  score          smallint not null check (score between 0 and 10),
  comment        text not null default '' check (length(comment) <= 4000),
  scored_by      uuid references auth.users (id) on delete set null,
  scored_by_name text not null default '' check (length(scored_by_name) <= 200),
  scored_at      timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  primary key (workspace_id, app_key, task_id)
);

create index if not exists task_scores_delta_idx
  on public.task_scores (workspace_id, app_key, updated_at);

alter table public.task_scores enable row level security;

-- -----------------------------------------------------------------------------
-- RLS — admins and managers only, for every operation. An employee's select
-- returns zero rows, so the score never reaches their client at all.
-- -----------------------------------------------------------------------------
drop policy if exists task_scores_select on public.task_scores;
create policy task_scores_select on public.task_scores
  for select to authenticated
  using (private.has_role(workspace_id, array['admin', 'manager']::public.member_role[]));

drop policy if exists task_scores_insert on public.task_scores;
create policy task_scores_insert on public.task_scores
  for insert to authenticated
  with check (
    private.has_role(workspace_id, array['admin', 'manager']::public.member_role[])
    and scored_by = (select auth.uid())
  );

drop policy if exists task_scores_update on public.task_scores;
create policy task_scores_update on public.task_scores
  for update to authenticated
  using (private.has_role(workspace_id, array['admin', 'manager']::public.member_role[]))
  with check (
    private.has_role(workspace_id, array['admin', 'manager']::public.member_role[])
    and scored_by = (select auth.uid())
  );

drop policy if exists task_scores_delete on public.task_scores;
create policy task_scores_delete on public.task_scores
  for delete to authenticated
  using (private.has_role(workspace_id, array['admin', 'manager']::public.member_role[]));

-- Least privilege first (Supabase grants ALL to anon/authenticated by default).
revoke all on public.task_scores from anon, authenticated;
grant select, insert, update, delete on public.task_scores to authenticated;

-- updated_at is maintained server-side so a client cannot backdate a row.
create or replace function private.task_scores_touch()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists task_scores_touch on public.task_scores;
create trigger task_scores_touch
  before insert or update on public.task_scores
  for each row execute function private.task_scores_touch();

-- -----------------------------------------------------------------------------
-- Backfill — move any score already written into the task document (v3.4-0
-- shipped them there) into the new table, then remove them from the document.
-- -----------------------------------------------------------------------------
insert into public.task_scores
  (workspace_id, app_key, task_id, score, comment, scored_by_name, scored_at, updated_at)
select r.workspace_id,
       r.app_key,
       r.id,
       greatest(0, least(10, round((r.data ->> 'stage5Score')::numeric)))::smallint,
       coalesce(r.data ->> 'stage5Comment', ''),
       left(coalesce(r.data ->> 'stage5By', ''), 200),
       coalesce((r.data ->> 'stage5At')::timestamptz, now()),
       now()
  from public.records r
 where r.module = 'tasks'
   and jsonb_typeof(r.data -> 'stage5Score') = 'number'
on conflict (workspace_id, app_key, task_id) do nothing;

update public.records r
   set data = r.data - 'stage5Score' - 'stage5Comment' - 'stage5By' - 'stage5At',
       rev = r.rev + 1,
       updated_at = now()
 where r.module = 'tasks'
   and r.data ?| array['stage5Score', 'stage5Comment', 'stage5By', 'stage5At'];

-- -----------------------------------------------------------------------------
-- Realtime: a second administrator's score appears without a refresh. RLS is
-- enforced per subscriber, so employees receive nothing from this table.
-- -----------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime'
                      and schemaname = 'public' and tablename = 'task_scores') then
      execute 'alter publication supabase_realtime add table public.task_scores';
    end if;
  end if;
end $$;
