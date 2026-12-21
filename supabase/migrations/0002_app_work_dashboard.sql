-- 0002: Register the task dashboard app and its modules

insert into public.apps (app_key, name)
values ('work', 'Work Dashboard')
on conflict (app_key) do update set name = excluded.name;

insert into public.app_modules (app_key, module, perm_module) values
  ('work', 'planner',   'calendar'),
  ('work', 'notes',     'calendar'),
  ('work', 'timetable', 'timetable'),
  ('work', 'tasks',     'tasks'),
  ('work', 'daily',     'daily'),
  ('work', 'assigns',   'assign'),
  ('work', 'reports',   'perf')
on conflict (app_key, module) do update set perm_module = excluded.perm_module;
