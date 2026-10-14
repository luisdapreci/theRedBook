-- Private bucket for hero portraits (the sheet's portrait box); signed URLs only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portraits', 'portraits', false, 524288, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

-- Signups are disabled, so every authenticated user is an invited player; the Company may see each other's portraits.
create policy "portraits readable by signed-in users"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'portraits');

-- Uploads and deletes only inside the user's own folder: <uid>/<character id>-<timestamp>.webp|jpg
create policy "portraits insert own folder"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'portraits' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "portraits delete own folder"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'portraits' and (storage.foldername(name))[1] = (select auth.uid())::text);
