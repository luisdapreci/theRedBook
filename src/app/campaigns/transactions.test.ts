import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import { journeySchema } from "@/rules/activities";
import { runCompanyAction } from "./company-actions";
import { distributeHope, endFellowshipPhase, runFellowshipPhase } from "./fellowship-actions";
import { completeJourneyEvent, endActivity, runActivityAction, startActivity } from "./activity-actions";
import { updateCampaignState } from "./actions";
import { commitFellAbility, commitFoeAction, commitHeroAttack, commitHeroProtection, commitHeroTask, endEncounter, runEncounterAction } from "./encounter-actions";
import { encounterSchema, foeAttackRoll, newFoe } from "@/rules/combat";
import { characterSchema, deriveStats, type Character } from "@/rules/character";
import { buildRoll } from "@/rules/rolls";
import { rollTest } from "@/rules/dice";
import { famousItemSchema } from "@/rules/treasure";
import { advanceCharacter, createCharacterAction, runCharacterOperation } from "@/app/characters/actions";
import type { Creation } from "@/rules/creation";
import { weaponAllowed } from "@/rules/creation";
import { applyHeirlooms } from "@/rules/heir";
import { applyOperation } from "@/rules/operations";
import { commitSupportedSkill, grantSupport, listSupport } from "./support-actions";

const provider = vi.hoisted(() => ({ client: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: () => provider.client() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const db = new PGlite();
const campaignId = "00000000-0000-4000-8000-000000000001";
const loremasterId = "00000000-0000-4000-8000-000000000002";
const playerId = "00000000-0000-4000-8000-000000000003";
const firstHero = "00000000-0000-4000-8000-000000000004";
const secondHero = "00000000-0000-4000-8000-000000000005";
const requestId = "00000000-0000-4000-8000-000000000006";
const initialHero = createCharacter(getCoreContent(), {
  name: "Test", cultureId: "hobbits", attributeSet: 0, cultureFavouredSkill: "stealth", cultureProficiency: "bows", extraProficiency: "swords",
  distinctiveFeatures: ["merry", "rustic"], callingId: "warden", callingFavouredSkills: ["healing", "insight"], skillRaises: {}, proficiencyRaises: {},
  weapons: ["bow"], armour: null, helm: false, shield: null, usefulItems: [], virtue: { id: "confidence" }, reward: { id: "keen", target: "bow" },
});

const adapter = {
  auth: { getClaims: async () => {
    const result = await db.query<{ actor: string }>("select auth.uid() as actor");
    return { data: { claims: { sub: result.rows[0].actor } }, error: null };
  } },
  from(table: string) {
    if (!["campaigns", "campaign_members", "characters", "activities", "encounters", "campaign_action_receipts", "roll_support", "heir_successions"].includes(table)) throw new Error(`Unexpected table ${table}`);
    let columns = "*";
    let returning = false;
    const filters: string[] = [];
    const values: unknown[] = [];
    const assignments: string[] = [];
    const execute = async (single = false) => {
      try {
        const operation = assignments.length ? `update public.${table} set ${assignments.join(",")}` : `select ${columns} from public.${table}`;
        const result = await db.query(`${operation}${filters.length ? ` where ${filters.join(" and ")}` : ""}${assignments.length && returning ? ` returning ${columns}` : ""}`, values);
        return { data: single ? result.rows[0] ?? null : result.rows, error: null, count: result.affectedRows };
      } catch (error) {
        return { data: null, error };
      }
    };
    return {
      async upsert(patch: { campaign_id: string; kind: string; data: unknown }) {
        if (table !== "activities") throw new Error(`Unexpected upsert ${table}`);
        try {
          await db.query("insert into public.activities(campaign_id, kind, data) values ($1,$2,$3::jsonb) on conflict (campaign_id,kind) do update set data=excluded.data", [patch.campaign_id, patch.kind, JSON.stringify(patch.data)]);
          return { error: null };
        } catch (error) { return { error }; }
      },
      select(fields: string) { returning = assignments.length > 0; columns = table === "roll_support" && fields === "*" ? "*, expires_at::text as expires_at" : fields.split(",").map((field) => field.trim() === "updated_at" ? "updated_at::text as updated_at" : field.trim()).join(","); return this; },
      update(patch: Record<string, unknown>) { for (const [field, value] of Object.entries(patch)) { values.push(JSON.stringify(value)); assignments.push(`${field} = $${values.length}::jsonb`); } return this; },
      eq(field: string, value: unknown) { values.push(value); filters.push(`${field} = $${values.length}`); return this; },
      in(field: string, value: string[]) { values.push(value); filters.push(`${field} = any($${values.length}::uuid[])`); return this; },
      single: () => execute(true),
      maybeSingle: () => execute(true),
      then: (resolve: (result: Awaited<ReturnType<typeof execute>>) => unknown) => execute().then(resolve),
    };
  },
  async rpc(name: string, parameters: { cid?: string; parent_key?: string; request_key: string; payload: unknown }) {
    if (!["commit_campaign_action", "commit_combat_action", "commit_flame_of_hope", "grant_roll_support", "revoke_roll_support", "commit_supported_roll", "commit_heir_succession"].includes(name)) throw new Error(`Unexpected RPC ${name}`);
    try {
      const result = await db.query<{ response: unknown }>(`select public.${name}($1,$2,$3::jsonb) as response`, [parameters.cid ?? parameters.parent_key, parameters.request_key, JSON.stringify(parameters.payload)]);
      return { data: result.rows[0].response, error: null };
    } catch (error) {
      return { data: null, error: error as { code: string } };
    }
  },
};

beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as
      'select nullif(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    grant usage on schema auth to authenticated;
    alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
    create publication supabase_realtime;
  `);
  for (const migration of [
    "20261013000000_profiles.sql", "20261013010000_characters.sql", "20261013020000_campaigns.sql",
    "20261013020100_campaigns_owner_select.sql", "20261013020200_private_helpers.sql", "20261014010000_activities.sql",
    "20261014000000_encounters.sql", "20261017000000_campaign_transactions.sql", "20261018000000_combat_transactions.sql", "20261019000000_flame_of_hope.sql", "20261020000000_roll_support.sql", "20261021000000_heir_succession.sql",
  ]) {
    await db.exec(await readFile(new URL(`../../../supabase/migrations/${migration}`, import.meta.url), "utf8"));
  }
  await db.exec(`
    insert into auth.users(id, email) values ('${loremasterId}', 'lm@example.test'), ('${playerId}', 'player@example.test');
    insert into public.campaigns(id, owner_id, name) values ('${campaignId}', '${loremasterId}', 'Test');
    insert into public.characters(id, owner_id, data) values
      ('${firstHero}', '${loremasterId}', '{"name":"First","points":0}'),
      ('${secondHero}', '${playerId}', '{"name":"Second","points":0}');
    update public.campaign_members set character_id = '${firstHero}' where campaign_id = '${campaignId}';
    insert into public.campaign_members(campaign_id, user_id, role, character_id)
      values ('${campaignId}', '${playerId}', 'player', '${secondHero}');
    alter table public.characters add constraint test_points check ((data->>'points')::int < 10);
  `);
}, 30000);

afterAll(() => db.close());
beforeEach(async () => {
  vi.restoreAllMocks();
  provider.client.mockReturnValue(adapter);
  await db.exec(`reset role;
    delete from public.heir_successions;
    delete from public.characters where id not in ('${firstHero}', '${secondHero}');
    delete from public.campaign_action_receipts;
    delete from public.roll_support;
    delete from public.roll_log;
    update public.characters set data = jsonb_set(data, '{points}', '0');
    update public.campaigns set state = '{"fellowship":3,"year":2965}';
    update public.campaign_members set character_id = case when user_id = '${loremasterId}' then '${firstHero}'::uuid else '${secondHero}'::uuid end;
    insert into public.encounters(campaign_id, data) values ('${campaignId}', '{"instanceId":"${requestId}","round":1,"foes":[]}')
      on conflict (campaign_id) do update set data = excluded.data;
    insert into public.activities(campaign_id, kind, data) values ('${campaignId}', 'journey', '{"phase":"arrived"}')
      on conflict (campaign_id, kind) do update set data = excluded.data;
    set role authenticated;
    set request.jwt.claim.sub = '${loremasterId}';
  `);
  for (const [id, name] of [[firstHero, "First"], [secondHero, "Second"]]) {
    await db.query("update public.characters set data = $1::jsonb where id = $2", [JSON.stringify({ ...initialHero, name, points: 0, state: { ...initialHero.state, hope: 1 } }), id]);
  }
});

async function payload() {
  const campaign = await db.query<{ updated_at: string }>("select updated_at::text from public.campaigns where id = $1", [campaignId]);
  const heroes = await db.query<{ id: string; updatedAt: string; data: { name: string; points: number } }>(
    'select id, updated_at::text as "updatedAt", data from public.characters order by id');
  const activity = await db.query<{ updated_at: string }>("select updated_at::text from public.activities where campaign_id = $1", [campaignId]);
  return {
    intent: { type: "finishJourney" }, campaignUpdatedAt: campaign.rows[0].updated_at,
    heroes: heroes.rows.map((hero) => ({ ...hero, data: { ...hero.data, points: 1 } })),
    state: { fellowship: 2, year: 2965 },
    activity: { kind: "journey", updatedAt: activity.rows[0].updated_at, delete: true },
  };
}

const commit = (input: Awaited<ReturnType<typeof payload>>) => db.query<{ result: { ok: boolean } }>(
  "select public.commit_campaign_action($1, $2, $3::jsonb) as result", [campaignId, requestId, JSON.stringify(input)]);

async function state() {
  const heroes = await db.query<{ points: number }>("select (data->>'points')::int as points from public.characters order by id");
  const campaign = await db.query<{ pool: number }>("select (state->>'fellowship')::int as pool from public.campaigns where id = $1", [campaignId]);
  const journeys = await db.query<{ total: number }>("select count(*)::int as total from public.activities");
  const receipts = await db.query<{ total: number }>("select count(*)::int as total from public.campaign_action_receipts");
  return { points: heroes.rows.map((hero) => hero.points), pool: campaign.rows[0].pool, journeys: journeys.rows[0].total, receipts: receipts.rows[0].total };
}

describe("PostgreSQL campaign transactions", () => {
  it("closes an attached hero's earlier standalone phase, but never a company phase through the sheet", async () => {
    const opened = applyOperation(getCoreContent(), initialHero, { type: "fellowshipPhase", yule: false, shadowRemoved: 0 });
    if ("error" in opened) throw new Error(opened.error);
    await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(opened.character), firstHero]);
    const plan = { yule: false, shadowRemoved: 0, picks: [] };
    expect(await runFellowshipPhase(campaignId, plan, requestId)).toMatchObject({ ok: false, errors: { [firstHero]: "phaseAlreadyOpen" } });
    expect(await runCharacterOperation(firstHero, { type: "endFellowshipPhase", phaseId: opened.character.fellowship!.id })).toMatchObject({ ok: true, character: { fellowship: { open: false } } });
    expect((await runFellowshipPhase(campaignId, plan, requestId)).ok).toBe(true);
    expect(await runCharacterOperation(firstHero, { type: "endFellowshipPhase", phaseId: requestId })).toMatchObject({ ok: false, error: "companyPhaseRequired" });
  });

  it("persists a hoard claim and does not duplicate its Treasure when the action is retried", async () => {
    const claim = { type: "addTreasure", points: 5, carried: true, claimId: requestId };
    const first = await runCharacterOperation(firstHero, claim);
    const retry = await runCharacterOperation(firstHero, claim);
    expect(first.ok).toBe(true);
    expect(retry).toMatchObject({ ok: true, character: {
      treasure: first.character!.treasure,
      treasureClaims: [requestId],
      state: { carriedTreasure: 5 },
    }, events: [{ code: "treasureAlreadyCollected" }] });
  });

  it("matches every current culture's weapon and shield restrictions in the succession database", async () => {
    const content = getCoreContent();
    await db.exec("reset role");
    for (const culture of content.cultures) {
      for (const weapon of content.weapons) {
        const result = await db.query<{ allowed: boolean }>("select private.heir_gear_allowed($1,'weapon',$2) as allowed", [culture.id, weapon.id]);
        expect(result.rows[0].allowed, `${culture.id}: ${weapon.id}`).toBe(weaponAllowed(culture, weapon.id));
      }
      for (const shield of content.shields) {
        const result = await db.query<{ allowed: boolean }>("select private.heir_gear_allowed($1,'shield',$2) as allowed", [culture.id, shield.id]);
        expect(result.rows[0].allowed, `${culture.id}: ${shield.id}`).toBe(!culture.shieldsForbidden.includes(shield.id));
      }
    }
  });

  it("creates an heir through the server action, retries a lost response, and refuses another owner's parent", async () => {
    const parent = structuredClone(initialHero);
    parent.heir = { name: "Heir", reserve: 20 };
    parent.magicalItems = ["shield001", "shield002"].map((uid) => famousItemSchema.parse({ uid, kind: "famous", name: uid, slot: "shield", baseId: "buckler", craftsmanship: "dwarven", qualities: [{ id: "superior-reinforced", active: true }, { id: "rune-scored-shield", active: true }] }));
    parent.gearNotes["famous:shield001"] = "Family crest";
    await db.query("update public.characters set data=$1 where id=$2", [JSON.stringify(parent), firstHero]);
    const creation: Creation = {
      name: "Heir", cultureId: "hobbits", attributeSet: 0, cultureFavouredSkill: "stealth", cultureProficiency: "bows", extraProficiency: "swords",
      distinctiveFeatures: ["merry", "rustic"], callingId: "warden", callingFavouredSkills: ["healing", "insight"], skillRaises: {}, proficiencyRaises: {},
      weapons: ["bow"], armour: null, helm: false, shield: null, usefulItems: [], virtue: { id: "confidence" }, reward: { id: "keen", target: "bow" },
      heir: { of: firstHero, heritageSkill: "stealth", heirlooms: ["famous:shield001", "famous:shield002"] },
    };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    expect(await createCharacterAction(creation, requestId)).toMatchObject({ issues: [{ field: "heir", code: "unknown" }] });
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    const original = adapter.rpc.bind(adapter);
    vi.spyOn(adapter, "rpc").mockImplementationOnce(async (name, parameters) => {
      const response = await original(name, parameters);
      expect(response.error).toBeNull();
      return { data: null, error: { code: "network" } };
    });
    expect(await createCharacterAction(creation, requestId)).toMatchObject({ issues: [{ code: "saveFailed" }] });
    await expect(createCharacterAction(creation, requestId)).rejects.toThrow("NEXT_REDIRECT");
    expect(await createCharacterAction({ ...creation, name: "Another" }, requestId)).toMatchObject({ issues: [{ code: "alreadySucceeded" }] });
    expect(await createCharacterAction(creation, crypto.randomUUID())).toMatchObject({ issues: [{ code: "alreadySucceeded" }] });
    const receipt = (await db.query<{ heir_id: string }>("select heir_id from public.heir_successions where parent_id=$1", [firstHero])).rows[0];
    const heir = (await db.query<{ data: unknown }>("select data from public.characters where id=$1", [receipt.heir_id])).rows[0].data;
    expect(heir).toEqual(applyHeirlooms(createCharacter(getCoreContent(), creation, { reserve: 20, standard: "common", favouredSkills: parent.favouredSkills, heirlooms: creation.heir!.heirlooms }), parent, creation.heir!.heirlooms));
    expect((await db.query<{ count: number }>("select count(*)::int as count from public.characters")).rows[0].count).toBe(3);
  });

  it("persists Company advancement and undertaking budgets through reloads, retries and phase transitions", async () => {
    await db.exec(`update public.characters set data = data || '{"skillPoints":100,"adventurePoints":100,"treasure":30}'::jsonb`);
    const plan = { yule: true, shadowRemoved: 0, picks: [{ id: "raise-heir", by: firstHero, free: false }, { id: "recount-story", by: secondHero, free: false }] };
    expect((await runFellowshipPhase(campaignId, plan, requestId)).ok).toBe(true);
    const purchase = { phaseId: requestId, skills: ["lore"], proficiencies: ["bows"], rank: { kind: "wisdom", virtue: { id: "hardiness" } } };
    expect((await advanceCharacter(firstHero, purchase)).ok).toBe(true);
    expect((await advanceCharacter(firstHero, purchase)).ok).toBe(false);
    expect((await runCharacterOperation(firstHero, { type: "raiseHeir", name: "Heir", points: 5 })).ok).toBe(true);
    expect(await runCharacterOperation(firstHero, { type: "raiseHeir", name: "Heir", points: 5 })).toMatchObject({ ok: false, error: "undertakingUsed" });
    expect(await runCharacterOperation(secondHero, { type: "raiseHeir", name: "Wrong", points: 5 })).toMatchObject({ ok: false, error: "undertakingNotChosen" });
    expect(await runCharacterOperation(firstHero, { type: "fellowshipPhase", yule: true, shadowRemoved: 0 })).toMatchObject({ ok: false, error: "companyPhaseRequired" });
    expect((await runFellowshipPhase(campaignId, plan, requestId)).ok).toBe(true);
    const saved = characterSchema.parse((await db.query<{ data: unknown }>("select data from public.characters where id=$1", [firstHero])).rows[0].data);
    expect(saved.fellowship).toMatchObject({ skills: ["lore"], proficiencies: ["bows"], rank: true, completed: ["raise-heir"] });
    expect(saved.heir.reserve).toBe(5);
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    expect((await endFellowshipPhase(campaignId, requestId, crypto.randomUUID())).ok).toBe(false);
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    const closeRequest = crypto.randomUUID();
    expect((await endFellowshipPhase(campaignId, requestId, closeRequest)).ok).toBe(true);
    expect((await endFellowshipPhase(campaignId, requestId, closeRequest)).ok).toBe(true);
    const nextPhase = crypto.randomUUID();
    expect((await runFellowshipPhase(campaignId, plan, nextPhase)).ok).toBe(true);
    expect((await advanceCharacter(firstHero, { phaseId: requestId, skills: ["lore"], proficiencies: [] })).ok).toBe(false);
    expect((await advanceCharacter(firstHero, { phaseId: nextPhase, skills: ["lore"], proficiencies: [] })).ok).toBe(true);
    expect((await runCharacterOperation(firstHero, { type: "raiseHeir", name: "", points: 5 })).ok).toBe(true);
  });

  it("atomically transfers heirlooms, retires the parent, and replays the same successor", async () => {
    const parent = structuredClone(initialHero);
    parent.heir = { name: "Heir", reserve: 20 };
    parent.magicalItems.push(famousItemSchema.parse({ uid: "heirloom1", kind: "famous", name: "Legacy", slot: "weapon", baseId: "short-sword", craftsmanship: "elven", banes: ["orcs"], qualities: [{ id: "superior-keen", active: true }, { id: "superior-fell", active: true }] }));
    await db.query("update public.characters set data=$1 where id=$2", [JSON.stringify(parent), firstHero]);
    const version = (await db.query<{ version: string }>("select updated_at::text as version from public.characters where id=$1", [firstHero])).rows[0].version;
    const intent = { cultureId: "hobbits", heir: { of: firstHero, heritageSkill: parent.favouredSkills[0], heirlooms: ["bow", "famous:heirloom1"] } };
    const input = { intent, parentUpdatedAt: version, heir: { ...initialHero, name: "Heir" } };
    const commitHeir = (key = requestId, value = input) => db.query<{ result: { id: string } }>("select public.commit_heir_succession($1,$2,$3::jsonb) as result", [firstHero, key, JSON.stringify(value)]);
    const result = (await commitHeir()).rows[0].result;
    expect((await commitHeir()).rows[0].result).toEqual(result);
    await expect(commitHeir(crypto.randomUUID())).rejects.toMatchObject({ code: "22023" });
    const after = (await db.query<{ data: typeof parent }>("select data from public.characters where id=$1", [firstHero])).rows[0].data;
    expect(after).toMatchObject({ retired: true, magicalItems: [], rewards: [], gear: { weapons: [] } });
    const heir = (await db.query<{ data: typeof parent }>("select data from public.characters where id=$1", [result.id])).rows[0].data;
    expect(heir.magicalItems[0]).toMatchObject({ carried: true, equipped: true, qualities: [{ active: true }, { active: false }] });
    expect(heir.gear.weapons).toEqual(["bow"]);
    expect(heir.rewards).toHaveLength(1);
    await expect(db.query("delete from public.heir_successions")).rejects.toMatchObject({ code: "42501" });
  });

  it("rejects stale, unauthorized, invalid-culture and failed heir transactions without partial effects", async () => {
    const parent = structuredClone(initialHero);
    parent.heir = { name: "Heir", reserve: 20 };
    parent.gear.weapons.push("great-axe");
    parent.rewards.push({ id: "keen", target: "great-axe" });
    await db.query("update public.characters set data=$1 where id=$2", [JSON.stringify(parent), firstHero]);
    const version = (await db.query<{ version: string }>("select updated_at::text as version from public.characters where id=$1", [firstHero])).rows[0].version;
    const input = { intent: { cultureId: "hobbits", heir: { of: firstHero, heritageSkill: parent.favouredSkills[0], heirlooms: ["bow"] } }, parentUpdatedAt: version, heir: initialHero };
    const commitHeir = (value = input) => db.query("select public.commit_heir_succession($1,$2,$3::jsonb)", [firstHero, requestId, JSON.stringify(value)]);
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    await expect(commitHeir()).rejects.toMatchObject({ code: "42501" });
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    await expect(commitHeir({ ...input, parentUpdatedAt: "2000-01-01T00:00:00Z" })).rejects.toMatchObject({ code: "40001" });
    await expect(commitHeir({ ...input, intent: { ...input.intent, heir: { ...input.intent.heir, heirlooms: ["great-axe"] } } })).rejects.toMatchObject({ code: "22023" });
    await db.exec("reset role; alter table public.heir_successions add constraint test_receipt_failure check (false); set role authenticated");
    try { await expect(commitHeir()).rejects.toMatchObject({ code: "23514" }); }
    finally { await db.exec("reset role; alter table public.heir_successions drop constraint test_receipt_failure; set role authenticated"); }
    expect((await db.query<{ count: number }>("select count(*)::int as count from public.characters")).rows[0].count).toBe(2);
    expect((await db.query<{ data: typeof parent }>("select data from public.characters where id=$1", [firstHero])).rows[0].data).toEqual(parent);
    await commitHeir();
  });

  it("consumes one authorized Hope with the roll and rejects altered supporter fields", async () => {
    await db.exec("delete from public.encounters");
    await db.query("select public.grant_roll_support($1,$2,$3::jsonb)", [campaignId, requestId, JSON.stringify({ supporterId: firstHero, recipientId: secondHero, skill: "stealth", recipientSkill: "craft" })]);
    const campaign = await db.query<{ updated: string }>("select updated_at::text as updated from public.campaigns where id=$1", [campaignId]);
    const heroes = await db.query<{ id: string; updatedAt: string; data: unknown }>(`select id, updated_at::text as "updatedAt", case when id=$1 then jsonb_set(data,'{state,hope}','0') else data end as data from public.characters order by id`, [firstHero]);
    const input = { intent: { type: "supportedSkill", action: { characterId: secondHero, skill: "craft", choices: { supportId: requestId } } }, supportId: requestId, recipientId: secondHero, skill: "craft", choices: { supportId: requestId, supportedByFocus: false }, campaignUpdatedAt: campaign.rows[0].updated, heroes: heroes.rows, log: { characterId: secondHero, label: "Supported Craft", roll: { options: { supported: true }, result: { passed: true } } } };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const altered = structuredClone(input);
    (altered.heroes[0].data as Record<string, unknown>).name = "Changed";
    await expect(db.query("select public.commit_supported_roll($1,$2,$3::jsonb)", [campaignId, firstHero, JSON.stringify(altered)])).rejects.toMatchObject({ code: "42501" });
    await db.query("select public.commit_supported_roll($1,$2,$3::jsonb)", [campaignId, firstHero, JSON.stringify(input)]);
    await db.query("select public.commit_supported_roll($1,$2,$3::jsonb)", [campaignId, firstHero, JSON.stringify(input)]);
    expect((await db.query<{ hope: number }>("select (data->'state'->>'hope')::int as hope from public.characters where id=$1", [firstHero])).rows[0].hope).toBe(0);
    expect((await db.query<{ used_by: string }>("select used_by from public.roll_support")).rows[0].used_by).toBe(firstHero);
    expect((await db.query<{ total: number }>("select count(*)::int as total from public.roll_log")).rows[0].total).toBe(1);
  });

  it("requires the supporter's owner or Loremaster to authorize an offer and keeps grant retries idempotent", async () => {
    const input = { supporterId: firstHero, recipientId: secondHero, skill: "stealth", recipientSkill: "craft" };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    await expect(db.query("select public.grant_roll_support($1,$2,$3::jsonb)", [campaignId, requestId, JSON.stringify(input)])).rejects.toMatchObject({ code: "42501" });
    const allowed = { ...input, supporterId: secondHero, recipientId: firstHero };
    await db.query("select public.grant_roll_support($1,$2,$3::jsonb)", [campaignId, requestId, JSON.stringify(allowed)]);
    await db.query("select public.grant_roll_support($1,$2,$3::jsonb)", [campaignId, requestId, JSON.stringify(allowed)]);
    expect((await db.query<{ total: number }>("select count(*)::int as total from public.roll_support")).rows[0].total).toBe(1);
    await expect(db.query("update public.roll_support set revoked=false")).rejects.toMatchObject({ code: "42501" });
    await db.query("select public.revoke_roll_support($1,$2,'{}')", [campaignId, requestId]);
    expect((await db.query<{ revoked: boolean }>("select revoked from public.roll_support")).rows[0].revoked).toBe(true);
  });

  it("commits heroes, pool, activity deletion and receipt together; replay changes nothing", async () => {
    const input = await payload();
    expect((await commit(input)).rows[0].result.ok).toBe(true);
    expect(await state()).toEqual({ points: [1, 1], pool: 2, journeys: 0, receipts: 1 });
    expect((await commit(input)).rows[0].result.ok).toBe(true);
    expect(await state()).toEqual({ points: [1, 1], pool: 2, journeys: 0, receipts: 1 });
  });

  it("rolls back every write and deletion if a later hero violates a constraint", async () => {
    const input = await payload();
    input.heroes[1].data.points = 10;
    await expect(commit(input)).rejects.toMatchObject({ code: "23514" });
    expect(await state()).toEqual({ points: [0, 0], pool: 3, journeys: 1, receipts: 0 });
  });

  it("rejects a stale character snapshot without overwriting the winning writer", async () => {
    const input = await payload();
    await db.query("update public.characters set data = jsonb_set(data, '{points}', '4') where id = $1", [firstHero]);
    await expect(commit(input)).rejects.toMatchObject({ code: "40001" });
    expect(await state()).toEqual({ points: [4, 0], pool: 3, journeys: 1, receipts: 0 });
  });

  it("rejects stale campaign state and mismatched company membership", async () => {
    const input = await payload();
    await db.query("update public.campaigns set state = jsonb_set(state, '{fellowship}', '1') where id = $1", [campaignId]);
    await expect(commit(input)).rejects.toMatchObject({ code: "40001" });
    const latest = await payload();
    latest.heroes.pop();
    await expect(commit(latest)).rejects.toMatchObject({ code: "40001" });
    expect(await state()).toEqual({ points: [0, 0], pool: 1, journeys: 1, receipts: 0 });
  });

  it("denies player commits and direct receipt fabrication", async () => {
    const input = await payload();
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    await expect(commit(input)).rejects.toMatchObject({ code: "42501" });
    await expect(db.query("insert into public.campaign_action_receipts(campaign_id, request_id, actor_id, intent, response) values ($1,$2,$3,'{}','{}')", [campaignId, requestId, playerId])).rejects.toMatchObject({ code: "42501" });
  });

  it("rejects reusing a completed request key for a different action", async () => {
    const input = await payload();
    await commit(input);
    await expect(commit({ ...input, intent: { type: "different" } })).rejects.toMatchObject({ code: "22023" });
  });
});

describe("application actions using PostgreSQL transactions", () => {
  it("rolls back supported journey payment and progress when logging fails, then retries once", async () => {
    await db.exec("delete from public.encounters");
    const journey = journeySchema.parse({ instanceId: requestId, mode: "hobbit", hexes: 2, miles: 30, travellers: [firstHero, secondHero], phase: "event", event: { role: "scout", kind: "hobbitQuiet", face: 5, rolls: {} } });
    await db.query("update public.activities set data=$1::jsonb where campaign_id=$2", [JSON.stringify(journey), campaignId]);
    await grantSupport(campaignId, { supporterId: firstHero, recipientId: secondHero, skill: "stealth", recipientSkill: "travel" }, requestId);
    const hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, hope: 1 } });
    const choices = { supportId: requestId, supported: true, spendHope: true, tn: 1 };
    const options = buildRoll(getCoreContent(), hero, { kind: "skill", skill: "travel" }, choices).options;
    const roll = rollTest(options, () => 0.6);
    const input = { characterId: secondHero, skill: "travel", choices, label: "Blocked support", dice: { options, featDice: roll.featDice, successDice: roll.successDice }, activity: { kind: "journey", step: "event", expected: journey } };
    await db.exec(`reset role; alter table public.roll_log add constraint block_support_log check (label <> 'Blocked support'); set role authenticated; set request.jwt.claim.sub = '${playerId}'`);
    try {
      expect((await commitSupportedSkill(campaignId, input, firstHero)).ok).toBe(false);
      expect((await db.query<{ hope: number }>("select (data->'state'->>'hope')::int as hope from public.characters order by id")).rows.map((hero) => hero.hope)).toEqual([1, 1]);
      expect((await db.query<{ used_by: string | null }>("select used_by from public.roll_support")).rows[0].used_by).toBeNull();
      const activity = await db.query<{ data: unknown }>("select data from public.activities");
      expect(journeySchema.parse(activity.rows[0].data).event?.rolls).toEqual({});
    } finally { await db.exec(`reset role; alter table public.roll_log drop constraint block_support_log; set role authenticated; set request.jwt.claim.sub = '${playerId}'`); }
    expect((await commitSupportedSkill(campaignId, input, firstHero)).ok).toBe(true);
    expect((await commitSupportedSkill(campaignId, input, firstHero)).ok).toBe(true);
    const activity = await db.query<{ data: unknown }>("select data from public.activities");
    expect(journeySchema.parse(activity.rows[0].data).event?.rolls?.[secondHero]).toMatchObject({ passed: true, by: secondHero });
    expect((await db.query<{ hope: number }>("select (data->'state'->>'hope')::int as hope from public.characters order by id")).rows.map((hero) => hero.hope)).toEqual([0, 0]);
  });

  it("rejects support after the author revokes it or a concurrent writer spends the remaining Hope", async () => {
    await db.exec("delete from public.encounters");
    await grantSupport(campaignId, { supporterId: firstHero, recipientId: secondHero, skill: "stealth", recipientSkill: "craft" }, requestId);
    const hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, hope: 1 } });
    const choices = { supportId: requestId, supported: true, tn: 1 };
    const options = buildRoll(getCoreContent(), hero, { kind: "skill", skill: "craft" }, choices).options;
    const roll = rollTest(options, () => 0.6);
    const input = { characterId: secondHero, skill: "craft", choices, label: "Supported Craft", dice: { options, featDice: roll.featDice, successDice: roll.successDice } };
    const rpc = adapter.rpc.bind(adapter);
    vi.spyOn(adapter, "rpc").mockImplementationOnce(async (name, parameters) => {
      await db.query("update public.characters set data=jsonb_set(data,'{state,hope}','0') where id=$1", [firstHero]);
      return rpc(name, parameters);
    });
    expect((await commitSupportedSkill(campaignId, input, firstHero)).ok).toBe(false);
    expect((await db.query<{ total: number }>("select count(*)::int as total from public.roll_log")).rows[0].total).toBe(0);
    await db.query("update public.characters set data=jsonb_set(data,'{state,hope}','1') where id=$1", [firstHero]);
    await db.query("select public.revoke_roll_support($1,$2,'{}')", [campaignId, requestId]);
    expect((await commitSupportedSkill(campaignId, input, firstHero)).ok).toBe(false);
    expect((await db.query<{ hope: number }>("select (data->'state'->>'hope')::int as hope from public.characters where id=$1", [firstHero])).rows[0].hope).toBe(1);
  });

  it.each([false, true])("commits supported Skill costs and survives a lost response (Focus: %s)", async (focus) => {
    await db.exec("delete from public.encounters");
    if (focus) await db.query("update public.characters set data=jsonb_set(data,'{fellowshipFocus}',to_jsonb($1::text)) where id=$2", [secondHero, firstHero]);
    expect((await grantSupport(campaignId, { supporterId: firstHero, recipientId: secondHero, skill: "stealth", recipientSkill: "craft" }, requestId)).ok).toBe(true);
    const offers = await listSupport(campaignId);
    expect(offers[0].dice).toBe(focus ? 2 : 1);
    const hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, hope: 1 } });
    const choices = { supportId: requestId, supported: true, supportedByFocus: focus, spendHope: true, tn: 40 };
    const options = buildRoll(getCoreContent(), hero, { kind: "skill", skill: "craft" }, choices).options;
    const rolled = rollTest(options, () => 0.2);
    const input = { characterId: secondHero, skill: "craft", choices, label: "Supported Craft", dice: { options, featDice: rolled.featDice, successDice: rolled.successDice } };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const rpc = adapter.rpc.bind(adapter);
    vi.spyOn(adapter, "rpc").mockImplementationOnce(async (name, parameters) => { await rpc(name, parameters); return { data: null, error: { code: "08006" } }; });
    expect((await commitSupportedSkill(campaignId, input, firstHero)).ok).toBe(false);
    expect((await commitSupportedSkill(campaignId, input, firstHero)).ok).toBe(true);
    expect((await db.query<{ hope: number }>("select (data->'state'->>'hope')::int as hope from public.characters order by id")).rows.map((hero) => hero.hope)).toEqual([0, 0]);
    expect((await db.query<{ total: number }>("select count(*)::int as total from public.roll_log")).rows[0].total).toBe(1);
    expect((await commitSupportedSkill(campaignId, input, crypto.randomUUID())).ok).toBe(false);
  });

  it("commits a supported combat task through the restricted companion payment wrapper", async () => {
    await db.query("update public.characters set data=jsonb_set(data,'{state,stance}','\"open\"') where id=$1", [secondHero]);
    expect((await grantSupport(campaignId, { supporterId: firstHero, recipientId: secondHero, skill: "stealth", recipientSkill: "enhearten" }, requestId)).ok).toBe(true);
    const hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, hope: 1, stance: "open" } });
    const choices = { supportId: requestId, supported: true, tn: 1 };
    const options = buildRoll(getCoreContent(), hero, { kind: "skill", skill: "enhearten", task: "rally" }, choices).options;
    const roll = rollTest(options, () => 0.6);
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const input = { characterId: secondHero, instanceId: requestId, round: 1, task: "rally", choices, label: "Supported rally", dice: { options, featDice: roll.featDice, successDice: roll.successDice } };
    expect((await commitHeroTask(campaignId, input, firstHero)).ok).toBe(true);
    expect((await commitHeroTask(campaignId, input, firstHero)).ok).toBe(true);
    expect((await db.query<{ hope: number }>("select (data->'state'->>'hope')::int as hope from public.characters where id=$1", [firstHero])).rows[0].hope).toBe(0);
  });

  it("runs a two-event winter Hobbit Walk with separate authorised rolls and replay-safe arrival", async () => {
    const started = await startActivity(campaignId, "journey", { mode: "hobbit", hexes: 3, miles: 50, season: "winter" });
    expect(started.ok).toBe(true);
    const instanceId = journeySchema.parse(started.data).instanceId;
    for (const eventNumber of [1, 2]) {
      expect((await runActivityAction(campaignId, "journey", { type: "setEvent", role: "scout", face: 5, terrain: "normal" })).ok).toBe(true);
      await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
      expect((await runActivityAction(campaignId, "journey", { type: "eventRoll", by: firstHero, passed: true, icons: 0 })).ok).toBe(false);
      expect((await runActivityAction(campaignId, "journey", { type: "eventRoll", by: secondHero, passed: false, icons: 0 })).ok).toBe(true);
      expect((await runActivityAction(campaignId, "journey", { type: "eventRoll", by: secondHero, passed: true, icons: 2 })).ok).toBe(false);
      await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
      const rolled = await runActivityAction(campaignId, "journey", { type: "eventRoll", by: firstHero, passed: true, icons: 0 });
      expect(rolled.ok).toBe(true);
      const completionId = crypto.randomUUID();
      expect((await completeJourneyEvent(campaignId, rolled.data, completionId)).ok).toBe(true);
      const replay = await completeJourneyEvent(campaignId, rolled.data, completionId);
      expect(replay.ok).toBe(true);
      expect(journeySchema.parse(replay.activity).log).toHaveLength(eventNumber);
    }
    expect((await endActivity(campaignId, "journey", true, requestId, instanceId)).ok).toBe(true);
    expect((await endActivity(campaignId, "journey", true, requestId, instanceId)).ok).toBe(true);
    const heroes = await db.query<{ data: unknown }>("select data from public.characters order by id");
    expect(heroes.rows.map((row) => characterSchema.parse(row.data).state)).toMatchObject([
      { fatigue: 4, shireFatigue: 4, arrival: { travelUsed: true } },
      { fatigue: 6, shireFatigue: 6, arrival: { travelUsed: true } },
    ]);
  });

  it("lets the lone owner journey without a role and refresh, spend and recover solo Fellowship", async () => {
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const detached = await db.query("update public.campaign_members set character_id=null where user_id=$1", [playerId]);
    expect(detached.affectedRows).toBe(1);
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    await db.query("update public.characters set data=jsonb_set(data,'{striderMode}','true') where id=$1", [firstHero]);
    const started = await startActivity(campaignId, "journey", { mode: "strider", hexes: 6 });
    expect(started.ok).toBe(true);
    expect((await runActivityAction(campaignId, "journey", { type: "march", by: firstHero, passed: true, icons: 0 })).ok).toBe(true);
    const event = await runActivityAction(campaignId, "journey", { type: "setEvent", role: "hunter", face: 1, terrain: "normal", detail: 2 });
    expect(journeySchema.parse(event.data).event).toMatchObject({ targetId: firstHero, skill: "explore", kind: "despair" });
    const rolled = await runActivityAction(campaignId, "journey", { type: "eventRoll", by: firstHero, passed: false, icons: 0 });
    expect((await completeJourneyEvent(campaignId, rolled.data, requestId)).ok).toBe(true);
    const hero = await db.query<{ data: unknown }>("select data from public.characters where id=$1", [firstHero]);
    expect(characterSchema.parse(hero.rows[0].data).state.pending).toMatchObject([{ points: 2 }]);
    expect((await runActivityAction(campaignId, "journey", { type: "march", by: firstHero, passed: true, icons: 0 })).ok).toBe(true);
    expect((await endActivity(campaignId, "journey", true, crypto.randomUUID(), journeySchema.parse(started.data).instanceId)).ok).toBe(true);
    const phaseId = crypto.randomUUID();
    const plan = { yule: false, shadowRemoved: 0, picks: [] };
    expect((await runFellowshipPhase(campaignId, plan, phaseId)).state?.fellowship).toBe(3);
    await db.query("update public.characters set data=jsonb_set(data,'{state,hope}','1') where id=$1", [firstHero]);
    const spendId = crypto.randomUUID();
    expect((await distributeHope(campaignId, { [firstHero]: 3 }, spendId)).state?.fellowship).toBe(0);
    expect((await distributeHope(campaignId, { [firstHero]: 3 }, spendId)).state?.fellowship).toBe(0);
    expect((await runFellowshipPhase(campaignId, plan, phaseId)).state?.fellowship).toBe(0);
    expect(await runFellowshipPhase(campaignId, plan, crypto.randomUUID())).toMatchObject({ ok: false, error: "phaseAlreadyOpen" });
    expect((await endFellowshipPhase(campaignId, phaseId, crypto.randomUUID())).ok).toBe(true);
    expect((await runFellowshipPhase(campaignId, plan, crypto.randomUUID())).state?.fellowship).toBe(3);
  });

  it("preserves a concurrently spent Fellowship pool when changing another campaign field", async () => {
    const original = adapter.from.bind(adapter);
    vi.spyOn(adapter, "from").mockImplementationOnce((table) => {
      const query = original(table);
      const read = query.single;
      query.single = async () => {
        const result = await read();
        await db.query("update public.campaigns set state = jsonb_set(state, '{fellowship}', '1') where id = $1", [campaignId]);
        return result;
      };
      return query;
    });
    expect((await updateCampaignState(campaignId, { year: 2966 })).ok).toBe(true);
    expect((await state()).pool).toBe(1);
    const campaign = await db.query<{ year: number }>("select (state->>'year')::int as year from public.campaigns where id = $1", [campaignId]);
    expect(campaign.rows[0].year).toBe(2966);
  });

  it("does not award twice after a committed response is lost", async () => {
    const original = adapter.rpc.bind(adapter);
    vi.spyOn(adapter, "rpc").mockImplementationOnce(async (name, parameters) => {
      await original(name, parameters);
      return { data: null, error: { code: "08006" } };
    });
    expect((await runCompanyAction(campaignId, { type: "award", skill: 3, adventure: 2 }, requestId)).ok).toBe(false);
    expect((await runCompanyAction(campaignId, { type: "award", skill: 3, adventure: 2 }, requestId)).ok).toBe(true);
    const heroes = await db.query<{ skill: number; adventure: number }>("select (data->>'skillPoints')::int as skill, (data->>'adventurePoints')::int as adventure from public.characters");
    expect(heroes.rows).toEqual([{ skill: 3, adventure: 2 }, { skill: 3, adventure: 2 }]);
  });

  it("recomputes a company action after a concurrent character change", async () => {
    const original = adapter.rpc.bind(adapter);
    vi.spyOn(adapter, "rpc").mockImplementationOnce(async (name, parameters) => {
      await db.query("update public.characters set data = jsonb_set(data, '{skillPoints}', '5') where id = $1", [firstHero]);
      return original(name, parameters);
    });
    expect((await runCompanyAction(campaignId, { type: "award", skill: 3, adventure: 0 }, requestId)).ok).toBe(true);
    const heroes = await db.query<{ skill: number }>("select (data->>'skillPoints')::int as skill from public.characters order by id");
    expect(heroes.rows.map((hero) => hero.skill)).toEqual([8, 3]);
  });

  it("spends Fellowship and restores Hope once, including retries after the pool is empty", async () => {
    const allocations = { [firstHero]: 2, [secondHero]: 1 };
    expect((await distributeHope(campaignId, allocations, requestId)).ok).toBe(true);
    expect((await distributeHope(campaignId, allocations, requestId)).ok).toBe(true);
    const heroes = await db.query<{ hope: number }>("select (data->'state'->>'hope')::int as hope from public.characters order by id");
    expect(heroes.rows.map((hero) => hero.hope)).toEqual([3, 2]);
    expect((await state()).pool).toBe(0);
    await db.query("update public.campaigns set state = jsonb_set(state, '{fellowship}', '2') where id = $1", [campaignId]);
    expect((await distributeHope(campaignId, allocations, requestId)).state?.fellowship).toBe(2);
  });

  it("leaves every hero and the campaign unchanged when one undertaking cannot be afforded", async () => {
    await db.query("update public.characters set data = jsonb_set(data, '{state,shadowScars}', '1') where id = $1", [secondHero]);
    const result = await runFellowshipPhase(campaignId, { yule: true, shadowRemoved: 0, picks: [{ id: "heal-scars", by: secondHero, free: false }] }, requestId);
    expect(result.ok).toBe(false);
    expect(result.errors?.[secondHero]).toBe("notEnoughAdventurePoints");
    const heroes = await db.query<{ hope: number; skill: number }>("select (data->'state'->>'hope')::int as hope, (data->>'skillPoints')::int as skill from public.characters");
    expect(heroes.rows).toEqual([{ hope: 1, skill: 0 }, { hope: 1, skill: 0 }]);
    expect((await state()).receipts).toBe(0);
  });

  it("applies journey Fatigue and deletes the journey atomically and only once", async () => {
    const journey = journeySchema.parse({ hexes: 6, phase: "arrived", position: 6, fatigue: { [firstHero]: 2, [secondHero]: 3 } });
    await db.query("update public.activities set data = $1::jsonb where campaign_id = $2", [JSON.stringify(journey), campaignId]);
    expect((await endActivity(campaignId, "journey", true, requestId)).ok).toBe(true);
    expect((await endActivity(campaignId, "journey", true, requestId)).ok).toBe(true);
    const heroes = await db.query<{ fatigue: number }>("select (data->'state'->>'fatigue')::int as fatigue from public.characters order by id");
    expect(heroes.rows.map((hero) => hero.fatigue)).toEqual([2, 3]);
    expect((await state()).journeys).toBe(0);
  });

  it("does not complete a replacement journey using an old instance", async () => {
    const journey = journeySchema.parse({ instanceId: secondHero, hexes: 6, phase: "arrived", position: 6, fatigue: { [firstHero]: 2 } });
    await db.query("update public.activities set data = $1::jsonb where campaign_id = $2", [JSON.stringify(journey), campaignId]);
    expect((await endActivity(campaignId, "journey", true, requestId, firstHero)).ok).toBe(false);
    expect((await state()).journeys).toBe(1);
    expect((await endActivity(campaignId, "journey", true, requestId, secondHero)).ok).toBe(true);
  });

  it("applies a journey event and its hero consequences once in the same commit", async () => {
    const journey = journeySchema.parse({ instanceId: secondHero, hexes: 9, position: 3, phase: "event",
      event: { kind: "despair", face: 1, role: "scout", targetId: firstHero, result: { passed: false, icons: 0, by: firstHero } } });
    await db.query("update public.activities set data = $1::jsonb where campaign_id = $2", [JSON.stringify(journey), campaignId]);
    expect((await completeJourneyEvent(campaignId, journey, requestId)).ok).toBe(true);
    expect((await completeJourneyEvent(campaignId, journey, requestId)).ok).toBe(true);
    const heroes = await db.query<{ pending: unknown[] }>("select data->'state'->'pending' as pending from public.characters");
    expect(heroes.rows.map((hero) => hero.pending.length)).toEqual([1, 1]);
    const activity = await db.query<{ data: { phase: string; log: unknown[] } }>("select data from public.activities");
    expect(activity.rows[0].data).toMatchObject({ phase: "march" });
    expect(activity.rows[0].data.log).toHaveLength(1);
    await db.query("update public.activities set data = jsonb_set(data, '{position}', '6') where campaign_id = $1", [campaignId]);
    const replay = await completeJourneyEvent(campaignId, journey, requestId);
    expect(journeySchema.parse(replay.activity).position).toBe(6);
  });
});

describe("combat commit permissions and rollback", () => {
  it("explains opening-phase rejections, then persists Battle and attack effects in successive rounds", async () => {
    const content = getCoreContent();
    const hero = characterSchema.parse({ ...initialHero, gear: { ...initialHero.gear, weapons: ["short-sword"] }, state: { ...initialHero.state, stance: "open" } });
    const adversary = content.adversaries.find((entry) => entry.id === "orc-soldier")!;
    const encounter = encounterSchema.parse({ instanceId: requestId, foes: [newFoe(adversary, "soldier")] });
    await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(hero), secondHero]);
    await db.query("update public.encounters set data=$1::jsonb where campaign_id=$2", [JSON.stringify(encounter), campaignId]);
    const choices = { tn: 1, inspired: true };
    const evidence = (options: ReturnType<typeof buildRoll>["options"]) => {
      const result = rollTest(options, () => 0.6);
      return { options, featDice: result.featDice, successDice: result.successDice };
    };
    const battle = { characterId: secondHero, instanceId: requestId, round: 0, task: "battle", choices, label: "Seek advantage",
      battle: { effect: "advantage", targets: [secondHero] },
      dice: evidence(buildRoll(content, hero, { kind: "skill", skill: "battle", task: "battle" }, choices).options) };
    const attack = { characterId: secondHero, instanceId: requestId, round: 0, targetUid: "soldier", weaponId: "short-sword", choices, special: {}, label: "Attack",
      dice: evidence(buildRoll(content, hero, { kind: "attack", weaponId: "short-sword", parry: adversary.parry, round: 0 }, choices).options) };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    expect(await commitHeroTask(campaignId, battle, firstHero)).toEqual({ ok: false, error: "openingVolleys" });
    expect(await commitHeroAttack(campaignId, attack, secondHero)).toEqual({ ok: false, error: "openingVolleys" });
    expect((await db.query<{ count: number }>("select count(*)::int as count from public.roll_log")).rows[0].count).toBe(0);

    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    expect((await runEncounterAction(campaignId, { type: "nextRound" })).ok).toBe(true);
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const task = { ...battle, round: 1 };
    expect((await commitHeroTask(campaignId, task, firstHero)).ok).toBe(true);
    expect((await commitHeroTask(campaignId, task, firstHero)).ok).toBe(true);
    const savedBattle = await db.query<{ data: unknown }>("select data from public.encounters where campaign_id=$1", [campaignId]);
    expect(encounterSchema.parse(savedBattle.rows[0].data).battleAttack[secondHero]).toBe("advantage");
    expect(await commitHeroAttack(campaignId, { ...attack, round: 1 }, secondHero)).toEqual({ ok: false, error: "mainActionUsed" });

    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    expect((await runEncounterAction(campaignId, { type: "nextRound" })).ok).toBe(true);
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const hit = { ...attack, round: 2, dice: evidence(buildRoll(content, hero, { kind: "attack", weaponId: "short-sword", parry: adversary.parry, targetMight: adversary.might, round: 2, battle: "advantage", engagedBy: 0, rallied: false, snakeLike: false }, choices).options) };
    expect((await commitHeroAttack(campaignId, hit, secondHero)).ok).toBe(true);
    expect((await commitHeroAttack(campaignId, hit, secondHero)).ok).toBe(true);
    const savedAttack = await db.query<{ data: unknown }>("select data from public.encounters where campaign_id=$1", [campaignId]);
    const persisted = encounterSchema.parse(savedAttack.rows[0].data);
    expect(persisted.foes[0].endurance).toBe(adversary.endurance - 3);
    expect(persisted.battleAttack[secondHero]).toBeUndefined();
    expect(persisted.mainActions).toContain(secondHero);
    expect((await db.query<{ count: number }>("select count(*)::int as count from public.roll_log")).rows[0].count).toBe(2);
  });

  it("commits a thrown spear with ranged qualities once and rejects a melee interpretation in Rearward", async () => {
    const content = getCoreContent();
    const hero = characterSchema.parse({ ...initialHero, virtues: [{ id: "fierce-shot" }], state: { ...initialHero.state, stance: "rearward" }, magicalItems: [famousItemSchema.parse({ uid: "rangespear", kind: "famous", name: "Spear", slot: "weapon", baseId: "spear", craftsmanship: "elven", banes: ["orcs"], qualities: [{ id: "biting-dart", active: true }] })] });
    await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(hero), secondHero]);
    const adversary = content.adversaries.find((entry) => entry.id === "orc-chieftain")!;
    const encounter = encounterSchema.parse({ instanceId: requestId, round: 1, foes: [newFoe(adversary, "chief")] });
    await db.query("update public.encounters set data=$1::jsonb where campaign_id=$2", [JSON.stringify(encounter), campaignId]);
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const choices = { tn: 1 };
    const options = buildRoll(content, hero, { kind: "attack", weaponId: "famous:rangespear", mode: "thrown", parry: adversary.parry, bane: true, round: 1 }, choices).options;
    const rolled = rollTest(options, () => 0.99);
    const input = { characterId: secondHero, instanceId: requestId, round: 1, targetUid: "chief", weaponId: "famous:rangespear", mode: "thrown", bane: true, choices, label: "Throw spear", special: {}, dice: { options, featDice: rolled.featDice, successDice: rolled.successDice } };
    expect((await commitHeroAttack(campaignId, { ...input, mode: "melee" }, firstHero)).ok).toBe(false);
    expect((await commitHeroAttack(campaignId, { ...input, twoHanded: true }, firstHero)).ok).toBe(false);
    const committed = await commitHeroAttack(campaignId, input, firstHero);
    expect(committed.ok).toBe(true);
    expect(committed.encounter?.foes[0]).toMatchObject({ hate: adversary.hate - 3, protection: [expect.objectContaining({ illFavoured: true })] });
    const replay = await commitHeroAttack(campaignId, input, firstHero);
    expect(replay.encounter).toEqual(committed.encounter);
  });

  it("commits and replays a player's Skirmish escape once, then resumes non-combat solo Eye tracking", async () => {
    const content = getCoreContent();
    const hero = characterSchema.parse({ ...initialHero, striderMode: true, state: { ...initialHero.state, hope: 3, stance: "skirmish", attackBonus: 2 } });
    await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(hero), secondHero]);
    const adversary = content.adversaries.find((entry) => entry.id === "goblin-archer")!;
    const encounter = encounterSchema.parse({ instanceId: requestId, round: 1, foes: [{ ...newFoe(adversary, "goblin"), engaged: [secondHero] }] });
    await db.query("update public.encounters set data=$1::jsonb where campaign_id=$2", [JSON.stringify(encounter), campaignId]);
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    expect((await runCharacterOperation(secondHero, { type: "gainShadow", points: 1 })).character?.state.eyeAwareness).toBe(0);
    const choices = { spendHope: true };
    const options = buildRoll(content, hero, { kind: "attack", weaponId: "bow", parry: adversary.parry, escape: true, round: 1 }, choices).options;
    const roll = rollTest(options, () => 0.99);
    const input = { characterId: secondHero, instanceId: requestId, round: 1, targetUid: "goblin", weaponId: "bow", escape: true, choices, label: "Skirmish escape", special: {}, dice: { options, featDice: roll.featDice, successDice: roll.successDice } };
    const escaped = await commitHeroAttack(campaignId, input, firstHero);
    expect(escaped.ok).toBe(true);
    expect(escaped.encounter?.escaped).toEqual([secondHero]);
    expect(escaped.encounter?.foes[0]).toMatchObject({ endurance: adversary.endurance, protection: [], engaged: [] });
    expect(escaped.heroes?.[secondHero].state).toMatchObject({ hope: 2, stance: "", attackBonus: 0 });
    expect((await commitHeroAttack(campaignId, input, firstHero)).ok).toBe(true);
    const logs = await db.query<{ total: number }>("select count(*)::int as total from public.roll_log");
    expect(logs.rows[0].total).toBe(1);
    expect((await commitHeroAttack(campaignId, input, crypto.randomUUID())).ok).toBe(false);
    expect((await runCharacterOperation(secondHero, { type: "gainShadow", points: 1 })).character?.state.eyeAwareness).toBe(1);
    expect((await runCharacterOperation(secondHero, { type: "striderEye", delta: 1, source: "roll" })).character?.state.eyeAwareness).toBe(2);
  });

  it("allows only bounded Flame of Hope recovery for companions and never heals twice on replay", async () => {
    const content = getCoreContent();
    const hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, endurance: 5, hope: 1 }, magicalItems: [famousItemSchema.parse({
      uid: "flameblade", kind: "famous", name: "Flame", slot: "weapon", baseId: "short-sword", craftsmanship: "dwarven", qualities: [{ id: "flame-of-hope", active: true }],
    })] });
    await db.query("update public.characters set data=jsonb_set(data,'{state,endurance}','5') where id=$1", [firstHero]);
    await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(hero), secondHero]);
    const adversary = content.adversaries.find((entry) => entry.id === "orc-soldier")!;
    const encounter = encounterSchema.parse({ instanceId: requestId, round: 1, foes: [newFoe(adversary, "soldier")] });
    await db.query("update public.encounters set data=$1::jsonb where campaign_id=$2", [JSON.stringify(encounter), campaignId]);
    const choices = { tn: 1 };
    const options = buildRoll(content, hero, { kind: "attack", weaponId: "famous:flameblade", parry: adversary.parry, targetMight: adversary.might, round: 1, rallied: false, snakeLike: false, engagedBy: 0 }, choices).options;
    const result = rollTest(options, () => 0.99);
    const action = { characterId: secondHero, instanceId: requestId, round: 1, targetUid: "soldier", weaponId: "famous:flameblade", choices, label: "Flame of Hope",
      dice: { options, featDice: result.featDice, successDice: result.successDice }, special: {} };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const original = adapter.rpc.bind(adapter);
    vi.spyOn(adapter, "rpc").mockImplementationOnce(async (name, parameters) => {
      const altered = structuredClone(parameters.payload) as { heroes: { id: string; data: { state: { hope: number } } }[] };
      altered.heroes.find((entry) => entry.id === firstHero)!.data.state.hope = 99;
      return original(name, { ...parameters, payload: altered });
    });
    expect((await commitHeroAttack(campaignId, action, firstHero)).ok).toBe(false);
    const before = await db.query<{ endurance: number }>("select (data->'state'->>'endurance')::int as endurance from public.characters order by id");
    expect(before.rows.map((entry) => entry.endurance)).toEqual([5, 5]);
    expect((await commitHeroAttack(campaignId, action, firstHero)).ok).toBe(true);
    const replay = await commitHeroAttack(campaignId, action, firstHero);
    expect(replay.heroes?.[firstHero].state.endurance).toBe(7);
    expect(replay.heroes?.[secondHero].state.endurance).toBe(7);
  });

  it("commits a player's task payment, effect and log only once", async () => {
    const hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, hope: 1, stance: "open" } });
    await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(hero), secondHero]);
    const choices = { spendHope: true, tn: 1 };
    const options = buildRoll(getCoreContent(), hero, { kind: "skill", skill: "enhearten", task: "rally" }, choices).options;
    const dice = rollTest(options, () => 0.6);
    const action = { characterId: secondHero, instanceId: requestId, round: 1, task: "rally", choices, label: "Rally",
      dice: { options, featDice: dice.featDice, successDice: dice.successDice } };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    expect((await commitHeroTask(campaignId, action, firstHero)).ok).toBe(true);
    const replay = await commitHeroTask(campaignId, action, firstHero);
    expect(replay.ok).toBe(true);
    expect(replay.heroes?.[secondHero].state.hope).toBe(0);
    expect(replay.encounter?.rally?.round).toBe(2);
    const logs = await db.query<{ count: number }>("select count(*)::int as count from public.roll_log");
    expect(logs.rows[0].count).toBe(1);
  });

  it("rejects player Fell Ability use and aborts the entire ability if one target is full", async () => {
    const wraith = getCoreContent().adversaries.find((entry) => entry.id === "ringwraith")!;
    const encounter = encounterSchema.parse({ instanceId: requestId, round: 1, foes: [newFoe(wraith, "wraith")] });
    await db.query("update public.encounters set data=$1::jsonb where campaign_id=$2", [JSON.stringify(encounter), campaignId]);
    const full = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, pending: Array.from({ length: 12 }, () => ({ kind: "shadow", source: "dread", points: 1, onFail: "", from: "" })) } });
    await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(full), secondHero]);
    const action = { instanceId: requestId, round: 1, foeUid: "wraith", abilityId: "deadly-voice" };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    expect((await commitFellAbility(campaignId, action, firstHero)).ok).toBe(false);
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    expect((await commitFellAbility(campaignId, action, firstHero)).ok).toBe(false);
    const unchanged = await db.query<{ data: unknown }>("select data from public.encounters");
    expect(encounterSchema.parse(unchanged.rows[0].data).foes[0].hate).toBe(wraith.hate);
    const heroes = await db.query<{ pending: unknown[] }>("select data->'state'->'pending' as pending from public.characters order by id");
    expect(heroes.rows.map((hero) => hero.pending.length)).toEqual([0, 12]);
    await db.query("update public.characters set data=jsonb_set(data,'{state,pending}','[]') where id=$1", [secondHero]);
    expect((await commitFellAbility(campaignId, action, firstHero)).ok).toBe(true);
    const replay = await commitFellAbility(campaignId, action, firstHero);
    expect(replay.ok).toBe(true);
    expect(replay.encounter?.foes[0].hate).toBe(wraith.hate - 1);
    expect(replay.heroes?.[firstHero].state.pending).toHaveLength(1);
    expect((await commitFellAbility(campaignId, action, secondHero)).ok).toBe(false);
  });

  it("runs a player attack, foe response, Protection, next round and cleanup with retries", async () => {
    const content = getCoreContent();
    const adversary = content.adversaries.find((entry) => entry.id === "orc-soldier")!;
    let encounter = encounterSchema.parse({ instanceId: requestId, round: 1, foes: [newFoe(adversary, "soldier")] });
    await db.query("update public.encounters set data=$1::jsonb where campaign_id=$2", [JSON.stringify(encounter), campaignId]);
    let hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, hope: 1 } });
    const choices = { spendHope: true, tn: 1 };
    const options = buildRoll(content, hero, { kind: "attack", weaponId: "bow", parry: adversary.parry, targetMight: adversary.might, engagedBy: 0, rallied: false, snakeLike: false, round: 1 }, choices).options;
    const dice = rollTest(options, () => 0.6);
    const attack = { characterId: secondHero, instanceId: requestId, round: 1, targetUid: "soldier", weaponId: "bow", label: "Hero attack", choices,
      dice: { options, featDice: dice.featDice, successDice: dice.successDice }, special: {} };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const first = await commitHeroAttack(campaignId, attack, firstHero);
    expect(first.ok).toBe(true);
    expect((await commitHeroAttack(campaignId, attack, firstHero)).ok).toBe(true);
    hero = first.heroes![secondHero];
    encounter = first.encounter!;
    expect(hero.state.hope).toBe(0);
    const foe = encounter.foes[0];
    const foeOptions = foeAttackRoll(adversary, foe, adversary.attacks[0], { characterId: secondHero, character: hero, derived: deriveStats(content, hero), runeShield: false }, encounter, { spendHate: true }).options;
    const foeDice = rollTest(foeOptions, () => 0.86);
    const response = { kind: "attack", instanceId: requestId, round: 1, foeUid: "soldier", expectedFoe: foe, targetId: secondHero, spendHate: true, label: "Foe attack",
      dice: { options: foeOptions, featDice: foeDice.featDice, successDice: foeDice.successDice } };
    expect((await commitFoeAction(campaignId, response, secondHero)).ok).toBe(false);
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    const attacked = await commitFoeAction(campaignId, response, secondHero);
    expect(attacked.ok).toBe(true);
    expect((await commitFoeAction(campaignId, response, secondHero)).ok).toBe(true);
    hero = attacked.heroes![secondHero];
    expect(hero.state.pending).toHaveLength(1);
    const pending = hero.state.pending[0];
    if (pending.kind !== "protection") throw new Error("Protection expected");
    const protectionOptions = buildRoll(content, hero, { kind: "protection", injury: pending.injury, weary: pending.weary, illFavoured: pending.illFavoured }).options;
    const protectionDice = rollTest(protectionOptions, () => 0.99);
    const protection = { characterId: secondHero, instanceId: requestId, round: 1, index: 0, pending: hero.state.pending, choices: {}, label: "Protection",
      dice: { options: protectionOptions, featDice: protectionDice.featDice, successDice: protectionDice.successDice } };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    expect((await commitHeroProtection(campaignId, protection, campaignId)).ok).toBe(true);
    expect((await commitHeroProtection(campaignId, protection, campaignId)).ok).toBe(true);
    await db.exec(`set request.jwt.claim.sub = '${loremasterId}'`);
    const next = await runEncounterAction(campaignId, { type: "nextRound" });
    expect(next.encounter?.round).toBe(2);
    expect(next.encounter?.fendOff).toEqual({});
    const logs = await db.query<{ count: number }>("select count(*)::int as count from public.roll_log");
    expect(logs.rows[0].count).toBe(3);
    expect((await endEncounter(campaignId, requestId, loremasterId)).ok).toBe(true);
  });

  it("commits a player's attack once while preserving a concurrent character change", async () => {
    const content = getCoreContent();
    const foe = content.adversaries.find((entry) => entry.id === "orc-soldier")!;
    const encounter = encounterSchema.parse({ instanceId: requestId, round: 1, foes: [newFoe(foe, "soldier")] });
    await db.query("update public.encounters set data = $1::jsonb where campaign_id = $2", [JSON.stringify(encounter), campaignId]);
    const hero = { ...initialHero, state: { ...initialHero.state, hope: 1 } };
    const choices = { spendHope: true, tn: 1 };
    const options = buildRoll(content, hero, { kind: "attack", weaponId: "bow", parry: foe.parry, targetMight: foe.might, round: 1, engagedBy: 0, rallied: false, snakeLike: false }, choices).options;
    const result = rollTest(options, () => 0.6);
    const attack = { characterId: secondHero, instanceId: requestId, round: 1, targetUid: "soldier", weaponId: "bow", label: "Attack", choices,
      dice: { options, featDice: result.featDice, successDice: result.successDice }, special: {} };
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    const original = adapter.rpc.bind(adapter);
    vi.spyOn(adapter, "rpc").mockImplementationOnce(async (name, parameters) => {
      await db.query("update public.characters set data = jsonb_set(data, '{state,endurance}', '15') where id=$1", [secondHero]);
      return original(name, parameters);
    });

    expect((await commitHeroAttack(campaignId, attack, firstHero)).ok).toBe(true);
    expect((await commitHeroAttack(campaignId, attack, firstHero)).ok).toBe(true);
    const stored = await db.query<{ hope: number; endurance: number }>("select (data->'state'->>'hope')::int as hope, (data->'state'->>'endurance')::int as endurance from public.characters where id=$1", [secondHero]);
    expect(stored.rows[0].hope).toBe(0);
    expect(stored.rows[0].endurance).toBe(15);
    const logs = await db.query<{ count: number }>("select count(*)::int as count from public.roll_log");
    expect(logs.rows[0].count).toBe(1);
  });

  it("validates physical Protection follow-ups before spending or committing, and replays them once", async () => {
      const content = getCoreContent();
      const hero = characterSchema.parse({ ...initialHero, state: { ...initialHero.state, hope: 1, pending: [
        { kind: "protection", injury: 16, illFavoured: false, deadly: false, poison: false, from: "Test" },
      ] } });
      await db.query("update public.characters set data=$1::jsonb where id=$2", [JSON.stringify(hero), secondHero]);
      const choices = { spendHope: true };
      const options = buildRoll(content, hero, { kind: "protection", injury: 16, illFavoured: false }, choices).options;
      const rolled = rollTest(options, () => 0);
      expect(rolled.passed).toBe(false);
      const action = { characterId: secondHero, instanceId: requestId, round: 1, index: 0, pending: hero.state.pending, choices, label: "Protection",
        dice: { options, featDice: rolled.featDice, successDice: rolled.successDice } };
      await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
      for (const physical of [{}, { wrongTarget: [4] }, { [`wound:${secondHero}`]: [4, 5] }, { [`wound:${secondHero}`]: [4], extra: [1] }]) {
        expect(await commitHeroProtection(campaignId, { ...action, physical }, firstHero)).toMatchObject({ ok: false });
        const row = await db.query<{ data: Character }>("select data from public.characters where id=$1", [secondHero]);
        expect(row.rows[0].data.state).toEqual(hero.state);
        expect((await db.query("select id from public.roll_log")).rows).toHaveLength(0);
      }
      expect(await commitHeroProtection(campaignId, { ...action, characterId: firstHero, physical: { [`wound:${firstHero}`]: [4] } }, firstHero)).toMatchObject({ ok: false, error: "notAllowed" });
      const complete = { ...action, physical: { [`wound:${secondHero}`]: [4] } };
      expect((await commitHeroProtection(campaignId, complete, firstHero)).ok).toBe(true);
      expect((await commitHeroProtection(campaignId, complete, firstHero)).ok).toBe(true);
      const stored = await db.query<{ data: Character }>("select data from public.characters where id=$1", [secondHero]);
      expect(stored.rows[0].data.state).toMatchObject({ hope: 0, wounded: true, injuryDays: 4, pending: [] });
      expect((await db.query("select id from public.roll_log")).rows).toHaveLength(1);
  });

  it("ends an encounter and clears all heroes atomically, including replay", async () => {
    await db.query("update public.characters set data = jsonb_set(data, '{state,stance}', '\"forward\"')");
    expect((await endEncounter(campaignId, requestId, firstHero)).ok).toBe(true);
    expect((await endEncounter(campaignId, requestId, firstHero)).ok).toBe(true);
    const heroes = await db.query<{ stance: string }>("select data->'state'->>'stance' as stance from public.characters");
    expect(heroes.rows.every((hero) => hero.stance === "")).toBe(true);
  });

  async function combatPayload() {
    const input = await payload();
    const { activity: _activity, ...base } = input;
    void _activity;
    const current = await db.query<{ version: string; data: unknown }>("select updated_at::text as version, data from public.encounters where campaign_id = $1", [campaignId]);
    return { ...base, heroes: base.heroes.map((hero) => ({ ...hero, data: { ...hero.data, points: 0 } })),
      encounter: { updatedAt: current.rows[0].version, instanceId: requestId, data: current.rows[0].data },
      log: { characterId: secondHero, label: "Attack", roll: { result: { total: 16 } } } };
  }
  const execute = (input: Awaited<ReturnType<typeof combatPayload>>) => db.query("select public.commit_combat_action($1,$2,$3::jsonb)", [campaignId, requestId, JSON.stringify(input)]);

  it("allows a player to update their own hero and logs the action exactly once", async () => {
    const input = await combatPayload();
    delete (input as { state?: unknown }).state;
    input.heroes[1].data.points = 1;
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    await execute(input);
    await execute(input);
    const logs = await db.query<{ count: number }>("select count(*)::int as count from public.roll_log");
    expect(logs.rows[0].count).toBe(1);
    expect((await state()).points).toEqual([0, 1]);
  });

  it("rejects changing another hero and rolls back the entire request", async () => {
    const input = await combatPayload();
    input.heroes[0].data.points = 1;
    await db.exec(`set request.jwt.claim.sub = '${playerId}'`);
    await expect(execute(input)).rejects.toMatchObject({ code: "42501" });
    expect((await state()).points).toEqual([0, 0]);
  });

  it("rolls back payment and damage when the log insert fails", async () => {
    const input = await combatPayload();
    input.heroes[1].data.points = 1;
    input.log.label = "x".repeat(121);
    await expect(execute(input)).rejects.toMatchObject({ code: "23514" });
    expect(await state()).toEqual({ points: [0, 0], pool: 3, journeys: 1, receipts: 0 });
  });
});