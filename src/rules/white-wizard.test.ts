import { describe, expect, it } from "vitest";
import { getCoreContent, getTables } from "@/content";
import { campaignStateSchema } from "@/lib/campaign";
import { createCharacter, deriveStats, type Character } from "./character";
import type { Creation } from "./creation";
import { buildRoll } from "./rolls";
import { applyOperation, type Operation } from "./operations";
import { huntThreshold, sarumanWard } from "./eye";
import { encounterSchema, newFoe } from "./combat";
import { fellAbilitySchema, resolveFellAbility } from "./fell-abilities";

// Hands of the White Wizard: Saruman as Patron and his Shadow, adversaries, tables and the Black Shadow.
const content = getCoreContent();

const barding: Creation = {
  name: "Erland",
  cultureId: "bardings",
  attributeSet: 0,
  cultureFavouredSkill: "enhearten",
  cultureProficiency: "swords",
  extraProficiency: "bows",
  distinctiveFeatures: ["bold", "eager"],
  callingId: "scholar",
  callingFavouredSkills: ["lore", "riddle"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["sword"],
  armour: null,
  helm: false,
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "keen", target: "sword" },
};
const make = (patch: Partial<Creation> = {}) => createCharacter(content, { ...barding, ...patch });
const op = (c: Character, o: Operation) => {
  const r = applyOperation(content, c, o);
  if ("error" in r) throw new Error(r.error);
  return r;
};
const blackBreath = { kind: "shadow" as const, source: "dread" as const, points: 4, onFail: "unconscious" as const, blackBreath: true, from: "Ringwraith" };

describe("Hands of the White Wizard content", () => {
  it("loads Saruman, the adversaries, tables, the Ring of the Smith and Saruman's Shadow track", () => {
    expect(content.patrons.find((p) => p.id === "saruman")).toMatchObject({ advantage: "voiceOfWisdom", fellowship: 0, callings: ["scholar", "treasure-hunter"] });
    expect(content.adversaries.filter((a) => a.source.book === "white-wizard")).toHaveLength(18);
    expect(content.treasures.find((t) => t.id === "ring-of-the-smith")?.blessings).toEqual(["craft", "lore"]);
    const tables = getTables();
    expect(tables.rolls.filter((r) => r.group === "white-wizard")).toHaveLength(10);
    expect(tables.saruman?.stages.map((s) => s.at)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });

  it("describes Shadow-test Fell Abilities for the tracker", () => {
    const wraith = content.adversaries.find((a) => a.id === "ringwraith")!;
    expect(wraith.abilities.find((a) => a.id === "black-breath")?.shadow).toMatchObject({ points: 4, targets: "all", onFail: "unconscious", free: true, illFavoured: "dark", blackBreath: true });
    const saruman = content.adversaries.find((a) => a.id === "saruman-revealed")!;
    expect(saruman.abilities.find((a) => a.id === "voice-of-saruman")?.shadow).toMatchObject({ points: 4, source: "sorcery", illFavoured: "always", free: false });
  });
});

describe("Saruman as Patron", () => {
  it("the Voice of Wisdom gives a Magical success paid with Fellowship, not Hope", () => {
    const c = make();
    const r = buildRoll(content, c, { kind: "skill", skill: "lore" }, { voiceOfWisdom: true });
    expect(r.options.magical).toBe(true);
    expect(r.hopeCost).toBe(0);
    expect(r.notes).toContainEqual({ code: "magical.voiceOfWisdom" });
    expect(buildRoll(content, c, { kind: "valour" }, { voiceOfWisdom: true }).options.magical).toBe(false);
  });

  it("tracks Saruman's Shadow and his ward on the Hunt Threshold", () => {
    const state = campaignStateSchema.parse({});
    expect(state).toMatchObject({ voiceSkills: [], sarumanShadow: 0, sarumanPace: 0, sarumanWard: false });
    expect(campaignStateSchema.parse({ voiceSkills: ["lore", "craft", "riddle"] }).voiceSkills).toHaveLength(3);
    expect([sarumanWard(9), sarumanWard(10), sarumanWard(15), sarumanWard(16)]).toEqual([4, 2, 2, 0]);
    expect(huntThreshold("dark", [], 3)).toBe(18);
    expect(huntThreshold("dark", [])).toBe(14);
  });
});

describe("The Black Breath and the Black Shadow", () => {
  it("opening Black Breath applies once for the group and cannot be activated in later rounds", () => {
    const instanceId = "00000000-0000-4000-8000-000000000001";
    const heroId = "00000000-0000-4000-8000-000000000002";
    const wraith = content.adversaries.find((entry) => entry.id === "ringwraith")!;
    const encounter = encounterSchema.parse({ instanceId, round: 1, foes: [newFoe(wraith, "firstwraith"), newFoe(wraith, "secondwraith")] });
    const action = fellAbilitySchema.parse({ instanceId, round: 1, foeUid: "firstwraith", abilityId: "black-breath" });
    const applied = resolveFellAbility(content, { [heroId]: make() }, encounter, action);
    if ("error" in applied) throw new Error(applied.error);
    expect(applied.encounter.foes[0].hate).toBe(wraith.hate);
    expect(resolveFellAbility(content, { [heroId]: make() }, applied.encounter, { ...action, foeUid: "secondwraith" })).toHaveProperty("error", "notAllowed");
    expect(resolveFellAbility(content, { [heroId]: make() }, { ...encounter, round: 2 }, { ...action, round: 2 })).toHaveProperty("error", "notAllowed");
  });

  it("queues and pays for Deadly Voice once per round and cancels it atomically", () => {
    const instanceId = "00000000-0000-4000-8000-000000000001";
    const heroId = "00000000-0000-4000-8000-000000000002";
    const wraith = content.adversaries.find((entry) => entry.id === "ringwraith")!;
    const encounter = encounterSchema.parse({ instanceId, round: 1, foes: [newFoe(wraith, "wraith")] });
    const hero = make();
    const action = fellAbilitySchema.parse({ instanceId, round: 1, foeUid: "wraith", abilityId: "deadly-voice" });
    const result = resolveFellAbility(content, { [heroId]: hero }, encounter, action);
    if ("error" in result) throw new Error(result.error);
    expect(result.encounter.foes[0].hate).toBe(wraith.hate - 1);
    expect(result.heroes[heroId].state.pending[0]).toMatchObject({ deadlyVoice: true, points: 2 });
    expect(resolveFellAbility(content, { [heroId]: result.heroes[heroId] }, result.encounter, action)).toHaveProperty("error", "notAllowed");
    hero.virtues.push({ id: "might-of-the-firstborn" });
    const cancelled = resolveFellAbility(content, { [heroId]: hero }, encounter, { ...action, cancelBy: heroId });
    if ("error" in cancelled) throw new Error(cancelled.error);
    expect(cancelled.heroes[heroId].state.hope).toBe(hero.state.hope - 1);
    expect(cancelled.heroes[heroId].state.pending).toEqual([]);
    expect(cancelled.encounter.foes[0].hate).toBe(wraith.hate - 1);
  });

  it("Deadly Voice daunts Miserable successes and gives failed Miserable tests the Black Breath consequences", () => {
    const test = { ...blackBreath, points: 2, onFail: "daunted" as const, blackBreath: false, deadlyVoice: true };
    const hero = make();
    const miserable = { ...hero, state: { ...hero.state, hope: 1, shadow: 1, pending: [test] } };
    const passed = op(miserable, { type: "resolveTest", index: 0, passed: true, shadow: 0 }).character;
    expect(passed.state.conditions).toContain("daunted");
    const failed = op(miserable, { type: "resolveTest", index: 0, passed: false, shadow: 2, eye: true }).character;
    expect(failed.state.conditions).toContain("unconscious");
    expect(failed.state.blackShadow).toBe(7);
    const normal = op({ ...hero, state: { ...hero.state, pending: [test] } }, { type: "resolveTest", index: 0, passed: false, shadow: 2, eye: true }).character;
    expect(normal.state.conditions).toContain("daunted");
    expect(normal.state.blackShadow).toBe(0);
  });

  it("a failed Shadow test on an Eye brings the Black Shadow; Ill-favoured tests are passed to the roll", () => {
    const c = { ...make(), state: { ...make().state, pending: [blackBreath, blackBreath] } };
    const eye = op(c, { type: "resolveTest", index: 0, passed: false, shadow: 4, eye: true }).character;
    expect(eye.state).toMatchObject({ blackShadow: 7, shadow: 4 });
    expect(eye.state.conditions).toContain("unconscious");
    const plain = op(c, { type: "resolveTest", index: 0, passed: false, shadow: 4 }).character;
    expect(plain.state.blackShadow).toBe(0);
    expect(plain.state.conditions).toContain("unconscious");
    expect(buildRoll(content, c, { kind: "shadow", source: "dread", illFavoured: true }).options.illFavoured).toBe(true);
  });

  it("each day brings 3 Shadow (2 for Elves and Dwarves) until it passes, is cured, or kills", () => {
    const base = make();
    const stricken: Character = { ...base, state: { ...base.state, blackShadow: 2, conditions: ["unconscious"] } };
    const day1 = op(stricken, { type: "blackShadowDay" }).character;
    expect(day1.state).toMatchObject({ shadow: 3, blackShadow: 1 });
    expect(applyOperation(content, { ...day1, state: { ...day1.state, hope: 5 } }, { type: "hardenWill" })).toEqual({ error: "cannotHardenWill" });
    const woke = op(day1, { type: "blackShadowDay" }).character;
    expect(woke.state).toMatchObject({ shadow: 6, blackShadow: 0, conditions: [] });

    const elf = createCharacter(content, { ...barding, cultureId: "mirkwood", cultureFavouredSkill: "stealth", cultureProficiency: "bows", extraProficiency: "spears", distinctiveFeatures: ["fair", "swift"], weapons: ["bow"], reward: { id: "keen", target: "bow" } });
    expect(op({ ...elf, state: { ...elf.state, blackShadow: 7 } }, { type: "blackShadowDay" }).character.state.shadow).toBe(2);

    const max = deriveStats(content, base).maxHope;
    const doomed = op({ ...stricken, state: { ...stricken.state, shadow: max - 2 } }, { type: "blackShadowDay" });
    expect(doomed.character.state).toMatchObject({ dying: true, blackShadow: 0 });
    expect(doomed.events).toContainEqual({ code: "blackShadowFatal" });

    expect(op(stricken, { type: "blackShadowCured" }).character.state).toMatchObject({ blackShadow: 0, conditions: [] });
    expect(applyOperation(content, base, { type: "blackShadowDay" })).toEqual({ error: "invalid" });
  });
});
