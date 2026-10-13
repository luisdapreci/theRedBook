-- Campaigns: a Loremaster (owner) plus players who join with a code.
create table public.campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  join_code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 8)),
  state jsonb not null default '{"fellowship":0,"fellowshipMax":0,"eyeAwareness":0,"year":2965,"season":"spring"}'
    check (jsonb_typeof(state) = 'object' and pg_column_size(state) < 20000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.campaign_members (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('loremaster', 'player')),
  character_id uuid references public.characters (id) on delete set null,
  joined_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

create index campaign_members_user_idx on public.campaign_members (user_id);
create index campaign_members_character_idx on public.campaign_members (character_id);

create table public.roll_log (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  character_id uuid references public.characters (id) on delete set null,
  label text not null check (char_length(label) <= 120),
  roll jsonb not null check (jsonb_typeof(roll) = 'object' and pg_column_size(roll) < 4000),
  created_at timestamptz not null default now()
);

create index roll_log_campaign_idx on public.roll_log (campaign_id, created_at desc);

-- Security-definer helpers avoid recursive RLS between the tables below.
create function public.is_campaign_member(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.campaign_members where campaign_id = cid and user_id = (select auth.uid()));
$$;

create function public.is_campaign_loremaster(cid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.campaign_members
    where campaign_id = cid and user_id = (select auth.uid()) and role = 'loremaster'
  );
$$;

create function public.shares_campaign_with(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.campaign_members a
    join public.campaign_members b on a.campaign_id = b.campaign_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
$$;

create function public.character_campaign_role(chid uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when bool_or(me.role = 'loremaster') then 'loremaster'
    when count(*) > 0 then 'member'
  end
  from public.campaign_members m
  join public.campaign_members me on me.campaign_id = m.campaign_id and me.user_id = (select auth.uid())
  where m.character_id = chid;
$$;

revoke execute on function public.is_campaign_member(uuid), public.is_campaign_loremaster(uuid),
  public.shares_campaign_with(uuid), public.character_campaign_role(uuid) from public, anon;
grant execute on function public.is_campaign_member(uuid), public.is_campaign_loremaster(uuid),
  public.shares_campaign_with(uuid), public.character_campaign_role(uuid) to authenticated;

-- The creator becomes the Loremaster.
create function public.add_campaign_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.campaign_members (campaign_id, user_id, role) values (new.id, new.owner_id, 'loremaster');
  return new;
end;
$$;

create trigger campaigns_add_owner after insert on public.campaigns
  for each row execute function public.add_campaign_owner();

create trigger campaigns_set_updated_at before update on public.campaigns
  for each row execute function public.set_updated_at();

create function public.join_campaign(code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cid uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;
  select id into cid from public.campaigns where join_code = upper(trim(code));
  if cid is null then
    return null;
  end if;
  insert into public.campaign_members (campaign_id, user_id, role)
  values (cid, (select auth.uid()), 'player')
  on conflict (campaign_id, user_id) do nothing;
  return cid;
end;
$$;

revoke execute on function public.join_campaign(text) from public, anon;
grant execute on function public.join_campaign(text) to authenticated;

-- RLS
alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;
alter table public.roll_log enable row level security;

create policy "campaigns_select_member" on public.campaigns
  for select to authenticated using (public.is_campaign_member(id));
create policy "campaigns_insert_owner" on public.campaigns
  for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "campaigns_update_loremaster" on public.campaigns
  for update to authenticated using (public.is_campaign_loremaster(id)) with check (public.is_campaign_loremaster(id));
create policy "campaigns_delete_owner" on public.campaigns
  for delete to authenticated using ((select auth.uid()) = owner_id);

create policy "members_select_member" on public.campaign_members
  for select to authenticated using (public.is_campaign_member(campaign_id));
create policy "members_update_own" on public.campaign_members
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (character_id is null or exists (
      select 1 from public.characters c where c.id = character_id and c.owner_id = (select auth.uid())
    ))
  );
create policy "members_delete_self_or_loremaster" on public.campaign_members
  for delete to authenticated
  using (((select auth.uid()) = user_id and role = 'player') or (role = 'player' and public.is_campaign_loremaster(campaign_id)));

-- Members may only change which character they bring, never their role.
revoke insert, update on public.campaign_members from authenticated;
grant update (character_id) on public.campaign_members to authenticated;

create policy "rolls_select_member" on public.roll_log
  for select to authenticated using (public.is_campaign_member(campaign_id));
create policy "rolls_insert_member" on public.roll_log
  for insert to authenticated
  with check ((select auth.uid()) = user_id and public.is_campaign_member(campaign_id));
create policy "rolls_delete_loremaster" on public.roll_log
  for delete to authenticated using (public.is_campaign_loremaster(campaign_id));

-- Characters brought to a campaign: visible to its members, editable by its Loremaster.
create policy "characters_select_campaign" on public.characters
  for select to authenticated using (public.character_campaign_role(id) is not null);
create policy "characters_update_loremaster" on public.characters
  for update to authenticated
  using (public.character_campaign_role(id) = 'loremaster')
  with check (public.character_campaign_role(id) = 'loremaster');

create policy "profiles_select_comembers" on public.profiles
  for select to authenticated using (public.shares_campaign_with(id));

alter publication supabase_realtime add table public.roll_log, public.campaigns, public.characters, public.campaign_members;
