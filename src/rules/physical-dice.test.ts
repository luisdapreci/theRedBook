import { afterEach, describe, expect, it, vi } from "vitest";
import { getCoreContent, getTables } from "@/content";
import { createCharacter, deriveStats } from "./character";
import { evaluateTest, EYE, featDiceCount, GANDALF, successDiceCount, type AskDice, type DiceFaces, type DiceRequest } from "./dice";
import { enterTable, enterNamelessThing, tableRow } from "./tools";
import { enterHoard, evaluateHoard, blessingFor } from "./treasure";
import { enterEvent, journeySchema, journeyWound } from "./activities";
import { encounterSchema, enterInjury, enterWound, foeAttackRoll, injuryFace, newFoe, woundFromDice } from "./combat";
import { foeActionSchema, resolveFoeAction } from "./combat-actions";
import { fellAbilitySchema, resolveFellAbility } from "./fell-abilities";
import { campaignStateSchema } from "@/lib/campaign";
import { majorEventFor } from "./lifepath";
import { collectConsequences, ConsequenceDice, validateConsequences } from "./physical-consequences";

afterEach(() => vi.restoreAllMocks());

function script(...values: DiceFaces[]) {
  const requests: DiceRequest[] = [];
  const ask: AskDice = async (request) => {
    requests.push(request);
    const value = values.shift();
    if (!value) throw new Error("Unexpected dice request");
    expect(value.featDice).toHaveLength(request.feat ?? 0);
    expect(value.successDice).toHaveLength(request.success ?? 0);
    return value;
  };
  return { ask, requests, remaining: values };
}
const f = (...featDice: number[]): DiceFaces => ({ featDice, successDice: [] });
const s = (...successDice: number[]): DiceFaces => ({ featDice: [], successDice });
const hero = () => createCharacter(getCoreContent(), {
  name: "Test", cultureId: "hobbits", attributeSet: 0, cultureFavouredSkill: "stealth", cultureProficiency: "bows", extraProficiency: "swords",
  distinctiveFeatures: ["merry", "rustic"], callingId: "warden", callingFavouredSkills: ["healing", "insight"], skillRaises: {}, proficiencyRaises: {},
  weapons: ["bow"], armour: null, helm: false, shield: null, usefulItems: [], virtue: { id: "confidence" }, reward: { id: "keen", target: "bow" },
});

describe("physical table and follow-up dice", () => {
  it("uses the actual kept Feat face for table lookup", async () => {
    const table = getTables().rolls.find((table) => table.die === "feat")!;
    const dice = script(f(EYE, GANDALF));
    expect(await enterTable(table, "favoured", dice.ask)).toEqual({ value: GANDALF, row: tableRow(table, GANDALF) });
    expect(dice.remaining).toHaveLength(0);
  });

  it("requests discoveries only for triggering symbols and calculates value", async () => {
    const dice = script({ featDice: [EYE, GANDALF], successDice: [4] }, s(2, 6));
    const rng = vi.spyOn(crypto, "getRandomValues");
    const result = await enterHoard("lesser", 3, dice.ask);
    expect(result.value).toBe(12);
    expect(result.finds).toEqual([{ onEye: true, die: 2, nature: "artefact", greedShadow: 1 }, { onEye: false, die: 6, nature: "famous", greedShadow: 0 }]);
    expect(rng).not.toHaveBeenCalled();
    expect(() => evaluateHoard("lesser", 3, { featDice: [EYE, GANDALF], successDice: [4] }, [2])).toThrow();
    const plain = script({ featDice: [2, 4], successDice: [1] });
    expect((await enterHoard("lesser", 2, plain.ask)).finds).toEqual([]);
    expect(plain.requests).toHaveLength(1);
  });

  it("derives a journey's Feat pool after the role die", async () => {
    const dice = script(s(3), f(2, GANDALF));
    const result = await enterEvent("wild", (role) => role === "look-out", dice.ask);
    expect(result).toMatchObject({ targetDie: 3, role: "look-out", region: "border", face: GANDALF, event: "joyfulSight" });
    expect(dice.requests.map((request) => [request.feat ?? 0, request.success ?? 0])).toEqual([[0, 1], [2, 0]]);
    const solo = script(f(5));
    expect((await enterEvent("wild", () => false, solo.ask, 0, false, true)).targetDie).toBe(0);
  });

  it("keeps injury ranking distinct from a normal test and cancels opposing modifiers", async () => {
    expect(injuryFace("moderate", [2, 9])).toBe(2);
    expect(injuryFace("grievous", [2, 9])).toBe(9);
    expect(injuryFace("moderate", [EYE, GANDALF])).toBe(GANDALF);
    const dice = script(f(4));
    expect((await enterWound(dice.ask, true, true)).severity).toEqual(woundFromDice([4]));
  });

  it("collects a wound only when a physical injury calls for it", async () => {
    const character = hero();
    character.state.endurance = 3;
    const dice = script(f(5), f(2));
    const result = await enterInjury(character, "fire", "severe", dice.ask);
    expect(result.operation).toEqual({ type: "injury", source: "fire", level: "severe", roll: 5, severity: woundFromDice([2]) });
    expect(character.state.endurance).toBe(3);
    const safe = script(f(GANDALF));
    expect((await enterInjury(character, "fire", "severe", safe.ask)).dice.wound).toBeUndefined();
  });

  it("maps creation symbols and blessing pairs explicitly", () => {
    expect(majorEventFor(EYE)).toBe("hounded");
    expect(majorEventFor(1)).toBe("destitute");
    expect(majorEventFor(10)).toBe("blessed");
    expect(majorEventFor(GANDALF)).toBe("favoured-by-gandalf");
    expect(blessingFor(6, 6)).toBe("lore");
    expect(() => blessingFor(0, 1)).toThrow();
  });

  it("asks again for duplicate creature attacks and abilities without random replacements", async () => {
    const tables = getTables().namelessThing;
    const abilityFaces = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, EYE, GANDALF].filter((face) => {
      const value = face === EYE ? tables.abilities.eye : face === GANDALF ? tables.abilities.gandalf : tables.abilities.rows[face - 1];
      return !tables.always.includes(value);
    });
    const stats = tables.stats.gandalf;
    const firstAttack = 1;
    const secondAttack = tables.attacks.findIndex((attack) => attack.name !== tables.attacks[0].name) + 1;
    const abilities = abilityFaces.slice(0, stats.abilities);
    const dice = script(f(GANDALF), s(firstAttack), s(firstAttack), s(secondAttack), f(abilities[0]), f(abilities[0]), ...abilities.slice(1).map((face) => f(face)),
      { featDice: [1, 2, 3, 4], successDice: [1, 2, 3] });
    const rng = vi.spyOn(crypto, "getRandomValues");
    const result = await enterNamelessThing(tables, dice.ask);
    expect(new Set(result.attacks.map((attack) => attack.name)).size).toBe(2);
    expect(new Set(result.abilities).size).toBe(stats.abilities + tables.always.length);
    expect(dice.requests.filter((request) => request.duplicate)).toHaveLength(2);
    expect(dice.remaining).toHaveLength(0);
    expect(rng).not.toHaveBeenCalled();
  });
});

describe("authoritative physical consequences", () => {
  it("collects every target before committing a multi-target Fell Ability", async () => {
    const content = getCoreContent();
    const enemy = { ...content.adversaries[0], id: "smoke-test", hate: 6, abilities: [{ id: "breath-of-smoke", name: "Smoke", text: "Test", value: "severe" as const }] };
    const testContent = { ...content, adversaries: [enemy] };
    const first = hero();
    const second = hero();
    first.state.stance = second.state.stance = "open";
    first.state.endurance = 2;
    const one = "00000000-0000-4000-8000-000000000001";
    const two = "00000000-0000-4000-8000-000000000002";
    const instanceId = "00000000-0000-4000-8000-000000000003";
    const encounter = encounterSchema.parse({ instanceId, round: 1, foes: [newFoe(enemy, "smoke")] });
    const action = fellAbilitySchema.parse({ instanceId, round: 1, foeUid: "smoke", abilityId: "breath-of-smoke" });
    const resolve = (physical: Record<string, number[]>) => resolveFellAbility(testContent, { [one]: first, [two]: second }, encounter, { ...action, physical });
    const dice = script(f(EYE), f(3), f(GANDALF));
    const evidence = await collectConsequences(dice.ask, resolve);
    expect(Object.keys(evidence)).toEqual([`injury:${one}`, `injury:${one}.wound`, `injury:${two}`]);
    const result = resolve(evidence);
    if ("error" in result) throw new Error(result.error);
    expect(result.heroes[one].state).toMatchObject({ endurance: 0, wounded: true, injuryDays: 3 });
    expect(result.heroes[two].state.endurance).toBe(second.state.endurance);
    expect(first.state.endurance).toBe(2);
    expect(encounter.foes[0].spent).toBe(0);
    expect(validateConsequences(() => resolve({ [`injury:${one}`]: [EYE], [`injury:${one}.wound`]: [3] }))).toEqual({ error: "invalid" });
  });

  it("gathers distinct physical evidence for repeated Fiery Blows", async () => {
    const content = getCoreContent();
    const enemy = content.adversaries.find((entry) => entry.id === "zoril")!;
    const character = hero();
    character.state.stance = "open";
    const characterId = "00000000-0000-4000-8000-000000000001";
    const instanceId = "00000000-0000-4000-8000-000000000002";
    const foe = newFoe(enemy, "fire");
    const encounter = encounterSchema.parse({ instanceId, round: 1, foes: [foe] });
    const options = foeAttackRoll(enemy, foe, enemy.attacks[0], { characterId, character, derived: deriveStats(content, character), runeShield: false }, encounter).options;
    const dice = { featDice: Array(featDiceCount(options)).fill(EYE), successDice: Array(successDiceCount(options)).fill(6) };
    expect(evaluateTest(options, dice).icons).toBeGreaterThanOrEqual(2);
    const action = foeActionSchema.parse({ kind: "attack", instanceId, round: 1, foeUid: foe.uid, expectedFoe: foe, targetId: characterId, label: "Test", fieryBlows: 2, dice: { options, ...dice } });
    const resolve = (physical: Record<string, number[]>) => resolveFoeAction(content, { [characterId]: character }, encounter, campaignStateSchema.parse({}), { ...action, physical });
    const ask: AskDice = async (request) => ({ featDice: Array(request.feat).fill(GANDALF), successDice: [] });
    const rng = vi.spyOn(crypto, "getRandomValues");
    const physical = await collectConsequences(ask, resolve);
    expect(Object.keys(physical)).toEqual([`fire:${characterId}:0`, `fire:${characterId}:1`]);
    const result = resolve(physical);
    if ("error" in result) throw new Error(result.error);
    expect(result.heroes[characterId].state.endurance).toBe(character.state.endurance - enemy.attacks[0].damage);
    expect(rng).not.toHaveBeenCalled();
  });

  it("collects deterministic evidence and rejects missing, extra and wrong-count faces", async () => {
    const character = hero();
    character.state.endurance = 1;
    const resolve = (physical: Record<string, number[]>) => {
      const dice = new ConsequenceDice(physical);
      const operation = dice.injury("fire:hero:0", character, "fire", "severe");
      dice.finish();
      return operation;
    };
    const rng = vi.spyOn(crypto, "getRandomValues");
    const dice = script(f(4), f(3));
    const evidence = await collectConsequences(dice.ask, resolve);
    expect(evidence).toEqual({ "fire:hero:0": [4], "fire:hero:0.wound": [3] });
    expect(validateConsequences(() => resolve(evidence))).toMatchObject({ type: "injury", roll: 4, severity: woundFromDice([3]) });
    const invalid: Record<string, number[]>[] = [{}, { "fire:hero:0": [4] }, { ...evidence, unused: [1] }, { ...evidence, "fire:hero:0": [1, 2] }];
    for (const bad of invalid) {
      expect(validateConsequences(() => resolve(bad))).toEqual({ error: "invalid" });
    }
    expect(rng).not.toHaveBeenCalled();
    expect(character.state.endurance).toBe(1);
  });

  it("uses supplied journey wound severity instead of a server random roll", () => {
    const character = hero();
    const journey = journeySchema.parse({ from: "", to: "", hexes: 1, season: "spring", region: "wild",
      event: { role: "scout", face: EYE, kind: "terribleMisfortune", result: { passed: false, icons: 0, by: "hero" }, targetId: "hero" } });
    expect(journeyWound(journey, character, { "wound:hero": [4] })).toEqual({ type: "wound", severity: woundFromDice([4]) });
    expect(validateConsequences(() => journeyWound(journey, character, {}))).toEqual({ error: "invalid" });
  });
});
