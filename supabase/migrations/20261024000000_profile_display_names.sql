-- Keep account display names available to campaign members through profiles.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  account_name text;
begin
  account_name := coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), '')
  );
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(account_name, split_part(new.email, '@', 1)), 60))
  on conflict (id) do update
    set display_name = left(coalesce(account_name, public.profiles.display_name, split_part(new.email, '@', 1)), 60);
  return new;
end;
$$;

create trigger on_auth_user_display_name_updated
  after update of raw_user_meta_data on auth.users
  for each row
  when (old.raw_user_meta_data is distinct from new.raw_user_meta_data)
  execute function public.handle_new_user();

insert into public.profiles (id, display_name)
select id, left(coalesce(
  nullif(btrim(raw_user_meta_data ->> 'display_name'), ''),
  nullif(btrim(raw_user_meta_data ->> 'full_name'), ''),
  nullif(btrim(raw_user_meta_data ->> 'name'), ''),
  split_part(email, '@', 1)
), 60)
from auth.users
on conflict (id) do update
  set display_name = excluded.display_name
  where exists (
    select 1 from auth.users
    where auth.users.id = excluded.id
      and coalesce(
        nullif(btrim(raw_user_meta_data ->> 'display_name'), ''),
        nullif(btrim(raw_user_meta_data ->> 'full_name'), ''),
        nullif(btrim(raw_user_meta_data ->> 'name'), '')
      ) is not null
  );
