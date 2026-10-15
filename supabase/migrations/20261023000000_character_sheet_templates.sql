insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('character-sheet-templates', 'character-sheet-templates', false, 2097152, array['application/pdf'])
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "approved character templates readable by signed-in table members"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'character-sheet-templates'
    and auth.uid() is not null
    and name in (
      'TOR_Dwarf_Character_Sheet_fillable.pdf',
      'TOR_Elf_Character_Sheet_fillable.pdf',
      'TOR_Hobbit_Character_Sheet_fillable.pdf',
      'TOR_Men_Character_Sheet_fillable.pdf'
    )
  );
