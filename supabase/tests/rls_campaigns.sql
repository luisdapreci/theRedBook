-- RLS checks for campaigns. Runs entirely inside one DO block that always aborts, so nothing persists.
-- Run: npx supabase db query --linked -f supabase/tests/rls_campaigns.sql  (expect "RLS_OK")
do $$
declare
  lm uuid := gen_random_uuid();
  pl uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  cid uuid;
  code text;
  pl_char uuid;
  lm_char uuid;
  n int;
  ok boolean;
begin
  insert into auth.users (id, email) values
    (lm, 'lm@test.invalid'), (pl, 'pl@test.invalid'), (outsider, 'out@test.invalid');

  -- Loremaster creates a campaign and a character
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  insert into public.campaigns (name) values ('Test') returning id, join_code into cid, code;
  insert into public.characters (data) values ('{"name":"LM hero"}') returning id into lm_char;
  select count(*) into n from public.campaign_members where campaign_id = cid and role = 'loremaster';
  assert n = 1, 'owner should become loremaster';

  -- Player cannot see the campaign before joining
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  select count(*) into n from public.campaigns where id = cid;
  assert n = 0, 'player must not see campaign before joining';
  assert public.join_campaign(lower(code)) = cid, 'join by code (case-insensitive)';
  select count(*) into n from public.campaigns where id = cid;
  assert n = 1, 'player sees campaign after joining';
  insert into public.characters (data) values ('{"name":"Player hero"}') returning id into pl_char;
  update public.campaign_members set character_id = pl_char where campaign_id = cid and user_id = pl;
  get diagnostics n = row_count;
  assert n = 1, 'player can bring own character';

  -- Player cannot bring someone else's character
  ok := false;
  begin
    update public.campaign_members set character_id = lm_char where campaign_id = cid and user_id = pl;
  exception when others then ok := true;
  end;
  assert ok, 'player must not bring another user''s character';

  -- Player cannot promote themselves
  ok := false;
  begin
    update public.campaign_members set role = 'loremaster' where campaign_id = cid and user_id = pl;
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'player must not change role';

  -- Player cannot change campaign state, can log a roll
  update public.campaigns set state = '{"fellowship":99}' where id = cid;
  get diagnostics n = row_count;
  assert n = 0, 'player must not update campaign';
  insert into public.roll_log (campaign_id, label, roll) values (cid, 'Awareness', '{}');

  -- Loremaster sees and edits the player's character, sees the roll and the player's profile
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  select count(*) into n from public.characters where id = pl_char;
  assert n = 1, 'loremaster sees party character';
  update public.characters set data = data || '{"notes":"hit"}' where id = pl_char;
  get diagnostics n = row_count;
  assert n = 1, 'loremaster can update party character';
  select count(*) into n from public.roll_log where campaign_id = cid;
  assert n = 1, 'loremaster sees roll log';
  select count(*) into n from public.profiles where id = pl;
  assert n = 1, 'loremaster sees co-member profile';

  -- Player sees party character of the LM only if brought; LM's unbrought character stays private
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  select count(*) into n from public.characters where id = lm_char;
  assert n = 0, 'unbrought character stays private';
  update public.characters set data = data || '{"notes":"x"}' where id = lm_char;
  get diagnostics n = row_count;
  assert n = 0, 'player cannot edit others'' characters';

  -- Outsider sees nothing and cannot post
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  select count(*) into n from public.campaigns where id = cid;
  assert n = 0, 'outsider: campaign hidden';
  select count(*) into n from public.characters where id in (pl_char, lm_char);
  assert n = 0, 'outsider: characters hidden';
  select count(*) into n from public.roll_log where campaign_id = cid;
  assert n = 0, 'outsider: rolls hidden';
  select count(*) into n from public.profiles where id in (lm, pl);
  assert n = 0, 'outsider: profiles hidden';
  ok := false;
  begin
    insert into public.roll_log (campaign_id, label, roll) values (cid, 'x', '{}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'outsider cannot post rolls';
  assert public.join_campaign('NOPE0000') is null, 'bad code joins nothing';
  select count(*) into n from public.encounters where campaign_id = cid;
  assert n = 0, 'outsider: encounter hidden';
  update public.encounters set data = '{}' where campaign_id = cid;
  get diagnostics n = row_count;
  assert n = 0, 'outsider cannot change the encounter';

  -- Encounters: only the Loremaster starts or ends one; members see it and apply hits
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  ok := false;
  begin
    insert into public.encounters (campaign_id, data) values (cid, '{}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'player cannot start an encounter';
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  insert into public.encounters (campaign_id, data) values (cid, '{"round":0}');
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  update public.encounters set data = '{"round":1}' where campaign_id = cid;
  get diagnostics n = row_count;
  assert n = 1, 'player can update the encounter';
  delete from public.encounters where campaign_id = cid;
  get diagnostics n = row_count;
  assert n = 0, 'player cannot end the encounter';
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  select count(*) into n from public.encounters where campaign_id = cid;
  assert n = 0, 'outsider: live encounter hidden';

  -- Activities (journeys, councils, endeavours): same rules as encounters
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  ok := false;
  begin
    insert into public.activities (campaign_id, kind, data) values (cid, 'journey', '{}');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'player cannot start a journey';
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  insert into public.activities (campaign_id, kind, data) values (cid, 'journey', '{"hexes":5}');
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  update public.activities set data = '{"hexes":5,"position":3}' where campaign_id = cid and kind = 'journey';
  get diagnostics n = row_count;
  assert n = 1, 'player can record a roll';
  delete from public.activities where campaign_id = cid;
  get diagnostics n = row_count;
  assert n = 0, 'player cannot end the journey';
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  select count(*) into n from public.activities where campaign_id = cid;
  assert n = 0, 'outsider: journey hidden';
  update public.activities set data = '{}' where campaign_id = cid;
  get diagnostics n = row_count;
  assert n = 0, 'outsider cannot change the journey';
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  delete from public.activities where campaign_id = cid;
  get diagnostics n = row_count;
  assert n = 1, 'loremaster ends the journey';

  -- Fellowship pool: members spend it through spend_fellowship only
  update public.campaigns set state = jsonb_set(state, '{fellowship}', '2') where id = cid;
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  assert public.spend_fellowship(cid, 1) = 1, 'player spends 1 Fellowship';
  assert public.spend_fellowship(cid, 5) is null, 'cannot overspend';
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  assert public.spend_fellowship(cid, 1) is null, 'outsider cannot spend';
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  select (state->>'fellowship')::int into n from public.campaigns where id = cid;
  assert n = 1, 'pool is 1';

  -- Eye Awareness: members raise it only while the Loremaster tracks it
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  assert not public.raise_eye_awareness(cid, 1), 'not tracked: no change';
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  update public.campaigns set state = state || '{"eyeTracking": true, "eyeAwareness": 3}' where id = cid;
  perform set_config('request.jwt.claims', json_build_object('sub', pl, 'role', 'authenticated')::text, true);
  assert public.raise_eye_awareness(cid, 2), 'player raises Eye Awareness';
  perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
  assert not public.raise_eye_awareness(cid, 1), 'outsider cannot';
  perform set_config('request.jwt.claims', json_build_object('sub', lm, 'role', 'authenticated')::text, true);
  select (state->>'eyeAwareness')::int into n from public.campaigns where id = cid;
  assert n = 5, 'Eye Awareness is 5';

  raise exception 'RLS_OK';
end;
$$;
