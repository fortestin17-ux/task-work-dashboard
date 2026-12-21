-- One-time bootstrap: first workspace and first admin.
--
-- 1. Supabase > Authentication > Users > Add user > Create new user.
--    Enter the admin's email and a strong password, tick "Auto Confirm User".
-- 2. Replace the values below and run this file in the SQL Editor.
--
-- Other accounts are created in the app: Settings > Employee master > Add employee.

select public.bootstrap_workspace(
  'my-company',            -- workspace slug  (VITE_WORKSPACE_SLUG)
  'My Company',            -- workspace name
  'admin@example.com',     -- the admin email created in step 1
  'work'                   -- app key         (VITE_APP_KEY)
) as workspace_id;
