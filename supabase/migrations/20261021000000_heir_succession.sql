create table public.heir_successions (
  parent_id uuid primary key,
  heir_id uuid not null unique,
  actor_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  intent jsonb not null check (jsonb_typeof(intent) = 'object' and pg_column_size(intent) < 30000),
  created_at timestamptz not null default now(),
  unique (actor_id, request_id)
);

alter table public.heir_successions enable row level security;
revoke all on public.heir_successions from anon, authenticated;
grant select on public.heir_successions to authenticated;
create policy heir_successions_read_owner on public.heir_successions for select to authenticated
  using (actor_id = (select auth.uid()));

create function private.heir_gear_allowed(culture text, slot text, gear text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when slot = 'shield' and culture in ('hobbits', 'dwarves', 'nogrod-belegost') then gear <> 'great-shield'
    when slot = 'weapon' and culture in ('dwarves', 'nogrod-belegost') then gear not in ('great-bow', 'great-spear')
    when slot = 'weapon' and culture = 'hobbits' then gear in ('axe', 'bow', 'club', 'cudgel', 'dagger', 'short-sword', 'short-spear', 'spear', 'unarmed')
    else true
  end;
$$;
revoke all on function private.heir_gear_allowed(text, text, text) from public, anon, authenticated;

create function public.commit_heir_succession(parent_key uuid, request_key uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  parent public.characters%rowtype;
  receipt public.heir_successions%rowtype;
  successor uuid := gen_random_uuid();
  remaining jsonb;
  heir jsonb := payload->'heir';
  selection jsonb := payload->'intent'->'heir'->'heirlooms';
  reserve integer;
  item_key text;
  item jsonb;
  inherited jsonb;
  reward jsonb;
  slot text;
  gear text;
  occupied text[] := '{}';
begin
  if actor is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if request_key is null or jsonb_typeof(payload->'intent') is distinct from 'object'
     or jsonb_typeof(heir) is distinct from 'object'
     or jsonb_typeof(selection) is distinct from 'array'
     or (payload->'intent'->'heir'->>'of')::uuid is distinct from parent_key then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  select * into parent from public.characters where id = parent_key for update;
  if not found or parent.owner_id <> actor then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into receipt from public.heir_successions where parent_id = parent_key;
  if found then
    if receipt.actor_id <> actor or receipt.request_id <> request_key or receipt.intent is distinct from payload->'intent' then
      raise exception 'parent already succeeded' using errcode = '22023';
    end if;
    return jsonb_build_object('id', receipt.heir_id);
  end if;
  if parent.updated_at is distinct from (payload->>'parentUpdatedAt')::timestamptz then
    raise exception 'parent changed' using errcode = '40001';
  end if;
  reserve := coalesce((parent.data->'heir'->>'reserve')::integer, 0);
  if reserve < 10 or coalesce(parent.data->'heir'->>'name', '') = ''
     or coalesce((parent.data->>'retired')::boolean, false)
     or coalesce((parent.data->>'succumbed')::boolean, false) then
    raise exception 'parent not eligible' using errcode = '22023';
  end if;
  if jsonb_array_length(selection) > (case when reserve >= 20 then 2 when reserve >= 15 then 1 else 0 end)
     or (select count(distinct chosen) from jsonb_array_elements_text(selection) chosen) <> jsonb_array_length(selection)
     or not coalesce(parent.data->'favouredSkills' ? (payload->'intent'->'heir'->>'heritageSkill'), false)
     or heir->>'cultureId' is distinct from payload->'intent'->>'cultureId'
     or coalesce(heir->'magicalItems', '[]'::jsonb) <> '[]'::jsonb
     or coalesce((heir->>'retired')::boolean, false) then
    raise exception 'invalid inheritance' using errcode = '22023';
  end if;
  remaining := parent.data;
  for item_key in select jsonb_array_elements_text(selection) loop
    if parent.data->'gearNotes' ? item_key then
      heir := jsonb_set(heir, '{gearNotes}', coalesce(heir->'gearNotes', '{}') || jsonb_build_object(item_key, parent.data->'gearNotes'->item_key));
    end if;
    if item_key like 'famous:%' or item_key like 'item:%' then
      select entry into item from jsonb_array_elements(coalesce(remaining->'magicalItems', '[]')) entry
        where entry->>'uid' = split_part(item_key, ':', 2)
          and (case when item_key like 'famous:%' then entry->>'kind' = 'famous' else entry->>'kind' <> 'famous' end);
      if not found then raise exception 'missing heirloom' using errcode = '22023'; end if;
      inherited := item;
      if item->>'kind' = 'famous' then
        inherited := jsonb_set(inherited, '{qualities}', coalesce((select jsonb_agg(jsonb_set(quality, '{active}', to_jsonb(ordinal = 1)) order by ordinal)
          from jsonb_array_elements(item->'qualities') with ordinality as qualities(quality, ordinal)), '[]'));
        inherited := inherited || '{"equipped":true,"carried":true}'::jsonb;
      end if;
      heir := jsonb_set(heir, '{magicalItems}', coalesce(heir->'magicalItems', '[]') || jsonb_build_array(inherited));
      remaining := jsonb_set(remaining, '{magicalItems}', coalesce((select jsonb_agg(entry) from jsonb_array_elements(remaining->'magicalItems') entry where entry->>'uid' <> item->>'uid'), '[]'));
    else
      if not exists (select 1 from jsonb_array_elements(coalesce(remaining->'rewards', '[]')) entry where entry->>'target' = item_key) then
        raise exception 'not rewarded gear' using errcode = '22023';
      end if;
      if item_key in ('armour', 'helm', 'shield') then
        item := remaining->'gear'->item_key;
        if item is null or item in ('null'::jsonb, 'false'::jsonb) then raise exception 'missing gear' using errcode = '22023'; end if;
        heir := jsonb_set(heir, array['gear', item_key], item);
        remaining := jsonb_set(remaining, array['gear', item_key], case when item_key = 'helm' then 'false'::jsonb else 'null'::jsonb end);
      else
        if not coalesce(remaining->'gear'->'weapons' ? item_key, false) then raise exception 'missing weapon' using errcode = '22023'; end if;
        if not coalesce(heir->'gear'->'weapons' ? item_key, false) then heir := jsonb_set(heir, '{gear,weapons}', heir->'gear'->'weapons' || to_jsonb(item_key)); end if;
        remaining := jsonb_set(remaining, '{gear,weapons}', (remaining->'gear'->'weapons') - item_key);
      end if;
      for reward in select entry from jsonb_array_elements(remaining->'rewards') entry where entry->>'target' = item_key loop
        if not heir->'rewards' @> jsonb_build_array(reward) then heir := jsonb_set(heir, '{rewards}', heir->'rewards' || jsonb_build_array(reward)); end if;
      end loop;
      remaining := jsonb_set(remaining, '{rewards}', coalesce((select jsonb_agg(entry) from jsonb_array_elements(remaining->'rewards') entry where entry->>'target' <> item_key), '[]'));
    end if;
    remaining := jsonb_set(remaining, '{gearNotes}', coalesce(remaining->'gearNotes', '{}') - item_key);
  end loop;
  for item in select entry from jsonb_array_elements(coalesce(heir->'magicalItems', '[]')) entry where entry->>'kind' = 'famous' loop
    slot := item->>'slot';
    if slot in ('armour', 'helm', 'shield') and (slot = any(occupied) or coalesce(heir->'gear'->slot, 'null') not in ('null'::jsonb, 'false'::jsonb)) then
      heir := jsonb_set(heir, '{magicalItems}', (select jsonb_agg(case when entry->>'uid' = item->>'uid' then jsonb_set(entry, '{equipped}', 'false') else entry end) from jsonb_array_elements(heir->'magicalItems') entry));
    end if;
    occupied := array_append(occupied, slot);
    if not private.heir_gear_allowed(heir->>'cultureId', slot, item->>'baseId') then raise exception 'forbidden heirloom' using errcode = '22023'; end if;
  end loop;
  for gear in select jsonb_array_elements_text(heir->'gear'->'weapons') loop
    if not private.heir_gear_allowed(heir->>'cultureId', 'weapon', gear) then raise exception 'forbidden weapon' using errcode = '22023'; end if;
  end loop;
  if not private.heir_gear_allowed(heir->>'cultureId', 'shield', coalesce(heir->'gear'->>'shield', '')) then raise exception 'forbidden shield' using errcode = '22023'; end if;
  insert into public.characters(id, owner_id, data) values (successor, actor, heir);
  update public.characters set data = jsonb_set(remaining, '{retired}', 'true') where id = parent_key;
  insert into public.heir_successions(parent_id, heir_id, actor_id, request_id, intent)
    values (parent_key, successor, actor, request_key, payload->'intent');
  return jsonb_build_object('id', successor);
end;
$$;

revoke execute on function public.commit_heir_succession(uuid, uuid, jsonb) from public, anon;
grant execute on function public.commit_heir_succession(uuid, uuid, jsonb) to authenticated;