-- 0004: Private storage bucket for attachments

insert into storage.buckets (id, name, public)
values ('work-files', 'work-files', false)
on conflict (id) do nothing;

drop policy if exists work_files_select on storage.objects;
create policy work_files_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'work-files'
    and private.can(
      (storage.foldername(name))[1]::uuid,
      (storage.foldername(name))[2],
      (storage.foldername(name))[3],
      'read'
    )
  );

drop policy if exists work_files_insert on storage.objects;
create policy work_files_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'work-files'
    and private.can(
      (storage.foldername(name))[1]::uuid,
      (storage.foldername(name))[2],
      (storage.foldername(name))[3],
      'create'
    )
  );

drop policy if exists work_files_delete on storage.objects;
create policy work_files_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'work-files'
    and private.can(
      (storage.foldername(name))[1]::uuid,
      (storage.foldername(name))[2],
      (storage.foldername(name))[3],
      'delete'
    )
  );
