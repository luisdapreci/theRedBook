import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, deriveStats, type Character } from "./character";
import type { Creation } from "./creation";
import { EYE, GANDALF, rollTest, type Rng } from "./dice";
import { buildRoll, analyzeAttack } from "./rolls";
import { applyOperation, type Operation } from "./operations";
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
    expect(e.foes[0].out).toBe(true); // Craven: flees at zero Hate when unengaged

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

describe("hero side of a fight", () => {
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
