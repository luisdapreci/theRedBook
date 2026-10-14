update public.encounters set data = jsonb_set(data, '{instanceId}', to_jsonb(gen_random_uuid()))
  where not (data ? 'instanceId');

drop policy "receipts_read_loremaster" on public.campaign_action_receipts;
create policy "receipts_read_actor" on public.campaign_action_receipts for select to authenticated
  using (actor_id = (select auth.uid()) and private.is_campaign_member(campaign_id));

create function public.commit_combat_action(cid uuid, request_key uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_hero uuid;
  campaign public.campaigns%rowtype;
  encounter public.encounters%rowtype;
  receipt public.campaign_action_receipts%rowtype;
  hero jsonb;
  current_hero public.characters%rowtype;
  roster jsonb;
  submitted jsonb;
  next_pool int;
begin
  if actor is null or not private.is_campaign_member(cid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if request_key is null or jsonb_typeof(payload->'intent') is distinct from 'object'
    or jsonb_typeof(payload->'heroes') is distinct from 'array' then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  select * into campaign from public.campaigns where id = cid for update;
  if not found then raise exception 'campaign unavailable' using errcode = '42501'; end if;
  perform 1 from public.campaign_members where campaign_id = cid order by user_id for share;
  select role, character_id into actor_role, actor_hero from public.campaign_members
    where campaign_id = cid and user_id = actor;
  if actor_role is null then raise exception 'not allowed' using errcode = '42501'; end if;

  select * into receipt from public.campaign_action_receipts where campaign_id = cid and request_id = request_key;
  if found then
    if receipt.actor_id <> actor or receipt.intent is distinct from payload->'intent' then
      raise exception 'request key already used' using errcode = '22023';
    end if;
    return receipt.response;
  end if;
  if campaign.updated_at is distinct from (payload->>'campaignUpdatedAt')::timestamptz then
    raise exception 'campaign changed' using errcode = '40001';
  end if;
  select coalesce(jsonb_agg(distinct character_id order by character_id), '[]'::jsonb) into roster
    from public.campaign_members where campaign_id = cid and character_id is not null;
  select coalesce(jsonb_agg((entry->>'id')::uuid order by (entry->>'id')::uuid), '[]'::jsonb) into submitted
    from jsonb_array_elements(payload->'heroes') entry;
  if roster is distinct from submitted then raise exception 'company changed' using errcode = '40001'; end if;

  for hero in select entry from jsonb_array_elements(payload->'heroes') entry order by (entry->>'id')::uuid loop
    select * into current_hero from public.characters where id = (hero->>'id')::uuid for update;
    if not found or current_hero.updated_at is distinct from (hero->>'updatedAt')::timestamptz then
      raise exception 'character changed' using errcode = '40001';
    end if;
    if jsonb_typeof(hero->'data') is distinct from 'object' then raise exception 'invalid hero' using errcode = '22023'; end if;
    if actor_role <> 'loremaster' and current_hero.data is distinct from hero->'data'
      and current_hero.id is distinct from actor_hero then
      raise exception 'cannot change another hero' using errcode = '42501';
    end if;
  end loop;

  select * into encounter from public.encounters where campaign_id = cid for update;
  if not found or encounter.updated_at is distinct from (payload->'encounter'->>'updatedAt')::timestamptz
    or encounter.data->>'instanceId' is distinct from payload->'encounter'->>'instanceId' then
    raise exception 'encounter changed' using errcode = '40001';
  end if;
  if coalesce((payload->'encounter'->>'delete')::boolean, false) then
    if actor_role <> 'loremaster' then raise exception 'not allowed' using errcode = '42501'; end if;
    delete from public.encounters where campaign_id = cid;
  else
    if jsonb_typeof(payload->'encounter'->'data') is distinct from 'object'
      or payload->'encounter'->'data'->>'instanceId' is distinct from encounter.data->>'instanceId' then
      raise exception 'invalid encounter' using errcode = '22023';
    end if;
    if actor_role <> 'loremaster' and (payload->'encounter'->'data'->>'round')::int is distinct from (encounter.data->>'round')::int then
      raise exception 'cannot advance round' using errcode = '42501';
    end if;
    update public.encounters set data = payload->'encounter'->'data' where campaign_id = cid;
  end if;

  if payload ? 'state' then
    if jsonb_typeof(payload->'state') is distinct from 'object' then raise exception 'invalid state' using errcode = '22023'; end if;
    if actor_role <> 'loremaster' then
      next_pool := (payload->'state'->>'fellowship')::int;
      if next_pool is null or next_pool < 0 or next_pool > coalesce((campaign.state->>'fellowship')::int, 0)
        or (payload->'state' - 'fellowship') is distinct from (campaign.state - 'fellowship') then
        raise exception 'invalid Fellowship payment' using errcode = '42501';
      end if;
    end if;
    update public.campaigns set state = payload->'state' where id = cid;
  end if;
  for hero in select entry from jsonb_array_elements(payload->'heroes') entry order by (entry->>'id')::uuid loop
    update public.characters set data = hero->'data' where id = (hero->>'id')::uuid and data is distinct from hero->'data';
  end loop;
  if payload ? 'log' then
    if actor_role <> 'loremaster' and (payload->'log'->>'characterId')::uuid is distinct from actor_hero then
      raise exception 'invalid log author' using errcode = '42501';
    end if;
    insert into public.roll_log(campaign_id, user_id, character_id, label, roll)
      values (cid, actor, (payload->'log'->>'characterId')::uuid, payload->'log'->>'label', payload->'log'->'roll');
  elsif actor_role <> 'loremaster' then
    raise exception 'combat roll required' using errcode = '22023';
  end if;
  insert into public.campaign_action_receipts(campaign_id, request_id, actor_id, intent, response)
    values (cid, request_key, actor, payload->'intent', '{"ok":true}');
  return '{"ok":true}'::jsonb;
end;
$$;

revoke execute on function public.commit_combat_action(uuid, uuid, jsonb) from public, anon;
grant execute on function public.commit_combat_action(uuid, uuid, jsonb) to authenticated;
