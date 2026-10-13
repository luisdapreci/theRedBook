-- One live combat encounter per campaign (Core Rulebook p. 94-103).
create table public.encounters (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 60000),
  updated_at timestamptz not null default now()
);

create trigger encounters_set_updated_at before update on public.encounters
  for each row execute function public.set_updated_at();

alter table public.encounters enable row level security;

create policy "encounters_select_member" on public.encounters
  for select to authenticated using (private.is_campaign_member(campaign_id));
create policy "encounters_insert_loremaster" on public.encounters
  for insert to authenticated with check (private.is_campaign_loremaster(campaign_id));
-- Players apply their own hits and combat tasks to the shared encounter.
create policy "encounters_update_member" on public.encounters
  for update to authenticated
  using (private.is_campaign_member(campaign_id))
  with check (private.is_campaign_member(campaign_id));
create policy "encounters_delete_loremaster" on public.encounters
  for delete to authenticated using (private.is_campaign_loremaster(campaign_id));

alter publication supabase_realtime add table public.encounters;
