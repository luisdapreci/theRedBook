import { describe, expect, it, vi } from "vitest";
import * as combatRules from "./combat";
import { getCoreContent } from "@/content";
import { createCharacter, deriveStats, resolveAttackWeapon, type Character } from "./character";
import type { Creation } from "./creation";
import { EYE, GANDALF, rollTest, type Rng } from "./dice";
import { buildRoll, analyzeAttack } from "./rolls";
import { foeActionSchema, heroAttackSchema, heroProtectionSchema, heroTaskSchema, resolveFoeAction, resolveHeroAttack, resolveHeroProtection, resolveHeroTask } from "./combat-actions";
import { campaignStateSchema } from "@/lib/campaign";
import { famousItemSchema, luminescenceGuards } from "./treasure";
import { applyOperation, type Operation } from "./operations";
import { fellAbilitySupport, resolveFellAbility, SUPPORT_LEVELS } from "./fell-abilities";
import {
  analyzeFoeAttack,
  applyEncounterAction,
  damageFoe,
  encounterSchema,
  engagedBy,
  foeAttackRoll,
  foeProtectionRoll,
  injuryRoll,
  newFoe,
  rallied,
  resolveFoeProtection,
  rollWoundSeverity,
  TASK_SKILL,
  type Encounter,
  type EncounterAction,
} from "./combat";

const content = getCoreContent();
const adv = (id: string) => content.adversaries.find((a) => a.id === id)!;

const base: Creation = {
  name: "Test",
  cultureId: "hobbits",
  attributeSet: 0, // STR 3 HEART 6 WITS 5
  cultureFavouredSkill: "stealth",
  cultureProficiency: "bows",
  extraProficiency: "swords",
  distinctiveFeatures: ["merry", "rustic"],
  callingId: "warden",
  callingFavouredSkills: ["healing", "insight"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["bow", "short-sword"],
  armour: "leather-corslet",
  helm: true,
  shield: "buckler",
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "close-fitting", target: "armour" },
};
const make = (patch: Partial<Creation> = {}) => createCharacter(content, { ...base, ...patch });
const op = (c: Character, o: Operation) => {
  const r = applyOperation(content, c, o);
  if ("error" in r) throw new Error(r.error);
  return r;
};
function fixed(feat: number[], success: number[] = []): Rng {
  const values = [...feat.map((f) => (f - 0.5) / 12), ...success.map((s) => (s - 0.5) / 6)];
  let i = 0;
  return () => values[i++];
}
const enc = (patch: Partial<Encounter> = {}): Encounter => ({ ...encounterSchema.parse({}), ...patch });
const act = (e: Encounter, a: EncounterAction) => {
  const r = applyEncounterAction(content, e, a);
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("hero attacks in combat (p. 96, 102-103)", () => {
  it("classifies ability support conservatively, including named source variants", () => {
    for (const foe of content.adversaries) for (const ability of foe.abilities) expect(SUPPORT_LEVELS).toContain(fellAbilitySupport(ability));
    expect(fellAbilitySupport(adv("great-orc-bodyguard").abilities.find((ability) => ability.id === "hideous-toughness")!)).toBe("calculated");
    expect(fellAbilitySupport(adv("elwen").abilities.find((ability) => ability.id === "strike-fear-elwen")!)).toBe("assisted");
    expect(fellAbilitySupport(adv("burzgul").abilities.find((ability) => ability.id === "orc-poison")!)).toBe("calculated");
    expect(fellAbilitySupport(adv("ash").abilities.find((ability) => ability.id === "savage-assault")!)).toBe("reference");
    expect(fellAbilitySupport({ id: "future-ability", name: "Future ability", text: "Unimplemented" })).toBe("reference");
  });

  it("lets Sure at the Mark pierce with a thrown stone only on the rune", () => {
    const hero = make();
    const rune = rollTest({ rating: 0, tn: 1 }, fixed([GANDALF]));
    const ten = rollTest({ rating: 0, tn: 1 }, fixed([10]));
    expect(analyzeAttack(content, hero, "unarmed", false, rune, false, "thrown")).toMatchObject({ piercingBlow: false, injury: null });
    hero.virtues.push({ id: "sure-at-the-mark" });
    expect(buildRoll(content, hero, { kind: "attack", weaponId: "unarmed", mode: "thrown", parry: 0 }).options.favoured).toBe(true);
    expect(analyzeAttack(content, hero, "unarmed", false, rune, false, "thrown")).toMatchObject({ piercingBlow: true, injury: 12, damage: 1, fendOff: 0 });
    expect(analyzeAttack(content, hero, "unarmed", false, ten, false, "thrown").piercingBlow).toBe(false);
    expect(analyzeAttack(content, hero, "unarmed", false, rune, false, "melee").piercingBlow).toBe(false);
  });

  it("uses thrown-spear ranged rules and qualities without granting melee effects", () => {
    const hero = make({ striderMode: true });
    hero.state.stance = "skirmish";
    hero.virtues.push({ id: "sure-at-the-mark" });
    hero.magicalItems.push(famousItemSchema.parse({ uid: "testspear", kind: "famous", name: "Spear", slot: "weapon", baseId: "spear", craftsmanship: "elven", qualities: [{ id: "straight-flight", active: true }, { id: "biting-dart", active: true }, { id: "cleaving", active: true }] }));
    const melee = resolveAttackWeapon(content, hero, "famous:testspear", "melee")!;
    const thrown = resolveAttackWeapon(content, hero, "famous:testspear", "thrown")!;
    expect(melee.enchanted).toEqual(["cleaving"]);
    expect(thrown.enchanted).toEqual(["straight-flight", "biting-dart"]);
    expect(thrown.def).toMatchObject({ ranged: true, grip: "one-handed" });
    const ranged = buildRoll(content, hero, { kind: "attack", weaponId: thrown.ref, mode: "thrown", parry: 0 }, { situation: -2 });
    expect(ranged.options).toMatchObject({ favoured: true, penaltyDice: 1 });
    const roll = rollTest({ rating: 0, tn: 1 }, () => 0.99);
    const result = analyzeAttack(content, hero, thrown.ref, true, roll, false, "thrown");
    expect(result).toMatchObject({ injury: 14, fendOff: 0, heavyBlow: hero.attributes.strength, enchanted: ["straight-flight", "biting-dart"] });
    expect(resolveAttackWeapon(content, hero, "sword", "thrown")).toBeUndefined();
    expect(resolveAttackWeapon(content, hero, "bow", "melee")).toBeUndefined();
  });

  it.each([true, false])("resolves a Skirmish escape without damage and consumes its action and prepared dice (success: %s)", (success) => {
    const characterId = "00000000-0000-4000-8000-000000000001";
    const instanceId = "00000000-0000-4000-8000-000000000002";
    const hero = make({ striderMode: true });
    hero.state.stance = "skirmish";
    hero.state.attackBonus = 2;
    const enemy = adv("goblin-archer");
    const encounter = enc({ instanceId, round: 1, foes: [{ ...newFoe(enemy, "goblin"), engaged: [characterId] }] });
    const choices = { spendHope: true, tn: success ? 1 : 40 };
    const request = { kind: "attack" as const, weaponId: "bow", parry: enemy.parry, escape: true, round: 1 };
    const options = buildRoll(content, hero, request, choices).options;
    expect(options.penaltyDice ?? 0).toBe(0);
    expect(options.bonusDice).toBe(2);
    expect(buildRoll(content, hero, { ...request, escape: false }, choices).options.penaltyDice).toBe(1);
    const dice = rollTest(options, () => 0.1);
    const action = heroAttackSchema.parse({ characterId, instanceId, round: 1, targetUid: "goblin", weaponId: "bow", escape: true, label: "Escape", choices, special: {}, dice: { options, featDice: dice.featDice, successDice: dice.successDice } });
    const resolved = resolveHeroAttack(content, hero, encounter, campaignStateSchema.parse({}), action);
    if ("error" in resolved) throw new Error(resolved.error);
    expect(resolved.encounter.escaped).toEqual(success ? [characterId] : []);
    expect(resolved.encounter.foes[0]).toMatchObject({ endurance: enemy.endurance, hate: enemy.hate, protection: [], engaged: success ? [] : [characterId] });
    expect(resolved.character.state).toMatchObject({ hope: hero.state.hope - 1, attackBonus: 0, stance: success ? "" : "skirmish" });
    expect(resolved.encounter.mainActions).toContain(characterId);
    expect(resolveHeroAttack(content, resolved.character, resolved.encounter, campaignStateSchema.parse({}), action)).toHaveProperty("error", success ? "notAllowed" : "mainActionUsed");
    expect(resolveHeroAttack(content, hero, encounter, campaignStateSchema.parse({}), { ...action, special: { ...action.special, pierce: true } })).toHaveProperty("error", "invalid");
    expect(resolveHeroAttack(content, hero, encounter, campaignStateSchema.parse({}), { ...action, weaponId: "short-sword" })).toHaveProperty("error", "notAllowed");
  });

  it("limits main tasks, preserves Royalty Revealed's secondary action, and validates Battle beneficiaries", () => {
    const characterId = "00000000-0000-4000-8000-000000000001";
    const companionId = "00000000-0000-4000-8000-000000000003";
    const instanceId = "00000000-0000-4000-8000-000000000002";
    const hero = make();
    hero.state.stance = "open";
    hero.virtues.push({ id: "royalty-revealed" });
    const choices = { tn: 1 };
    const options = buildRoll(content, hero, { kind: "skill", skill: "enhearten", task: "rally" }, choices).options;
    const dice = rollTest(options, () => 0.99);
    const action = heroTaskSchema.parse({ characterId, instanceId, round: 1, task: "rally", royalty: true, choices, label: "Royalty", dice: { options, featDice: dice.featDice, successDice: dice.successDice } });
    const encounter = enc({ instanceId, round: 1 });
    const result = resolveHeroTask(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), action);
    if ("error" in result) throw new Error(result.error);
    expect(result.encounter.mainActions).toEqual([]);
    expect(result.encounter.inspired).toBe(2);
    expect(resolveHeroTask(content, { [characterId]: result.character }, result.encounter, campaignStateSchema.parse({}), action)).toHaveProperty("error", "notAllowed");
    hero.skills.battle = 1;
    const battleOptions = buildRoll(content, hero, { kind: "skill", skill: "battle", task: "battle" }, choices).options;
    const battleDice = rollTest(battleOptions, () => 0.99);
    const battle = heroTaskSchema.parse({ ...action, task: "battle", royalty: false, battle: { effect: "advantage", targets: [characterId, companionId] }, dice: { options: battleOptions, featDice: battleDice.featDice, successDice: battleDice.successDice } });
    const prepared = resolveHeroTask(content, { [characterId]: hero, [companionId]: make() }, encounter, campaignStateSchema.parse({}), battle);
    if ("error" in prepared) throw new Error(prepared.error);
    expect(prepared.encounter.battleAttack).toEqual({ [characterId]: "advantage", [companionId]: "advantage" });
    expect(prepared.encounter.mainActions).toContain(characterId);
    expect(resolveHeroTask(content, { [characterId]: prepared.character, [companionId]: make() }, prepared.encounter, campaignStateSchema.parse({}), battle)).toHaveProperty("error", "mainActionUsed");
  });

  it("prepares task payment and effects together and rejects the wrong stance", () => {
    const characterId = "00000000-0000-4000-8000-000000000001";
    const instanceId = "00000000-0000-4000-8000-000000000002";
    const hero = make();
    hero.state.stance = "open";
    const choices = { spendHope: true, tn: 1 };
    const options = buildRoll(content, hero, { kind: "skill", skill: "enhearten", task: "rally" }, choices).options;
    const dice = rollTest(options, () => 0.6);
    const action = heroTaskSchema.parse({ characterId, instanceId, round: 1, task: "rally", label: "Rally", choices,
      dice: { options, featDice: dice.featDice, successDice: dice.successDice } });
    const encounter = enc({ instanceId, round: 1 });
    const result = resolveHeroTask(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), action);
    if ("error" in result) throw new Error(result.error);
    expect(result.character.state.hope).toBe(hero.state.hope - 1);
    expect(result.encounter.rally?.round).toBe(2);
    expect(hero.state.hope).toBe(deriveStats(content, hero).maxHope);
    expect(resolveHeroTask(content, { [characterId]: { ...hero, state: { ...hero.state, stance: "forward" } } }, encounter, campaignStateSchema.parse({}), action)).toHaveProperty("error", "notAllowed");
  });

  it("resolves shared Special Damage costs and resource spending together", () => {
    const character = make({ weapons: ["short-sword"], shield: "buckler" });
    const characterId = "00000000-0000-4000-8000-000000000001";
    const instanceId = "00000000-0000-4000-8000-000000000002";
    const enemy = adv("goblin-archer");
    const combat = enc({ instanceId, round: 1, foes: [{ ...newFoe(enemy, "goblin"), engaged: [characterId] }] });
    const choices = { spendHope: true, tn: 1 };
    const options = buildRoll(content, character, { kind: "attack", weaponId: "short-sword", parry: enemy.parry, targetMight: enemy.might, engagedBy: 1, rallied: false, snakeLike: false, round: 1 }, choices).options;
    const rolled = rollTest(options, fixed([8], [6, 6]));
    const action = heroAttackSchema.parse({ characterId, instanceId, round: 1, targetUid: "goblin", weaponId: "short-sword", label: "Attack", choices,
      dice: { options, featDice: rolled.featDice, successDice: rolled.successDice }, special: { fend: 1, thrust: ["goblin"] } });
    const result = resolveHeroAttack(content, character, combat, campaignStateSchema.parse({}), action);
    if ("error" in result) throw new Error(result.error);
    expect(result.character.state.hope).toBe(character.state.hope - 1);
    expect(result.encounter.fendOff[characterId]).toBe(2);
    expect(result.encounter.foes[0].pushed).toBe(true);
    expect(resolveHeroAttack(content, character, combat, campaignStateSchema.parse({}), { ...action, special: { ...action.special, heavy: 1 } })).toHaveProperty("error", "invalid");
    expect(character.state.hope).toBe(deriveStats(content, character).maxHope);
  });

  it("Forward gains (1d) in close combat only; Defensive loses (1d) per foe engaging", () => {
    const c = make();
    c.state.stance = "forward";
    expect(buildRoll(content, c, { kind: "attack", weaponId: "short-sword", parry: 0 }).options.bonusDice).toBe(1);
    expect(buildRoll(content, c, { kind: "attack", weaponId: "bow", parry: 0 }).options.bonusDice).toBe(0);
    c.state.stance = "defensive";
    expect(buildRoll(content, c, { kind: "attack", weaponId: "short-sword", parry: 0, engagedBy: 2 }).options.penaltyDice).toBe(2);
    c.state.stance = "rearward";
    expect(buildRoll(content, c, { kind: "attack", weaponId: "short-sword", parry: 0 }).notes.map((n) => n.code)).toContain("stance.rearwardRanged");
  });

  it("applies Rally, prepared dice, Snake-like Speed, advantages and Daunted", () => {
    const c = make();
    c.state.attackBonus = 2;
    const r = buildRoll(content, c, { kind: "attack", weaponId: "bow", parry: 0, rallied: true, snakeLike: true }, { situation: -1 });
    expect(r.options).toMatchObject({ bonusDice: 3, penaltyDice: 1, illFavoured: true });
    c.state.conditions = ["daunted"];
    const d = buildRoll(content, c, { kind: "skill", skill: "awe" }, { spendHope: true });
    expect(d.noHope).toBe(true);
    expect(d.hopeCost).toBe(0);
  });

  it("a smashed shield gives no Parry unless it carries a Reward", () => {
    const c = make();
    expect(deriveStats(content, c).shieldParry).toBe(1);
    c.state.conditions = ["shield-smashed"];
    expect(deriveStats(content, c).shieldParry).toBe(0);
    c.rewards.push({ id: "reinforced", target: "shield" });
    expect(deriveStats(content, c).shieldParry).toBe(2);
  });
});

describe("adversaries attacking (p. 98, 143-144)", () => {
  const target = (c: Character) => ({ characterId: "hero", character: c, derived: deriveStats(content, c), runeShield: false });

  it("waits until the next round for zero-Hate Weariness and honors all-roll darkness variants", () => {
    const chief = adv("great-orc-chief");
    let encounter = enc({ round: 1, foes: [{ ...newFoe(chief, "chieftain"), hate: 1 }] });
    encounter = act(encounter, { type: "spendHate", uid: "chieftain", points: 1 }).encounter;
    expect(foeProtectionRoll(chief, encounter.foes[0], 16).weary).toBe(false);
    expect(foeAttackRoll(chief, encounter.foes[0], chief.attacks[0], target(make()), encounter).options.weary).not.toBe(true);
    encounter = act(encounter, { type: "nextRound" }).encounter;
    expect(foeProtectionRoll(chief, encounter.foes[0], 16).weary).toBe(true);
    const allRolls = content.adversaries.find((enemy) => enemy.abilities.some((ability) => ability.id === "denizen-of-the-dark" && ability.value === "all-rolls"))!;
    expect(foeProtectionRoll(allRolls, newFoe(allRolls, "darkfoe"), 16, { dark: true }).favoured).toBe(true);
    expect(foeProtectionRoll(adv("orc-veteran"), newFoe(adv("orc-veteran"), "veteran"), 16, { dark: true }).favoured).not.toBe(true);
  });

  it("resolves foe Hate spending, damage and pending Protection in one plan", () => {
    const characterId = "00000000-0000-4000-8000-000000000001";
    const instanceId = "00000000-0000-4000-8000-000000000002";
    const hero = make();
    const soldier = adv("orc-soldier");
    const foe = newFoe(soldier, "soldier");
    const encounter = enc({ instanceId, round: 1, foes: [foe] });
    const options = foeAttackRoll(soldier, foe, soldier.attacks[0], { ...target(hero), characterId }, encounter, { spendHate: true }).options;
    const rolled = rollTest(options, () => 0.99);
    const action = foeActionSchema.parse({ kind: "attack", instanceId, round: 1, foeUid: foe.uid, expectedFoe: foe, targetId: characterId, spendHate: true,
      label: "Attack", dice: { options, featDice: rolled.featDice, successDice: rolled.successDice } });
    const result = resolveFoeAction(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), action);
    if ("error" in result) throw new Error(result.error);
    expect(result.encounter.foes[0].hate).toBe(foe.hate - 1);
    expect(result.heroes[characterId].state.endurance).toBe(hero.state.endurance - soldier.attacks[0].damage);
    expect(foe.hate).toBe(soldier.hate);
    expect(resolveFoeAction(content, { [characterId]: hero }, { ...encounter, round: 2 }, campaignStateSchema.parse({}), action)).toHaveProperty("error", "conflict");
  });

  it("applies Fend Off Parry and Shield Thrust's die penalty only for the current round", () => {
    const soldier = adv("orc-soldier");
    const hero = make();
    let encounter = enc({ round: 1, foes: [newFoe(soldier, "testfoe")] });
    encounter = act(encounter, { type: "specialDamage", characterId: "hero", parry: 2, pushed: ["testfoe"] }).encounter;
    const attack = foeAttackRoll(soldier, encounter.foes[0], soldier.attacks[0], target(hero), encounter);
    expect(attack.options.tn).toBe(deriveStats(content, hero).parry + 3);
    expect(attack.options.penaltyDice).toBe(1);
    expect(attack.options.weary).not.toBe(true);
    expect(foeProtectionRoll(soldier, encounter.foes[0], 16).penaltyDice).toBe(1);
    encounter = act(encounter, { type: "nextRound" }).encounter;
    expect(encounter.fendOff).toEqual({});
    expect(foeAttackRoll(soldier, encounter.foes[0], soldier.attacks[0], target(hero), encounter).options.penaltyDice).toBe(0);
  });

  it("TN is the hero's Parry plus shield, doubled against opening volleys", () => {
    const c = make();
    const soldier = adv("orc-soldier");
    const foe = newFoe(soldier, "abcd");
    const d = deriveStats(content, c);
    expect(foeAttackRoll(soldier, foe, soldier.attacks[0], target(c), enc({ round: 1 })).options.tn).toBe(d.parry + 1);
    const archer = adv("goblin-archer");
    expect(foeAttackRoll(archer, newFoe(archer, "abce"), archer.attacks[0], target(c), enc({ round: 0 })).options.tn).toBe(d.parry + 2);
  });

  it("follows the hero's stance and Protect Companion", () => {
    const c = make();
    const soldier = adv("orc-soldier");
    const foe = newFoe(soldier, "abcd");
    c.state.stance = "forward";
    expect(foeAttackRoll(soldier, foe, soldier.attacks[0], target(c), enc({ round: 1 })).options.bonusDice).toBe(1);
    c.state.stance = "defensive";
    const protectedRoll = foeAttackRoll(soldier, foe, soldier.attacks[0], target(c), enc({ round: 1, protect: [{ characterId: "hero", dice: 2 }] }));
    expect(protectedRoll.options.penaltyDice).toBe(3);
    c.state.stance = "rearward";
    expect(foeAttackRoll(soldier, foe, soldier.attacks[0], target(c), enc({ round: 1 })).reaches).toBe(false);
    const wolf = adv("wild-wolf");
    const leap = foeAttackRoll(wolf, newFoe(wolf, "abcf"), wolf.attacks[0], target(c), enc({ round: 1 }));
    expect(leap).toMatchObject({ reaches: true, hateCost: 1 });
  });

  it("Hatred, Denizen of the Dark, Fierce Folk and no Hate", () => {
    const dwarf = make({ cultureId: "dwarves", cultureFavouredSkill: "craft", cultureProficiency: "axes", extraProficiency: "bows", distinctiveFeatures: ["proud", "stern"], weapons: ["axe", "bow"], shield: null });
    const troll = adv("stone-troll-robber");
    expect(foeAttackRoll(troll, newFoe(troll, "abcd"), troll.attacks[0], target(dwarf), enc({ round: 1 })).options.favoured).toBe(true);
    const wight = adv("barrow-wight");
    const foe = newFoe(wight, "abce");
    expect(foeAttackRoll(wight, foe, wight.attacks[0], target(make()), enc({ round: 1, light: "darkness" })).options.favoured).toBe(true);
    foe.hate = 0;
    expect(foeAttackRoll(wight, foe, wight.attacks[0], target(make()), enc({ round: 1 })).options.weary).toBe(true);
    const raider = adv("southerner-raider");
    const fierce = foeAttackRoll(raider, newFoe(raider, "abcf"), raider.attacks[0], target(make()), enc({ round: 1 }), { fierce: true, spendHate: true });
    expect(fierce).toMatchObject({ hateCost: 2, options: { favoured: true, bonusDice: 2 } });
  });

  it("the Eye or a 10 is a Piercing Blow; Pierce adds +2 per icon", () => {
    const soldier = adv("orc-soldier");
    const spear = soldier.attacks[1];
    const eye = rollTest({ rating: 2, tn: 5, side: "shadow" }, fixed([EYE], [3, 3]));
    expect(analyzeFoeAttack(soldier, spear, eye)).toMatchObject({ hit: true, piercing: true, injury: 14 });
    const eight = rollTest({ rating: 2, tn: 5, side: "shadow" }, fixed([8], [6, 2]));
    expect(analyzeFoeAttack(soldier, spear, eight)).toMatchObject({ piercing: false, pierceIcons: 1, heavyBlow: 3 });
    expect(rollTest({ rating: 0, tn: 30, side: "shadow" }, fixed([GANDALF])).passed).toBe(false);
  });
});

describe("enchanted combat effects", () => {
  const characterId = "00000000-0000-4000-8000-000000000001";
  const instanceId = "00000000-0000-4000-8000-000000000002";
  const enemy = adv("great-orc-chief");
  const enchantedHero = (qualities: string[], baseId = "bow") => {
    const hero = make();
    hero.magicalItems.push(famousItemSchema.parse({ uid: "auditweapon", kind: "famous", name: "Test weapon", slot: "weapon", baseId,
      craftsmanship: baseId === "bow" ? "elven" : "dwarven", banes: baseId === "bow" ? ["orcs"] : [], qualities: qualities.map((id) => ({ id, active: true })) }));
    return hero;
  };
  const attack = (hero: Character, bane: boolean, face = 8) => {
    const encounter = enc({ instanceId, round: 1, foes: [newFoe(enemy, "chief")] });
    const choices = { tn: 1 };
    const options = buildRoll(content, hero, { kind: "attack", weaponId: "famous:auditweapon", bane, parry: enemy.parry, targetMight: enemy.might,
      engagedBy: 0, rallied: false, snakeLike: false, round: 1 }, choices).options;
    const dice = rollTest(options, fixed([face], Array(options.rating).fill(4)));
    const action = heroAttackSchema.parse({ characterId, instanceId, round: 1, targetUid: "chief", weaponId: "famous:auditweapon", bane, choices,
      label: "Attack", dice: { options, featDice: dice.featDice, successDice: dice.successDice }, special: {} });
    const result = resolveHeroAttack(content, hero, encounter, campaignStateSchema.parse({}), action);
    if ("error" in result) throw new Error(result.error);
    return result.encounter.foes[0];
  };

  const resolve = (hero: Character, encounter: Encounter, targetUid: string, special = {}, cleaving = false, face = GANDALF) => {
    const foe = encounter.foes.find((entry) => entry.uid === targetUid)!;
    const definition = adv(foe.adversaryId);
    const choices = { tn: 1 };
    const request = { kind: "attack" as const, weaponId: "famous:auditweapon", parry: definition.parry, targetMight: definition.might,
      engagedBy: engagedBy(encounter, characterId), rallied: rallied(encounter, hero.state.stance), snakeLike: foe.snakeLike, round: encounter.round, battle: encounter.battleAttack[characterId] };
    const options = buildRoll(content, hero, request, choices).options;
    const dice = rollTest(options, fixed([face], Array(options.rating).fill(6)));
    const input = heroAttackSchema.parse({ characterId, instanceId, round: encounter.round, targetUid, weaponId: request.weaponId, choices, special, cleaving,
      label: "Attack", dice: { options, featDice: dice.featDice, successDice: dice.successDice } });
    return resolveHeroAttack(content, hero, encounter, campaignStateSchema.parse({}), input);
  };

  it("grants one same-round Cleaving follow-up after a confirmed kill, not an Endurance knockout", () => {
    const hero = enchantedHero(["cleaving"], "short-sword");
    const soldier = adv("orc-soldier");
    const encounter = enc({ instanceId, round: 1, foes: ["firstfoe", "secondfoe"].map((uid) => ({ ...newFoe(soldier, uid), engaged: [characterId] })) });
    const first = resolve(hero, encounter, "firstfoe");
    if ("error" in first) throw new Error(first.error);
    expect(first.encounter.cleaving[characterId]).toBeUndefined();
    const killed = act(first.encounter, { type: "foeProtection", uid: "firstfoe", index: 0, passed: false }).encounter;
    expect(killed.cleaving[characterId]).toMatchObject({ weaponId: "famous:auditweapon", defeated: "firstfoe", round: 1 });
    expect(resolve(first.character, killed, "secondfoe")).toHaveProperty("error", "mainActionUsed");
    const follow = resolve(first.character, killed, "secondfoe", {}, true);
    if ("error" in follow) throw new Error(follow.error);
    expect(follow.encounter.cleaving[characterId]).toBeUndefined();
    expect(resolve(follow.character, follow.encounter, "secondfoe", {}, true)).toHaveProperty("error", "notAllowed");
    expect(act(killed, { type: "nextRound" }).encounter.cleaving).toEqual({});
  });

  it("Hammering knocks down a surviving foe and standing costs one main action", () => {
    const hero = enchantedHero(["hammering"], "short-sword");
    hero.attributes.strength = 10;
    hero.proficiencies.swords = 2;
    const troll = adv("stone-troll-chief");
    const encounter = enc({ instanceId, round: 1, foes: [newFoe(troll, "troll")] });
    const hit = resolve(hero, encounter, "troll", { heavy: 2 }, false, 8);
    if ("error" in hit) throw new Error(hit.error);
    expect(hit.encounter.foes[0].knockedDown).toBe(true);
    const stood = act(hit.encounter, { type: "standUp", uid: "troll" }).encounter;
    expect(stood.foes[0]).toMatchObject({ knockedDown: false, attacksUsed: 1 });
    expect(applyEncounterAction(content, stood, { type: "standUp", uid: "troll" })).toHaveProperty("error", "notAllowed");
  });

  it("Hollow Steel grants one extra opening volley even when none are allowed, except when surprised", () => {
    const hero = enchantedHero(["hollow-steel"]);
    const item = hero.magicalItems[0];
    if (item.kind === "famous") item.craftsmanship = "numenorean";
    const encounter = enc({ instanceId, round: 0, volleys: 0, foes: [newFoe(enemy, "chief")] });
    const shot = resolve(hero, encounter, "chief");
    if ("error" in shot) throw new Error(shot.error);
    expect(shot.encounter.volleysUsed[characterId]).toBe(1);
    expect(resolve(shot.character, shot.encounter, "chief")).toHaveProperty("error", "volleyLimit");
    expect(resolve(hero, { ...encounter, heroesSurprised: true }, "chief")).toHaveProperty("error", "heroesSurprised");
  });

  it("Luminescence protects the company only while an active matching Bane weapon is carried", () => {
    const hero = enchantedHero(["luminescence"], "short-sword");
    const item = hero.magicalItems[0];
    if (item.kind !== "famous") throw new Error("Famous weapon expected");
    item.craftsmanship = "elven";
    item.banes = ["orcs"];
    expect(luminescenceGuards(content, [hero], [enemy])).toBe(true);
    expect(luminescenceGuards(content, [hero], [adv("wild-wolf")])).toBe(false);
    item.banes = ["spiders"];
    expect(luminescenceGuards(content, [hero], [adv("large-spider")])).toBe(true);
    item.equipped = false;
    expect(luminescenceGuards(content, [hero], [adv("large-spider")])).toBe(false);
  });

  it("applies Biting Dart and Gleam of Terror Hate loss", () => {
    expect(attack(enchantedHero(["biting-dart"]), false).hate).toBe(enemy.hate - 1);
    expect(attack(enchantedHero(["biting-dart"]), true).hate).toBe(enemy.hate - 3);
    expect(attack(enchantedHero(["gleam-of-terror"], "short-sword"), false).hate).toBe(enemy.hate - 2);
  });

  it("Foe-slaying makes Bane Protection Ill-favoured or wounds an already Ill-favoured target", () => {
    const hero = enchantedHero(["foe-slaying"]);
    expect(attack(hero, true, GANDALF).protection[0].illFavoured).toBe(true);
    expect(attack(hero, false, GANDALF).protection[0].illFavoured).toBe(false);
    hero.virtues.push({ id: "fierce-shot" });
    expect(attack(hero, true, GANDALF)).toMatchObject({ wounds: 1, protection: [] });
  });

  it("Straight Flight ignores complications without cancelling other penalties or advantages", () => {
    const hero = enchantedHero(["straight-flight"]);
    const request = { kind: "attack" as const, weaponId: "famous:auditweapon", parry: 0 };
    expect(buildRoll(content, hero, request, { situation: -2, penaltyDice: 1 }).options.penaltyDice).toBe(1);
    expect(buildRoll(content, hero, request, { situation: 2 }).options.bonusDice).toBe(2);
  });
});

describe("damaging adversaries (p. 143, 151, 154)", () => {
  it("drops at zero Endurance; Piercing Blows queue a Protection roll; Might Wounds slay", () => {
    const chief = adv("great-orc-chief");
    let foe = newFoe(chief, "abcd");
    foe = damageFoe(chief, foe, 5, 16).foe;
    expect(foe).toMatchObject({ endurance: 43, protection: [{ injury: 16, toughness: false }] });
    foe = resolveFoeProtection(chief, foe, 0, false).foe;
    expect(foe).toMatchObject({ wounds: 1, out: false, protection: [] });
    foe = resolveFoeProtection(chief, { ...foe, protection: [{ injury: 16, toughness: false, illFavoured: false }] }, 0, false).foe;
    expect(foe).toMatchObject({ wounds: 2, out: true });
    expect(damageFoe(chief, newFoe(chief, "abce"), 48, null).foe.out).toBe(true);
  });

  it("Hideous Toughness turns a killing blow into a Piercing Blow and restores Endurance", () => {
    const troll = adv("stone-troll-chief");
    const hurt = { ...newFoe(troll, "abcd"), endurance: 5 };
    const r = damageFoe(troll, hurt, 9, null, false, { weaponInjury: 14 });
    expect(r.events).toEqual(["hideousToughness"]);
    expect(r.foe).toMatchObject({ endurance: 5, out: false, protection: [{ toughness: true, injury: 14 }] });
    expect(resolveFoeProtection(troll, r.foe, 0, true).foe.endurance).toBe(35);
    expect(damageFoe(troll, hurt, 9, null).error).toBe("invalid");
  });

  it("enforces Dwimmerlaik exceptions, toughness and uncancellable Bane wounds", () => {
    const ringwraith = adv("ringwraith");
    const foe = newFoe(ringwraith, "wraith");
    expect(damageFoe(ringwraith, foe, 10, 16).foe).toEqual(foe);
    for (const source of ["magical", "fire"] as const) {
      expect(damageFoe(ringwraith, foe, 5, null, false, { source }).foe.endurance).toBe(foe.endurance - 5);
      const hit = damageFoe(ringwraith, { ...foe, endurance: 2 }, 5, null, false, { source, weaponInjury: 14 });
      expect(hit.foe.protection[0]).toMatchObject({ injury: 14, toughness: true });
      expect(resolveFoeProtection(ringwraith, hit.foe, 0, true).foe.endurance).toBe(Math.ceil(ringwraith.endurance / 2));
    }
    const hit = damageFoe(ringwraith, foe, 1, 16, false, { source: "magical", undeadBane: true });
    const wounded = resolveFoeProtection(ringwraith, hit.foe, 0, false).foe;
    expect(applyEncounterAction(content, enc({ foes: [wounded] }), { type: "deathless", uid: foe.uid })).toEqual({ error: "notAllowed" });
    const ordinaryWound = { ...wounded, uncancellableWounds: 0 };
    const healed = act(enc({ foes: [ordinaryWound] }), { type: "deathless", uid: foe.uid }).encounter.foes[0];
    expect(healed.wounds).toBe(ordinaryWound.wounds - 1);
    expect(healed.hate).toBe(ordinaryWound.hate - 1);
  });

  it("encounter actions: foes, Intimidate, Rally, rounds, Deathless, Yell, Riddle", () => {
    let e = enc();
    e = act(e, { type: "addFoes", adversaryId: "orc-soldier", count: 2, uids: ["aaaa", "bbbb"] }).encounter;
    e = act(e, { type: "addFoes", adversaryId: "goblin-archer", count: 1, uids: ["cccc"] }).encounter;
    e = act(e, { type: "addFoes", adversaryId: "great-orc-chief", count: 1, uids: ["dddd"] }).encounter;
    e = act(e, { type: "addFoes", adversaryId: "barrow-wight", count: 1, uids: ["eeee"] }).encounter;
    expect(e.foes.map((f) => f.name)).toEqual(["Orc Soldier 1", "Orc Soldier 2", "Goblin Archer", "Great Orc Chief", "Barrow-wight"]);

    const scared = act(e, { type: "intimidate", icons: 0, magical: false }).encounter;
    expect(scared.foes.map((f) => f.weary)).toEqual([true, true, true, false, false]);
    expect(scared.foes[2].hate).toBe(1); // Craven loses 1 Hate
    expect(act(e, { type: "intimidate", icons: 2, magical: true }).encounter.foes.every((f) => f.weary)).toBe(true);

    e = act(e, { type: "rally", icons: 1 }).encounter;
    expect(rallied(e, "open")).toBe(false);
    e = act(e, { type: "nextRound" }).encounter;
    expect(rallied(e, "open")).toBe(true);
    expect(rallied(e, "defensive")).toBe(false);

    e = act(e, { type: "setFoe", uid: "aaaa", patch: { hate: 0 } }).encounter;
    e = act(e, { type: "nextRound" }).encounter;
    expect(e.foes[0].out).toBe(false); // Errata Craven no longer causes automatic flight.

    e = act(e, { type: "setFoe", uid: "bbbb", patch: { hate: 1, engaged: ["hero"] } }).encounter;
    expect(engagedBy(e, "hero")).toBe(1);
    e = act(e, { type: "yell", uid: "dddd" }).encounter;
    expect(e.foes.find((f) => f.uid === "bbbb")!.hate).toBe(2);

    e = act(e, { type: "hitFoe", uid: "eeee", damage: 30, injury: null, illFavoured: false, hate: 0, unarmed: false }).encounter;
    expect(e.foes[4].out).toBe(true);
    e = act(e, { type: "deathless", uid: "eeee" }).encounter;
    expect(e.foes[4]).toMatchObject({ out: false, endurance: 24, hate: 5 });
    expect(applyEncounterAction(content, e, { type: "riddle", uid: "eeee", points: 2 })).toEqual({ error: "notAllowed" });
  });
});

describe("F20 adversary corrections", () => {
  const characterId = "00000000-0000-4000-8000-000000000001";
  const instanceId = "00000000-0000-4000-8000-000000000002";
  function attackPlan(id: string, icons = true) {
    const enemy = adv(id);
    const hero = make();
    hero.state.stance = "open";
    const foe = newFoe(enemy, "testfoe");
    const encounter = enc({ instanceId, round: 1, foes: [foe] });
    const options = foeAttackRoll(enemy, foe, enemy.attacks[0], { characterId, character: hero, derived: deriveStats(content, hero), runeShield: false }, encounter).options;
    let first = true;
    const rolled = rollTest(options, () => {
      if (first) { first = false; return (EYE - 0.5) / 12; }
      return icons ? 0.99 : 0;
    });
    const action = foeActionSchema.parse({ kind: "attack", instanceId, round: 1, foeUid: foe.uid, expectedFoe: foe, targetId: characterId, label: "Source regression",
      dice: { options, featDice: rolled.featDice, successDice: rolled.successDice } });
    return { enemy, hero, foe, encounter, action, rolled };
  }

  it("spends one icon per Fiery Blow, never burns automatically, and permits repeated uses", () => {
    const injury = vi.spyOn(combatRules, "injuryOperation").mockReturnValue({ type: "injury", source: "fire", level: "severe", roll: 2 });
    try {
      for (const id of ["zoril", "udun-orc-fanatic", "udun-orc-fire-touched", "durins-bane", "ash-wraith", "thu-the-firespeaker"]) {
        injury.mockClear();
        const { enemy, hero, encounter, action, rolled } = attackPlan(id);
        const normal = resolveFoeAction(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), action);
        if ("error" in normal) throw new Error(normal.error);
        expect(normal.heroes[characterId].state.endurance, id).toBe(hero.state.endurance - enemy.attacks[0].damage);
        expect(injury).not.toHaveBeenCalled();
        const burnt = resolveFoeAction(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), { ...action, fieryBlows: 2 });
        if ("error" in burnt) throw new Error(burnt.error);
        expect(burnt.heroes[characterId].state.endurance, id).toBe(hero.state.endurance - enemy.attacks[0].damage - 4);
        expect(injury).toHaveBeenCalledTimes(2);
        expect(injury.mock.calls.every((call) => call[1] === "fire" && call[2] === enemy.attacks[0].fire)).toBe(true);
        expect(resolveFoeAction(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), { ...action, fieryBlows: rolled.icons + 1 })).toHaveProperty("error", "invalid");
        expect(resolveFoeAction(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), { ...action, fieryBlows: 1, heavy: rolled.icons })).toHaveProperty("error", "invalid");
      }
      for (const [id, icons] of [["orc-soldier", true], ["zoril", false]] as const) {
        const { hero, encounter, action } = attackPlan(id, icons);
        expect(resolveFoeAction(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), { ...action, fieryBlows: 1 })).toHaveProperty("error", "invalid");
      }
    } finally {
      injury.mockRestore();
    }
  });

  it("queues Burzgul's errata poison only as a consequence of a Wound", () => {
    const { hero, encounter, action } = attackPlan("burzgul");
    const hit = resolveFoeAction(content, { [characterId]: hero }, encounter, campaignStateSchema.parse({}), action);
    if ("error" in hit) throw new Error(hit.error);
    const target = hit.heroes[characterId];
    expect(target.state.poison).toBe("");
    expect(target.state.pending[0]).toMatchObject({ kind: "protection", poison: true });
    expect(op(target, { type: "resolveTest", index: 0, passed: true }).character.state.poison).toBe("");
    expect(op(target, { type: "resolveTest", index: 0, passed: false, severity: { kind: "moderate" } }).character.state.poison).toBe("severe");
  });

  it("uses errata Craven for both Orc Soldiers and their Drummer derivative", () => {
    for (const id of ["orc-soldier", "orc-drummer"]) {
      const foe = newFoe(adv(id), "testfoe");
      const intimidated = act(enc({ round: 1, foes: [foe] }), { type: "intimidate", icons: 0, magical: false }).encounter.foes[0];
      expect(intimidated.hate, id).toBe(foe.hate - 1);
      expect(act(enc({ round: 1, foes: [{ ...foe, hate: 0 }] }), { type: "nextRound" }).encounter.foes[0].out, id).toBe(false);
    }
  });

  it("gives Ash the inherited leap and once-per-round fire-related Hate loss", () => {
    const { hero, foe, encounter } = attackPlan("ash");
    hero.state.stance = "rearward";
    const leap = foeAttackRoll(adv("ash"), foe, adv("ash").attacks[0], { characterId, character: hero, derived: deriveStats(content, hero), runeShield: false }, encounter);
    expect(leap).toMatchObject({ reaches: true, hateCost: 1 });
    foe.engaged = [characterId];
    const action = { instanceId, round: 1, foeUid: foe.uid, abilityId: "fear-of-fire", asAttack: false };
    const used = resolveFellAbility(content, { [characterId]: hero }, encounter, action);
    if ("error" in used) throw new Error(used.error);
    expect(used.encounter.foes[0].hate).toBe(foe.hate - 1);
    expect(resolveFellAbility(content, { [characterId]: hero }, used.encounter, action)).toHaveProperty("error", "notAllowed");
  });

  it.each(["wight-king", "elwen"])("applies inherited Undead mechanics to %s without bypassing Bane exceptions", (id) => {
    const enemy = adv(id);
    const hero = make();
    const foe = newFoe(enemy, "testfoe");
    const encounter = enc({ instanceId, round: 1, foes: [foe] });
    expect(act(encounter, { type: "intimidate", icons: 2, magical: false }).encounter.foes[0].weary).toBe(false);
    expect(act(encounter, { type: "intimidate", icons: 2, magical: true }).encounter.foes[0].weary).toBe(true);
    const terror = resolveFellAbility(content, { [characterId]: hero }, encounter, { instanceId, round: 1, foeUid: foe.uid, abilityId: "thing-of-terror", asAttack: false });
    if ("error" in terror) throw new Error(terror.error);
    expect(terror.encounter.foes[0].hate).toBe(foe.hate);
    expect(terror.heroes[characterId].state.pending[0]).toMatchObject({ kind: "shadow", points: 3, source: "dread", onFail: "daunted" });
    const dead = damageFoe(enemy, foe, enemy.endurance, null).foe;
    expect(act(enc({ foes: [dead] }), { type: "deathless", uid: foe.uid }).encounter.foes[0]).toMatchObject({ endurance: enemy.endurance, out: false, hate: enemy.hate - 1 });
    const previouslyWounded = damageFoe(enemy, { ...foe, wounds: 1 }, enemy.endurance, null).foe;
    expect(act(enc({ foes: [previouslyWounded] }), { type: "deathless", uid: foe.uid }).encounter.foes[0]).toMatchObject({ endurance: enemy.endurance, wounds: 1, out: false });
    const lastHate = act(enc({ round: 1, foes: [{ ...dead, hate: 1 }] }), { type: "deathless", uid: foe.uid }).encounter;
    expect(foeProtectionRoll(enemy, lastHate.foes[0], 14).weary).toBe(false);
    expect(foeProtectionRoll(enemy, act(lastHate, { type: "nextRound" }).encounter.foes[0], 14).weary).toBe(true);
    const ordinaryWound = resolveFoeProtection(enemy, damageFoe(enemy, foe, 1, 14).foe, 0, false).foe;
    expect(act(enc({ foes: [ordinaryWound] }), { type: "deathless", uid: foe.uid }).encounter.foes[0]).toMatchObject({ endurance: enemy.endurance - 1, wounds: 0, out: false });
    const slainByBane = damageFoe(enemy, foe, enemy.endurance, null, false, { source: "magical", undeadBane: true }).foe;
    expect(applyEncounterAction(content, enc({ foes: [slainByBane] }), { type: "deathless", uid: foe.uid })).toHaveProperty("error", "notAllowed");
    const baneWound = resolveFoeProtection(enemy, damageFoe(enemy, foe, 1, 14, false, { source: "magical", undeadBane: true }).foe, 0, false).foe;
    expect(applyEncounterAction(content, enc({ foes: [baneWound] }), { type: "deathless", uid: foe.uid })).toHaveProperty("error", "notAllowed");
    expect(applyEncounterAction(content, enc({ foes: [{ ...foe, endurance: enemy.endurance - 1 }] }), { type: "deathless", uid: foe.uid })).toHaveProperty("error", "notAllowed");
  });
});

describe("hero side of a fight", () => {
  it("resolves a failed Protection roll into a Wound without replaying a consumed pending test", () => {
    const characterId = "00000000-0000-4000-8000-000000000001";
    const instanceId = "00000000-0000-4000-8000-000000000002";
    const hero = op(make(), { type: "takeHit", damage: 1, conditions: [], test: { kind: "protection", injury: 16, illFavoured: false, deadly: false, poison: true, from: "Orc" } }).character;
    const pending = hero.state.pending[0];
    if (pending.kind !== "protection") throw new Error("Protection expected");
    const options = buildRoll(content, hero, { kind: "protection", injury: 16, illFavoured: false, weary: pending.weary }).options;
    const rolled = rollTest(options, () => 0.01);
    const action = heroProtectionSchema.parse({ characterId, instanceId, round: 1, index: 0, pending: hero.state.pending, choices: {}, label: "Protection",
      dice: { options, featDice: rolled.featDice, successDice: rolled.successDice } });
    const encounter = enc({ instanceId, round: 1 });
    const result = resolveHeroProtection(content, hero, encounter, campaignStateSchema.parse({}), action);
    if ("error" in result) throw new Error(result.error);
    expect(result.character.state).toMatchObject({ pending: [], wounded: true, poison: "severe" });
    expect(resolveHeroProtection(content, result.character, encounter, campaignStateSchema.parse({}), action)).toHaveProperty("error", "conflict");
  });

  it("takes a hit, rolls the queued Protection test, and Orc-poison poisons on a Wound", () => {
    let c = make();
    const max = deriveStats(content, c).maxEndurance;
    c = op(c, { type: "takeHit", damage: 5, test: { kind: "protection", injury: 14, illFavoured: false, deadly: false, poison: true, from: "Goblin Archer" }, conditions: ["seized"] }).character;
    expect(c.state).toMatchObject({ endurance: max - 5, lastDamage: 5, conditions: ["seized"], pending: [{ kind: "protection", injury: 14 }] });
    const kb = op(c, { type: "knockback" }).character;
    expect(kb.state.endurance).toBe(max - 3);
    expect(applyOperation(content, kb, { type: "knockback" })).toEqual({ error: "noKnockback" });
    c = op(c, { type: "resolveTest", index: 0, passed: false, severity: { kind: "severe", days: 4 } }).character;
    expect(c.state).toMatchObject({ wounded: true, injuryDays: 4, poison: "severe", pending: [] });
    expect(applyOperation(content, c, { type: "shortRest" })).toEqual({ error: "poisonedNoRest" });
    c = op(c, { type: "curePoison" }).character;
    expect(c.state.poison).toBe("");
  });

  it("preserves already-Weary Protection tests and handles Knockback overkill", () => {
    const hero = make();
    hero.state.endurance = 5;
    const hit = op(hero, { type: "takeHit", damage: 7, conditions: [], test: { kind: "protection", injury: 16, deadly: false, poison: false, illFavoured: false, from: "" } }).character;
    expect(hit.state.pending[0]).toMatchObject({ weary: true });
    expect(op(hit, { type: "knockback" }).character.state.endurance).toBe(1);
    expect(buildRoll(content, hero, { kind: "protection", injury: 16 }).options.weary).toBe(true);
  });

  it("Strike Fear: a failed Shadow test leaves the hero Daunted; the end of combat clears it", () => {
    let c = op(make(), { type: "queueTest", test: { kind: "shadow", source: "dread", points: 3, onFail: "daunted", from: "Hound" } }).character;
    c = op(c, { type: "resolveTest", index: 0, passed: false, shadow: 3 }).character;
    expect(c.state).toMatchObject({ shadow: 3, conditions: ["daunted"] });
    c.state.stance = "forward";
    c = op(c, { type: "endCombat" }).character;
    expect(c.state).toMatchObject({ stance: "", conditions: [] });
  });

  it("sources of injury (p. 134)", () => {
    const c = make();
    c.state.endurance = 4;
    expect(op(c, { type: "injury", source: "falling", level: "severe", roll: 3 }).character.state.endurance).toBe(1);
    expect(op(c, { type: "injury", source: "fire", level: "severe", roll: GANDALF }).events.map((e) => e.code)).toEqual(["unscathed"]);
    const cold = op(c, { type: "injury", source: "cold", level: "grievous", roll: EYE }).character;
    expect(cold.state).toMatchObject({ endurance: 0, dying: true });
    const fall = op(c, { type: "injury", source: "falling", level: "grievous", roll: 8, severity: { kind: "moderate" } }).character;
    expect(fall.state).toMatchObject({ endurance: 0, wounded: true, dying: false });
    expect(applyOperation(content, c, { type: "injury", source: "falling", level: "grievous", roll: 8 })).toEqual({ error: "invalid" });
  });

  it("injury rolls: moderate keeps the less harmful die, grievous the worse", () => {
    expect(injuryRoll("moderate", fixed([9, 2]))).toBe(2);
    expect(injuryRoll("grievous", fixed([9, 2]))).toBe(9);
    expect(injuryRoll("moderate", fixed([EYE, GANDALF]))).toBe(GANDALF);
    expect(injuryRoll("grievous", fixed([EYE, 1]))).toBe(EYE);
  });

  it("orders wound severity by harm and cancels Favoured against Deadly Wound", () => {
    expect(rollWoundSeverity(true, false, fixed([8, 2]))).toEqual({ kind: "severe", days: 2 });
    expect(rollWoundSeverity(false, true, fixed([2, 8]))).toEqual({ kind: "severe", days: 8 });
    expect(rollWoundSeverity(true, false, fixed([EYE, GANDALF]))).toEqual({ kind: "moderate" });
    expect(rollWoundSeverity(false, true, fixed([GANDALF, EYE]))).toEqual({ kind: "grievous" });
    expect(rollWoundSeverity(true, true, fixed([3]))).toEqual({ kind: "severe", days: 3 });
  });
});

describe("combat Virtues (p. 81-89)", () => {
  const target = (c: Character) => ({ characterId: "hero", character: c, derived: deriveStats(content, c), runeShield: false });
  const withVirtue = (id: string) => {
    const c = make();
    c.virtues.push({ id });
    return c;
  };

  it("Small Folk and Durin's Way raise Parry against attacks", () => {
    const troll = adv("stone-troll-chief");
    const plain = foeAttackRoll(troll, newFoe(troll, "abcd"), troll.attacks[0], target(make()), enc({ round: 1 })).options.tn!;
    expect(foeAttackRoll(troll, newFoe(troll, "abcd"), troll.attacks[0], target(withVirtue("small-folk")), enc({ round: 1 })).options.tn).toBe(plain + 2);
    const soldier = adv("orc-soldier");
    const base = foeAttackRoll(soldier, newFoe(soldier, "abce"), soldier.attacks[0], target(withVirtue("durins-way")), enc({ round: 1 })).options.tn!;
    expect(foeAttackRoll(soldier, newFoe(soldier, "abce"), soldier.attacks[0], target(withVirtue("durins-way")), enc({ round: 1, cramped: true })).options.tn).toBe(base + 2);
  });

  it("Fierce Shot makes the foe's Protection Ill-favoured; Gleam of Wrath drains Hate; Royalty Revealed inspires next round", () => {
    let e = act(enc({ round: 2 }), { type: "addFoes", adversaryId: "orc-soldier", count: 1, uids: ["aaaa"] }).encounter;
    const r = act(e, { type: "hitFoe", uid: "aaaa", damage: 2, injury: 14, illFavoured: true, hate: 2, unarmed: false });
    e = r.encounter;
    expect(e.foes[0].protection).toEqual([{ injury: 14, toughness: false, illFavoured: true }]);
    expect(e.foes[0].hate).toBe(adv("orc-soldier").hate - 2);
    expect(r.events.map((x) => x.code)).toContain("gleamOfWrath");
    expect(act(e, { type: "royalty" }).encounter.inspired).toBe(3);
  });

  it("Defiance restores Endurance after a fight; limited Virtues count their uses", () => {
    const c = withVirtue("defiance");
    c.state.endurance = 5;
    const after = op(c, { type: "endCombat" });
    expect(after.character.state.endurance).toBe(5 + Math.max(c.attributes.heart, c.valour));
    expect(after.events.map((x) => x.code)).toContain("defiance");

    const dwarf = withVirtue("baruk-khazad");
    dwarf.state.stance = "forward";
    expect(buildRoll(content, dwarf, { kind: "attack", weaponId: "short-sword", parry: 0 }, { barukKhazad: true }).options.favoured).toBe(true);
    const used = op(dwarf, { type: "useVirtue", id: "baruk-khazad" }).character;
    expect(applyOperation(content, used, { type: "useVirtue", id: "baruk-khazad" })).toEqual({ error: "noUsesLeft" });
    expect(op(used, { type: "endCombat" }).character.state.virtueUses).toEqual({});

    const elf = withVirtue("elbereth-gilthoniel");
    elf.wisdom = 2;
    let spent = op(elf, { type: "useVirtue", id: "elbereth-gilthoniel" }).character;
    spent = op(spent, { type: "useVirtue", id: "elbereth-gilthoniel" }).character;
    expect(applyOperation(content, spent, { type: "useVirtue", id: "elbereth-gilthoniel" })).toEqual({ error: "noUsesLeft" });
    expect(op(spent, { type: "endCombat" }).character.state.virtueUses).toEqual({ "elbereth-gilthoniel": 2 });
    expect(op(spent, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character.state.virtueUses).toEqual({});
    expect(buildRoll(content, elf, { kind: "skill", skill: "lore" }, { inspiredBy: "elbereth-gilthoniel" }).options.inspired).toBe(true);
    expect(buildRoll(content, make(), { kind: "skill", skill: "lore" }, { inDark: true }).options.inspired).toBe(false);
    expect(buildRoll(content, withVirtue("dark-for-dark-business"), { kind: "skill", skill: "lore" }, { inDark: true }).options.inspired).toBe(true);
  });
});

describe("Errata and FAQ", () => {
  const target = (c: Character) => ({ characterId: "hero", character: c, derived: deriveStats(content, c), runeShield: false });

  it("Hideous Toughness ignores unarmed attacks; foes spend at most Might Hate per round", () => {
    let e = act(enc({ round: 1 }), { type: "addFoes", adversaryId: "stone-troll-chief", count: 1, uids: ["tttt"] }).encounter;
    const r = act(e, { type: "hitFoe", uid: "tttt", damage: 5, injury: null, unarmed: true });
    expect(r.events.map((x) => x.code)).toEqual(["unaffected"]);
    expect(r.encounter.foes[0].endurance).toBe(adv("stone-troll-chief").endurance);
    e = act(e, { type: "spendHate", uid: "tttt", points: 2 }).encounter;
    expect(applyEncounterAction(content, e, { type: "spendHate", uid: "tttt", points: 1 })).toEqual({ error: "hateLimit" });
    expect(act(e, { type: "spendHate", uid: "tttt", points: 1, loss: true }).encounter.foes[0].spent).toBe(2);
    expect(act(e, { type: "nextRound" }).encounter.foes[0].spent).toBe(0);
  });

  it("surprised foes lose (1d) in the first Close Quarters round; intimidated foes are Weary on Protection too", () => {
    const soldier = adv("orc-soldier");
    const foe = newFoe(soldier, "abcd");
    expect(foeAttackRoll(soldier, foe, soldier.attacks[0], target(make()), enc({ round: 1, surprised: true })).options.penaltyDice).toBe(1);
    expect(foeAttackRoll(soldier, foe, soldier.attacks[0], target(make()), enc({ round: 2, surprised: true })).options.penaltyDice).toBe(0);
    expect(foeProtectionRoll(soldier, { ...foe, weary: true }, 14).weary).toBe(true);
    expect(TASK_SKILL.protect).toBe("athletics");
  });

  it("Elven-skill needs a rank in the Skill; a Dagger can Pierce like a Sword; Hardiness uses WISDOM if higher", () => {
    const elf = make({ cultureId: "elves", cultureFavouredSkill: "lore", distinctiveFeatures: ["keen-eyed", "lordly"], weapons: ["sword"], armour: null, helm: false, shield: null, reward: { id: "keen", target: "sword" } });
    const unrated = (Object.entries(elf.skills).find(([, v]) => v === 0)?.[0] ?? "craft") as "craft";
    expect(buildRoll(content, elf, { kind: "skill", skill: unrated }).magicalSource).toBeUndefined();
    expect(buildRoll(content, elf, { kind: "skill", skill: "lore" }).magicalSource).toBe("elvenSkill");

    const hero = make();
    hero.gear.weapons.push("dagger");
    expect(analyzeAttack(content, hero, "dagger", false, rollTest({ rating: 1, tn: 1 }, fixed([5], [5]))).pierceStep).toBe(1);

    const hardy = make({ virtue: { id: "hardiness" } });
    const base = deriveStats(content, make()).maxEndurance;
    hardy.wisdom = 4;
    expect(deriveStats(content, hardy).maxEndurance).toBe(base + 4);
  });
});
