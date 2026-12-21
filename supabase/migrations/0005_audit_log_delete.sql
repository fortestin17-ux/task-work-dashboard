-- 0005: Allow admins to clear audit log rows

drop policy if exists audit_delete on public.audit_log;
create policy audit_delete on public.audit_log
  for delete to authenticated
  using (private.has_role(workspace_id, array['admin']::public.member_role[]));

grant delete on public.audit_log to authenticated;
