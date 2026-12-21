-- 0009: Idea box module

insert into public.app_modules (app_key, module, perm_module)
values ('work', 'ideas', 'tasks')
on conflict (app_key, module) do update set perm_module = excluded.perm_module;
