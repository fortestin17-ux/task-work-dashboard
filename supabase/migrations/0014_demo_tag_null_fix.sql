-- 0014: Demo tag null handling

create or replace function private.assert_demo_tag_unchanged(
  p_workspace uuid, p_old_demo boolean, p_new_demo boolean
) returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(p_old_demo, false) = coalesce(p_new_demo, false) then
    return;
  end if;
  if not private.has_role(p_workspace, array['admin']::public.member_role[]) then
    raise exception 'permission denied: only an admin can change a record''s demo flag' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.assert_demo_tag_unchanged(uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function private.assert_demo_tag_unchanged(uuid, boolean, boolean) to authenticated;
