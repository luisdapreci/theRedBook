update public.activities
  set data = jsonb_set(data, '{instanceId}', to_jsonb(gen_random_uuid()))
  where not (data ? 'instanceId');

create table public.campaign_action_receipts (
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  request_id uuid not null,
  actor_id uuid not null references auth.users(id) on delete cascade,
  intent jsonb not null check (jsonb_typeof(intent) = 'object' and pg_column_size(intent) < 30000),
  response jsonb not null check (jsonb_typeof(response) = 'object' and pg_column_size(response) < 60000),
  created_at timestamptz not null default now(),
  primary key (campaign_id, request_id)
);

alter table public.campaign_action_receipts enable row level security;
revoke all on public.campaign_action_receipts from anon, authenticated;
grant select on public.campaign_action_receipts to authenticated;
create policy "receipts_read_loremaster" on public.campaign_action_receipts
  for select to authenticated
  using (actor_id = (select auth.uid()) and private.is_campaign_loremaster(campaign_id));

create function public.commit_campaign_action(cid uuid, request_key uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  campaign public.campaigns%rowtype;
  receipt public.campaign_action_receipts%rowtype;
  roster jsonb;
  submitted jsonb;
  hero jsonb;
  hero_version timestamptz;
  activity_version timestamptz;
  result jsonb := '{"ok":true}'::jsonb;
begin
  if actor is null or not private.is_campaign_loremaster(cid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if request_key is null or jsonb_typeof(payload) is distinct from 'object'
     or jsonb_typeof(payload->'intent') is distinct from 'object' then
    raise exception 'invalid request' using errcode = '22023';
  end if;

  select * into campaign from public.campaigns where id = cid for update;
  if not found then
    raise exception 'campaign unavailable' using errcode = '42501';
  end if;
  perform 1 from public.campaign_members where campaign_id = cid order by user_id for share;
  if not private.is_campaign_loremaster(cid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  select * into receipt from public.campaign_action_receipts
    where campaign_id = cid and request_id = request_key;
  if found then
    if receipt.actor_id <> actor or receipt.intent is distinct from payload->'intent' then
      raise exception 'request key already used' using errcode = '22023';
    end if;
    return receipt.response;
  end if;

  if campaign.updated_at is distinct from (payload->>'campaignUpdatedAt')::timestamptz then
    raise exception 'campaign changed' using errcode = '40001';
  end if;
  if jsonb_typeof(payload->'heroes') is distinct from 'array' then
    raise exception 'invalid heroes' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(distinct character_id order by character_id), '[]'::jsonb)
    into roster from public.campaign_members where campaign_id = cid and character_id is not null;
  select coalesce(jsonb_agg((entry->>'id')::uuid order by (entry->>'id')::uuid), '[]'::jsonb)
    into submitted from jsonb_array_elements(payload->'heroes') entry;
  if roster is distinct from submitted then
    raise exception 'company changed' using errcode = '40001';
  end if;

  for hero in select entry from jsonb_array_elements(payload->'heroes') entry order by (entry->>'id')::uuid loop
    select updated_at into hero_version from public.characters where id = (hero->>'id')::uuid for update;
    if not found or hero_version is distinct from (hero->>'updatedAt')::timestamptz then
      raise exception 'character changed' using errcode = '40001';
    end if;
    if jsonb_typeof(hero->'data') is distinct from 'object' then
      raise exception 'invalid character' using errcode = '22023';
    end if;
  end loop;

  if payload ? 'activity' then
    if jsonb_typeof(payload->'activity') is distinct from 'object'
       or coalesce(payload->'activity'->>'kind', '') not in ('journey', 'council', 'endeavour') then
      raise exception 'invalid activity' using errcode = '22023';
    end if;
    select updated_at into activity_version from public.activities
      where campaign_id = cid and kind = payload->'activity'->>'kind' for update;
    if not found or activity_version is distinct from (payload->'activity'->>'updatedAt')::timestamptz then
      raise exception 'activity changed' using errcode = '40001';
    end if;
    if coalesce((payload->'activity'->>'delete')::boolean, false) then
      delete from public.activities where campaign_id = cid and kind = payload->'activity'->>'kind';
    else
      if jsonb_typeof(payload->'activity'->'data') is distinct from 'object' then
        raise exception 'invalid activity state' using errcode = '22023';
      end if;
      update public.activities set data = payload->'activity'->'data'
        where campaign_id = cid and kind = payload->'activity'->>'kind';
      result := result || jsonb_build_object('activity', payload->'activity'->'data', 'activityKind', payload->'activity'->>'kind');
    end if;
  end if;

  for hero in select entry from jsonb_array_elements(payload->'heroes') entry order by (entry->>'id')::uuid loop
    update public.characters set data = hero->'data' where id = (hero->>'id')::uuid;
  end loop;
  if payload ? 'state' then
    if jsonb_typeof(payload->'state') is distinct from 'object' then
      raise exception 'invalid campaign state' using errcode = '22023';
    end if;
    update public.campaigns set state = payload->'state' where id = cid;
    result := result || jsonb_build_object('state', payload->'state');
  end if;
  insert into public.campaign_action_receipts(campaign_id, request_id, actor_id, intent, response)
    values (cid, request_key, actor, payload->'intent', result);
  return result;
end;
$$;

revoke execute on function public.commit_campaign_action(uuid, uuid, jsonb) from public, anon;
grant execute on function public.commit_campaign_action(uuid, uuid, jsonb) to authenticated;
