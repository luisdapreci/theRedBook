create table public.characters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text generated always as (left(data ->> 'name', 60)) stored,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 200000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index characters_owner_idx on public.characters (owner_id);

alter table public.characters enable row level security;

-- Campaign sharing (Loremaster read access) is added with campaigns.
create policy "characters_select_own" on public.characters
  for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "characters_insert_own" on public.characters
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "characters_update_own" on public.characters
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "characters_delete_own" on public.characters
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

create trigger characters_set_updated_at
  before update on public.characters
  for each row execute function public.set_updated_at();
