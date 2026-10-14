create table public.roll_support (
  id uuid primary key,
  campaign_id uuid not null references public.campaigns(id) on delete cascade,
  supporter_id uuid not null references public.characters(id) on delete cascade,
  recipient_id uuid not null references public.characters(id) on delete cascade,
  skill text not null,
  recipient_skill text not null,
  granted_by uuid not null references auth.users(id) on delete cascade,
  encounter_id uuid,
  round integer,
  expires_at timestamptz not null default now() + interval '8 hours',
  used_by uuid,
  revoked boolean not null default false,
  check (supporter_id <> recipient_id)
);
alter table public.roll_support enable row level security;
revoke all on public.roll_support from public, anon, authenticated;
grant select on public.roll_support to authenticated;
create policy support_member_read on public.roll_support for select to authenticated
  using (private.is_campaign_member(campaign_id));
alter publication supabase_realtime add table public.roll_support;

create function public.grant_roll_support(cid uuid, request_key uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  supporter public.characters%rowtype;
  recipient public.characters%rowtype;
  existing public.roll_support%rowtype;
  combat jsonb;
  combat_id uuid;
  combat_round integer;
begin
  if actor is null or not private.is_campaign_member(cid) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform 1 from public.campaigns where id = cid for update;
  perform 1 from public.campaign_members where campaign_id = cid order by user_id for share;
  select * into supporter from public.characters where id = (payload->>'supporterId')::uuid;
  select * into recipient from public.characters where id = (payload->>'recipientId')::uuid;
  if supporter.id is null or recipient.id is null or supporter.id = recipient.id
    or not exists (select 1 from public.campaign_members where campaign_id = cid and character_id = supporter.id)
    or not exists (select 1 from public.campaign_members where campaign_id = cid and character_id = recipient.id)
    or (supporter.owner_id <> actor and not exists (select 1 from public.campaign_members where campaign_id = cid and user_id = actor and role = 'loremaster')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select * into existing from public.roll_support where id = request_key;
  if found then
    if existing.campaign_id <> cid or existing.granted_by <> actor or existing.supporter_id <> supporter.id or existing.recipient_id <> recipient.id
      or existing.skill is distinct from payload->>'skill' or existing.recipient_skill is distinct from payload->>'recipientSkill' then
      raise exception 'request key already used' using errcode = '22023';
    end if;
    return to_jsonb(existing);
  end if;
  if coalesce((supporter.data->'state'->>'hope')::int, 0) < 1 or coalesce((supporter.data->'skills'->>(payload->>'skill'))::int, 0) < 1
    or not coalesce(recipient.data->'skills' ? (payload->>'recipientSkill'), false)
    or coalesce((supporter.data->>'retired')::boolean, false) or coalesce((supporter.data->>'succumbed')::boolean, false)
    or coalesce((supporter.data->'state'->>'dying')::boolean, false) or coalesce((supporter.data->'state'->>'endurance')::int, 0) < 1
    or coalesce(supporter.data->'state'->'conditions', '[]'::jsonb) ?| array['daunted','unconscious'] then
    raise exception 'ineligible supporter' using errcode = '22023';
  end if;
  select data into combat from public.encounters where campaign_id = cid;
  if found and not coalesce(combat->'escaped' ? recipient.id::text, false) then
    if coalesce(combat->'escaped' ? supporter.id::text, false) then raise exception 'supporter left combat' using errcode = '22023'; end if;
    combat_id := (combat->>'instanceId')::uuid;
    combat_round := (combat->>'round')::int;
  end if;
  insert into public.roll_support(id, campaign_id, supporter_id, recipient_id, skill, recipient_skill, granted_by, encounter_id, round)
    values (request_key, cid, supporter.id, recipient.id, payload->>'skill', payload->>'recipientSkill', actor, combat_id, combat_round)
    returning * into existing;
  return to_jsonb(existing);
end;
$$;

create function public.revoke_roll_support(cid uuid, request_key uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_campaign_member(cid) then raise exception 'not allowed' using errcode = '42501'; end if;
  perform 1 from public.campaigns where id = cid for update;
  update public.roll_support offer set revoked = true where offer.id = request_key and offer.campaign_id = cid and offer.used_by is null
    and (exists (select 1 from public.characters where id = offer.supporter_id and owner_id = auth.uid())
      or exists (select 1 from public.campaign_members where campaign_id = cid and user_id = auth.uid() and role = 'loremaster'));
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  return '{"ok":true}'::jsonb;
end;
$$;
revoke execute on function public.grant_roll_support(uuid, uuid, jsonb), public.revoke_roll_support(uuid, uuid, jsonb) from public, anon;
grant execute on function public.grant_roll_support(uuid, uuid, jsonb), public.revoke_roll_support(uuid, uuid, jsonb) to authenticated;

create function public.commit_supported_roll(cid uuid, request_key uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  actor_role text;
  actor_hero uuid;
  campaign public.campaigns%rowtype;
  receipt public.campaign_action_receipts%rowtype;
  offer public.roll_support%rowtype;
  supporter public.characters%rowtype;
  recipient public.characters%rowtype;
  current_hero public.characters%rowtype;
  activity public.activities%rowtype;
  encounter_data jsonb;
  current_encounter uuid;
  current_round integer;
  hero jsonb;
  supporter_update jsonb;
  clean_heroes jsonb := '[]'::jsonb;
  roster jsonb;
  submitted jsonb;
  focus boolean;
  task_skill text;
  result jsonb;
begin
  if actor is null or not private.is_campaign_member(cid) then raise exception 'not allowed' using errcode = '42501'; end if;
  if request_key is null or jsonb_typeof(payload->'heroes') is distinct from 'array' or jsonb_typeof(payload->'intent') is distinct from 'object'
    or jsonb_typeof(payload->'log') is distinct from 'object' then raise exception 'invalid payload' using errcode = '22023'; end if;
  select * into campaign from public.campaigns where id = cid for update;
  perform 1 from public.campaign_members where campaign_id = cid order by user_id for share;
  select role, character_id into actor_role, actor_hero from public.campaign_members where campaign_id = cid and user_id = actor;
  if actor_role is null then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into receipt from public.campaign_action_receipts where campaign_id = cid and request_id = request_key;
  if found then
    if receipt.actor_id <> actor or receipt.intent is distinct from payload->'intent' then raise exception 'request key already used' using errcode = '22023'; end if;
    return receipt.response;
  end if;
  if campaign.updated_at is distinct from (payload->>'campaignUpdatedAt')::timestamptz then raise exception 'campaign changed' using errcode = '40001'; end if;
  select coalesce(jsonb_agg(distinct character_id order by character_id), '[]'::jsonb) into roster from public.campaign_members where campaign_id = cid and character_id is not null;
  select coalesce(jsonb_agg((entry->>'id')::uuid order by (entry->>'id')::uuid), '[]'::jsonb) into submitted from jsonb_array_elements(payload->'heroes') entry;
  if roster is distinct from submitted then raise exception 'company changed' using errcode = '40001'; end if;
  for hero in select entry from jsonb_array_elements(payload->'heroes') entry order by (entry->>'id')::uuid loop
    select * into current_hero from public.characters where id = (hero->>'id')::uuid for update;
    if not found or current_hero.updated_at is distinct from (hero->>'updatedAt')::timestamptz then raise exception 'character changed' using errcode = '40001'; end if;
  end loop;
  select * into offer from public.roll_support where id = (payload->>'supportId')::uuid and campaign_id = cid for update;
  if not found or offer.revoked or offer.used_by is not null or offer.expires_at <= now() then raise exception 'support unavailable' using errcode = '42501'; end if;
  select * into supporter from public.characters where id = offer.supporter_id;
  select * into recipient from public.characters where id = offer.recipient_id;
  if not (roster @> jsonb_build_array(offer.supporter_id) and roster @> jsonb_build_array(offer.recipient_id))
    or (actor_role <> 'loremaster' and actor_hero is distinct from offer.recipient_id)
    or (payload->>'recipientId')::uuid is distinct from offer.recipient_id
    or (payload->'log'->>'characterId')::uuid is distinct from offer.recipient_id
    or payload->>'skill' is distinct from offer.recipient_skill
    or payload->'choices'->>'supportId' is distinct from offer.id::text
    or payload->'log'->'roll'->'options'->>'supported' is distinct from 'true'
    or (payload->'intent'->'action'->>'characterId')::uuid is distinct from offer.recipient_id
    or payload->'intent'->'action'->'choices'->>'supportId' is distinct from offer.id::text
    or (supporter.owner_id <> offer.granted_by and not exists (select 1 from public.campaign_members where campaign_id = cid and user_id = offer.granted_by and role = 'loremaster')) then
    raise exception 'invalid support recipient' using errcode = '42501';
  end if;
  if coalesce((supporter.data->'state'->>'hope')::int, 0) < 1 or coalesce((supporter.data->'skills'->>offer.skill)::int, 0) < 1
    or coalesce((supporter.data->>'retired')::boolean, false) or coalesce((supporter.data->>'succumbed')::boolean, false)
    or coalesce((supporter.data->'state'->>'dying')::boolean, false) or coalesce((supporter.data->'state'->>'endurance')::int, 0) < 1
    or coalesce(supporter.data->'state'->'conditions', '[]'::jsonb) ?| array['daunted','unconscious']
    or exists (select 1 from jsonb_array_elements(coalesce(supporter.data->'magicalItems', '[]'::jsonb)) item where item->'curse'->>'id' = 'malice'
      and coalesce((item->'curse'->>'active')::boolean, true) and coalesce((item->>'carried')::boolean, (item->>'equipped')::boolean, true)) then
    raise exception 'ineligible supporter' using errcode = '42501';
  end if;
  focus := not coalesce((supporter.data->>'striderMode')::boolean, false)
    and coalesce(supporter.data->>'fellowshipFocus' = recipient.id::text
      or (supporter.data->>'fellowshipFocus' = recipient.data->>'name' and not exists (
        select 1 from public.characters other_hero join public.campaign_members member on member.character_id = other_hero.id
        where member.campaign_id = cid and other_hero.id <> recipient.id and other_hero.data->>'name' = recipient.data->>'name'
      )), false);
  if coalesce((payload->'choices'->>'supportedByFocus')::boolean, false) is distinct from focus then raise exception 'Focus changed' using errcode = '40001'; end if;
  select data into encounter_data from public.encounters where campaign_id = cid for update;
  if found and not coalesce(encounter_data->'escaped' ? recipient.id::text, false) then
    current_encounter := (encounter_data->>'instanceId')::uuid;
    current_round := (encounter_data->>'round')::int;
    if coalesce(encounter_data->'escaped' ? supporter.id::text, false) then raise exception 'supporter left combat' using errcode = '42501'; end if;
  end if;
  if current_encounter is distinct from offer.encounter_id or current_round is distinct from offer.round then raise exception 'support context changed' using errcode = '42501'; end if;
  for hero in select entry from jsonb_array_elements(payload->'heroes') entry loop
    select * into current_hero from public.characters where id = (hero->>'id')::uuid;
    if current_hero.id = supporter.id then
      if hero->'data' is distinct from jsonb_set(supporter.data, '{state,hope}', to_jsonb((supporter.data->'state'->>'hope')::int - 1)) then raise exception 'invalid supporter payment' using errcode = '42501'; end if;
      supporter_update := hero->'data';
      clean_heroes := clean_heroes || jsonb_build_array(jsonb_set(hero, '{data}', supporter.data));
    else
      if current_hero.id <> recipient.id and current_hero.data is distinct from hero->'data' then raise exception 'cannot change another hero' using errcode = '42501'; end if;
      clean_heroes := clean_heroes || jsonb_build_array(hero);
    end if;
  end loop;
  if supporter_update is null then raise exception 'supporter missing' using errcode = '42501'; end if;
  if payload ? 'encounter' then
    task_skill := case when payload->'intent'->>'type' = 'supportedSkill' then payload->'intent'->'action'->>'skill' else case payload->'intent'->'action'->>'task'
        when 'intimidate' then 'awe' when 'rally' then 'enhearten' when 'protect' then 'athletics' when 'prepareShot' then 'scan'
        when 'gainGround' then case when (recipient.data->'skills'->>'scan')::int > (recipient.data->'skills'->>'athletics')::int then 'scan' else 'athletics' end
        when 'riddle' then 'riddle' when 'waver' then 'persuade' when 'battle' then 'battle' else null end end;
    if payload->'intent'->>'type' not in ('heroTask', 'supportedSkill') or payload->>'skill' is distinct from task_skill
      or (payload->'intent'->>'type' = 'supportedSkill' and payload->'encounter'->'data' is distinct from encounter_data) then
      raise exception 'support requires a matching Skill roll' using errcode = '42501';
    end if;
    result := public.commit_combat_action(cid, request_key, jsonb_set(payload, '{heroes}', clean_heroes));
    update public.characters set data = supporter_update where id = supporter.id;
  else
    if current_encounter is not null or payload->'intent'->>'type' is distinct from 'supportedSkill' or payload->'intent'->'action'->>'skill' is distinct from offer.recipient_skill then raise exception 'invalid Skill context' using errcode = '42501'; end if;
    if payload ? 'state' then
      if (payload->'state' - array['fellowship','eyeAwareness']) is distinct from (campaign.state - array['fellowship','eyeAwareness'])
        or coalesce((payload->'state'->>'fellowship')::int, -1) < 0 or (payload->'state'->>'fellowship')::int > coalesce((campaign.state->>'fellowship')::int, 0)
        or coalesce((payload->'state'->>'eyeAwareness')::int, 0) < coalesce((campaign.state->>'eyeAwareness')::int, 0)
        or coalesce((payload->'state'->>'eyeAwareness')::int, 0) > coalesce((campaign.state->>'eyeAwareness')::int, 0) + 10 then raise exception 'invalid campaign change' using errcode = '42501'; end if;
      update public.campaigns set state = payload->'state' where id = cid;
    end if;
    if payload ? 'activity' then
      select * into activity from public.activities where campaign_id = cid and kind = payload->'activity'->>'kind' for update;
      if not found or activity.updated_at is distinct from (payload->'activity'->>'updatedAt')::timestamptz
        or activity.data->>'instanceId' is distinct from payload->'activity'->'data'->>'instanceId' then raise exception 'activity changed' using errcode = '40001'; end if;
      update public.activities set data = payload->'activity'->'data' where campaign_id = cid and kind = activity.kind;
    end if;
    for hero in select entry from jsonb_array_elements(payload->'heroes') entry loop
      update public.characters set data = hero->'data' where id = (hero->>'id')::uuid and data is distinct from hero->'data';
    end loop;
    insert into public.roll_log(campaign_id, user_id, character_id, label, roll) values (cid, actor, recipient.id, payload->'log'->>'label', payload->'log'->'roll');
    result := '{"ok":true}'::jsonb;
    insert into public.campaign_action_receipts(campaign_id, request_id, actor_id, intent, response) values (cid, request_key, actor, payload->'intent', result);
  end if;
  update public.roll_support set used_by = request_key where id = offer.id;
  return result;
end;
$$;
revoke execute on function public.commit_supported_roll(uuid, uuid, jsonb) from public, anon;
grant execute on function public.commit_supported_roll(uuid, uuid, jsonb) to authenticated;