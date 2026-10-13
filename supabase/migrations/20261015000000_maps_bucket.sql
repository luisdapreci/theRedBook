-- Private bucket for the map images (rendered from the source PDFs); signed URLs only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('maps', 'maps', false, 10485760, array['image/webp'])
on conflict (id) do nothing;

-- Signups are disabled, so every authenticated user is an invited player.
create policy "maps readable by signed-in users"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'maps');
