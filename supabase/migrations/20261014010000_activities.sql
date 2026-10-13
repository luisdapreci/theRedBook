-- Live journeys, councils and skill endeavours: at most one of each per campaign.
create table public.activities (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  kind text not null check (kind in ('journey', 'council', 'endeavour')),
  data jsonb not null check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 30000),
  updated_at timestamptz not null default now(),
  primary key (campaign_id, kind)
);

create trigger activities_set_updated_at before update on public.activities
  for each row execute function public.set_updated_at();

alter table public.activities enable row level security;

create policy "activities_select_member" on public.activities
  for select to authenticated using (private.is_campaign_member(campaign_id));
create policy "activities_insert_loremaster" on public.activities
  for insert to authenticated with check (private.is_campaign_loremaster(campaign_id));
-- Players record their own rolls (Marching tests, event and council rolls).
create policy "activities_update_member" on public.activities
  for update to authenticated
  using (private.is_campaign_member(campaign_id))
  with check (private.is_campaign_member(campaign_id));
create policy "activities_delete_loremaster" on public.activities
  for delete to authenticated using (private.is_campaign_loremaster(campaign_id));

alter publication supabase_realtime add table public.activities;
