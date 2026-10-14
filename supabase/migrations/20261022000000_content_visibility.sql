create table private.map_visibility (
  id text primary key check (id ~ '^[a-z0-9-]+$'),
  visibility text not null check (visibility in ('player', 'loremaster'))
);

alter table private.map_visibility enable row level security;
revoke all on table private.map_visibility from public, anon, authenticated;

insert into private.map_visibility (id, visibility) values
  ('eriador', 'player'),
  ('the-shire', 'player'),
  ('middle-earth', 'player'),
  ('landmarks', 'loremaster'),
  ('landmarks-merp', 'loremaster'),
  ('core-loremaster', 'loremaster'),
  ('core-sketch', 'loremaster'),
  ('moria', 'loremaster'),
  ('three-rings-loremaster', 'loremaster'),
  ('white-wizard', 'player'),
  ('white-wizard-loremaster', 'loremaster'),
  ('ruins-endpaper', 'loremaster'),
  ('ruins-loremaster', 'loremaster'),
  ('lone-lands-loremaster', 'loremaster'),
  ('isle-of-the-mother', 'loremaster'),
  ('ruined-tower', 'loremaster'),
  ('amon-guruthos', 'loremaster'),
  ('shire-hobbit-tales', 'player'),
  ('shire-line', 'player'),
  ('westfarthing', 'player'),
  ('eastfarthing', 'player');

create function private.can_read_map(object_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.map_visibility as map
    join auth.users as actor on actor.id = (select auth.uid())
    where (object_name = map.id || '.webp' or object_name = map.id || '-preview.webp')
      and (map.visibility = 'player' or actor.raw_app_meta_data->>'account_role' = 'loremaster')
  );
$$;

revoke all on function private.can_read_map(text) from public, anon, authenticated;
grant execute on function private.can_read_map(text) to authenticated;

drop policy "maps readable by signed-in users" on storage.objects;
create policy "maps readable by content role"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'maps' and private.can_read_map(name));