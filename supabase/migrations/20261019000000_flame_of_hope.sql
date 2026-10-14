create function public.commit_flame_of_hope(cid uuid, request_key uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  attacker uuid;
  weapon_ref text;
  attacker_data jsonb;
  hero jsonb;
  current_hero public.characters%rowtype;
  clean_heroes jsonb := '[]'::jsonb;
  healing int;
  before_endurance int;
  after_endurance int;
  result jsonb;
begin
  if actor is null or not private.is_campaign_member(cid) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  perform 1 from public.campaigns where id = cid for update;
  perform 1 from public.campaign_members where campaign_id = cid order by user_id for share;
  if exists (select 1 from public.campaign_action_receipts where campaign_id = cid and request_id = request_key) then
    return public.commit_combat_action(cid, request_key, payload);
  end if;
  if payload->'intent'->>'type' is distinct from 'heroAttack'
    or payload->'log'->'roll'->'result'->>'passed' is distinct from 'true'
    or jsonb_typeof(payload->'log'->'roll'->'result'->'successDice') is distinct from 'array' then
    raise exception 'invalid recovery trigger' using errcode = '22023';
  end if;
  attacker := (payload->'intent'->'attack'->>'characterId')::uuid;
  weapon_ref := payload->'intent'->'attack'->>'weaponId';
  if not exists (select 1 from public.campaign_members where campaign_id = cid and character_id = attacker) then
    raise exception 'invalid attacker' using errcode = '42501';
  end if;
  select data into attacker_data from public.characters where id = attacker;
  if not exists (
    select 1 from jsonb_array_elements(attacker_data->'magicalItems') item
    where item->>'kind' = 'famous' and item->>'slot' = 'weapon' and item->>'equipped' = 'true'
      and 'famous:' || (item->>'uid') = weapon_ref
      and exists (select 1 from jsonb_array_elements(item->'qualities') quality
        where quality->>'id' = 'flame-of-hope' and quality->>'active' = 'true')
  ) then raise exception 'missing Flame of Hope' using errcode = '42501'; end if;
  select 1 + count(*)::int into healing
    from jsonb_array_elements(payload->'log'->'roll'->'result'->'successDice') die where die = '6'::jsonb;
  if healing > 41 then raise exception 'invalid recovery' using errcode = '22023'; end if;

  for hero in select entry from jsonb_array_elements(payload->'heroes') entry order by (entry->>'id')::uuid loop
    select * into current_hero from public.characters where id = (hero->>'id')::uuid for update;
    if not found or current_hero.updated_at is distinct from (hero->>'updatedAt')::timestamptz then
      raise exception 'character changed' using errcode = '40001';
    end if;
    if current_hero.id <> attacker then
      before_endurance := (current_hero.data->'state'->>'endurance')::int;
      after_endurance := (hero->'data'->'state'->>'endurance')::int;
      if after_endurance is null or before_endurance is null or after_endurance < before_endurance
        or after_endurance > before_endurance + healing
        or (current_hero.data #- '{state,endurance}') is distinct from (hero->'data' #- '{state,endurance}') then
        raise exception 'invalid companion recovery' using errcode = '42501';
      end if;
      clean_heroes := clean_heroes || jsonb_build_array(jsonb_set(hero, '{data}', current_hero.data));
    else
      clean_heroes := clean_heroes || jsonb_build_array(hero);
    end if;
  end loop;
  result := public.commit_combat_action(cid, request_key, jsonb_set(payload, '{heroes}', clean_heroes));
  for hero in select entry from jsonb_array_elements(payload->'heroes') entry where (entry->>'id')::uuid <> attacker loop
    update public.characters set data = hero->'data' where id = (hero->>'id')::uuid and data is distinct from hero->'data';
  end loop;
  return result;
end;
$$;

revoke execute on function public.commit_flame_of_hope(uuid, uuid, jsonb) from public, anon;
grant execute on function public.commit_flame_of_hope(uuid, uuid, jsonb) to authenticated;
