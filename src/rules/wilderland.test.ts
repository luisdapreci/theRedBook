import { describe, expect, it } from "vitest";
import { getCoreContent, getLore } from "@/content";
import { createCharacter, deriveStats, type Character } from "./character";
import { validateCreation, type Creation } from "./creation";
import { EYE, GANDALF, type RollResult } from "./dice";
import { analyzeAttack, buildRoll } from "./rolls";
import { applyOperation, type Operation } from "./operations";
import { availableVirtues, validateVirtueChoice } from "./advancement";
import { cultureEye } from "./eye";
import { fellowshipRating } from "./fellowship";
import { coversRole } from "./activities";
import { encounterSchema, foeAttackRoll, newFoe, type Encounter } from "./combat";

// Peoples of Wilderland: Beornings, Elves of Mirkwood, Woodmen of Wilderland.
const content = getCoreContent();

const base: Creation = {
  name: "Grimbald",
  cultureId: "beornings",
  attributeSet: 0, // STR 5 HEART 7 WITS 2
  cultureFavouredSkill: "athletics",
  cultureProficiency: "axes",
  extraProficiency: "bows",
  distinctiveFeatures: ["bold", "tall"],
  callingId: "scholar",
  callingFavouredSkills: ["lore", "riddle"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["axe"],
  armour: null,
  helm: false,
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "keen", target: "axe" },
};
const elf: Partial<Creation> = { cultureId: "mirkwood", cultureFavouredSkill: "stealth", cultureProficiency: "bows", extraProficiency: "spears", distinctiveFeatures: ["fair", "swift"], weapons: ["bow"], reward: { id: "keen", target: "bow" } };
const woodman: Partial<Creation> = { cultureId: "woodmen", cultureFavouredSkill: "hunting", cultureProficiency: "bows", extraProficiency: "axes", distinctiveFeatures: ["wary", "swift"], weapons: ["bow", "axe"], reward: { id: "keen", target: "bow" } };

const make = (patch: Partial<Creation> = {}) => createCharacter(content, { ...base, ...patch });
const withVirtue = (c: Character, id: string, skills?: string[]): Character => ({ ...c, virtues: [...c.virtues, { id, skills }] as Character["virtues"] });
const wounded = (c: Character): Character => ({ ...c, state: { ...c.state, wounded: true, injury: "moderate" } });
const op = (c: Character, o: Operation) => {
  const r = applyOperation(content, c, o);
  if ("error" in r) throw new Error(r.error);
  return r;
};
const rolled = (featKept: RollResult["featKept"], featValue: number, icons = 0) => ({ passed: true, featKept, featValue, icons }) as RollResult;
const enc = (patch: Partial<Encounter> = {}): Encounter => ({ ...encounterSchema.parse({}), ...patch });
const soldier = content.adversaries.find((a) => a.id === "orc-soldier")!;
const archer = content.adversaries.find((a) => a.id === "goblin-archer")!;
const attackOn = (c: Character, e: Encounter, adv = soldier) =>
  foeAttackRoll(adv, newFoe(adv, "abcd"), adv.attacks[0], { characterId: "hero", character: c, derived: deriveStats(content, c), runeShield: false }, e);
const attack = (c: Character, patch: Record<string, unknown> = {}) => buildRoll(content, c, { kind: "attack", weaponId: "axe", parry: 0, ...patch });

describe("Peoples of Wilderland content", () => {
  it("loads three cultures, their Virtues and lore", () => {
    expect(content.cultures.filter((c) => c.source.book === "wilderland").map((c) => c.id)).toEqual(["beornings", "mirkwood", "woodmen"]);
    expect(content.virtues.filter((v) => v.culture === "beornings")).toHaveLength(6);
    expect(content.virtues.filter((v) => v.culture === "woodmen")).toHaveLength(6);
    expect(getLore().some((l) => l.id === "radagast")).toBe(true);
    for (const patch of [{}, elf, woodman]) expect(validateCreation(content, { ...base, ...patch })).toEqual([]);
  });

  it("Elves of Mirkwood choose exactly their six Virtues, shared with Lindon and Lórien", () => {
    const ids = availableVirtues(content, make(elf), 2)
      .filter((v) => v.culture)
      .map((v) => v.id)
      .sort();
    expect(ids).toEqual(["against-the-unseen", "deadly-archery", "elf-lights", "elvish-dreams", "gleam-of-wrath", "shots-in-the-dark"]);
  });

  it("starting Eye Awareness counts every Elf culture as Elves and Nogrod as Dwarves", () => {
    expect(cultureEye("mirkwood")).toBe(2);
    expect(cultureEye("lorien")).toBe(2);
    expect(cultureEye("high-elves")).toBe(3);
    expect(cultureEye("nogrod-belegost")).toBe(1);
    expect(cultureEye("woodmen")).toBe(0);
  });
});

describe("Beornings", () => {
  it("Furious: Wounded heroes roll Favoured attacks and PROTECTION", () => {
    const c = make();
    expect(attack(c).options.favoured).toBeFalsy();
    expect(attack(wounded(c)).options.favoured).toBe(true);
    expect(buildRoll(content, wounded(c), { kind: "protection", injury: 16 }).options.favoured).toBe(true);
  });

  it("Skin-coat: (1d) on PROTECTION in leather or no armour", () => {
    const c = withVirtue(make(), "skin-coat");
    expect(buildRoll(content, c, { kind: "protection", injury: 16 }).options.bonusDice).toBe(1);
    expect(buildRoll(content, { ...c, gear: { ...c.gear, armour: "leather-corslet" } }, { kind: "protection", injury: 16 }).options.bonusDice).toBe(1);
    expect(buildRoll(content, { ...c, gear: { ...c.gear, armour: "mail-shirt" } }, { kind: "protection", injury: 16 }).options.bonusDice).toBe(0);
  });

  it("Brother to Bears: +1 Endurance, no Brawling penalty, unarmed Piercing Blow on the rune with Injury 12", () => {
    const c = make();
    const bear = withVirtue(c, "brother-to-bears");
    expect(deriveStats(content, bear).maxEndurance).toBe(deriveStats(content, c).maxEndurance + 1);
    expect(buildRoll(content, c, { kind: "attack", weaponId: "unarmed", parry: 0 }).options.penaltyDice).toBe(1);
    expect(buildRoll(content, bear, { kind: "attack", weaponId: "unarmed", parry: 0 }).options.penaltyDice).toBe(0);
    expect(analyzeAttack(content, bear, "unarmed", false, rolled(GANDALF, 10))).toMatchObject({ piercingBlow: true, injury: 12 });
    expect(analyzeAttack(content, bear, "unarmed", false, rolled(10, 10)).piercingBlow).toBe(false);
    expect(analyzeAttack(content, bear, "unarmed", false, rolled(EYE, 0)).piercingBlow).toBe(false);
    expect(analyzeAttack(content, c, "unarmed", false, rolled(GANDALF, 10)).piercingBlow).toBe(false);
  });

  it("Great Strength adds 2 to Heavy Blows", () => {
    const c = make();
    expect(analyzeAttack(content, withVirtue(c, "great-strength"), "axe", false, rolled(5, 5, 1)).heavyBlow).toBe(analyzeAttack(content, c, "axe", false, rolled(5, 5, 1)).heavyBlow + 2);
  });

  it("Beorn's Enchantment: three STRENGTH Skills with a Magical success", () => {
    expect(validateVirtueChoice(content, { id: "beorns-enchantment", skills: ["awe", "athletics", "hunting"] })).toBeNull();
    expect(validateVirtueChoice(content, { id: "beorns-enchantment", skills: ["awe", "athletics", "lore"] })).toBe("strengthSkillsNeeded");
    const c = withVirtue(make(), "beorns-enchantment", ["awe", "athletics", "hunting"]);
    expect(buildRoll(content, c, { kind: "skill", skill: "hunting" }, { magical: true }).magicalSource).toBe("beornsEnchantment");
    expect(buildRoll(content, c, { kind: "skill", skill: "song" }).magicalSource).toBeUndefined();
  });

  it("Twice-baked Honey-cakes raise the Fellowship rating", () => {
    expect(fellowshipRating([withVirtue(make(), "twice-baked-honey-cakes"), make()], undefined, 0).total).toBe(3);
  });
});

describe("Elves of Mirkwood", () => {
  it("Folk of the Dusk: a Magical success in a forest or at night", () => {
    const c = make(elf);
    expect(buildRoll(content, c, { kind: "skill", skill: "lore" }).magicalSource).toBeUndefined();
    expect(buildRoll(content, c, { kind: "skill", skill: "lore" }, { atNight: true }).magicalSource).toBe("folkOfTheDusk");
    expect(buildRoll(content, c, { kind: "skill", skill: "lore" }, { inForest: true, magical: true }).options.magical).toBe(true);
  });
});

describe("Woodmen of Wilderland", () => {
  it("Wood-goer: +2 Parry when fighting in a forest", () => {
    const c = make(woodman);
    expect(attackOn(c, enc({ round: 1, forest: true })).options.tn).toBe(attackOn(c, enc({ round: 1 })).options.tn! + 2);
    expect(attackOn(make(), enc({ round: 1, forest: true })).options.tn).toBe(attackOn(make(), enc({ round: 1 })).options.tn);
  });

  it("Forest Harrier: opening volleys and first-round close combat attacks are Favoured", () => {
    const c = withVirtue(make(woodman), "forest-harrier");
    const bow = { weaponId: "bow" };
    expect(attack(c, { ...bow, round: 0 }).options.favoured).toBe(true);
    expect(attack(c, { round: 1 }).options.favoured).toBe(true);
    expect(attack(c, { ...bow, round: 1 }).options.favoured).toBeFalsy();
    expect(attack(c, { round: 2 }).options.favoured).toBeFalsy();
  });

  it("Hound of Mirkwood: (1d) on AWARENESS and HUNTING, blunts the first close attack each round, takes a Piercing Blow", () => {
    let c = withVirtue(make(woodman), "hound-of-mirkwood");
    expect(buildRoll(content, c, { kind: "skill", skill: "hunting" }).options.bonusDice).toBe(1);
    const first = attackOn(c, enc({ round: 1 }));
    expect(first.hound).toBe(true);
    expect(first.options.penaltyDice).toBe(1);
    expect(attackOn(c, enc({ round: 1, hounds: ["hero"] })).hound).toBe(false);
    expect(attackOn(c, enc({ round: 1 }), archer).hound).toBe(false);

    c = { ...c, state: { ...c.state, pending: [{ kind: "protection", injury: 14, illFavoured: false, deadly: false, poison: false, from: "Orc" }] } };
    c = op(c, { type: "houndTakesBlow", index: 0 }).character;
    expect(c.state).toMatchObject({ pending: [], houndWounded: true });
    expect(buildRoll(content, c, { kind: "skill", skill: "hunting" }).options.bonusDice).toBe(0);
    expect(attackOn(c, enc({ round: 1 })).hound).toBe(false);
    expect(op(c, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character.state.houndWounded).toBe(false);
  });

  it("A Hunter's Resolve: 1 Hope for HEART or VALOUR Endurance, unless Wounded or Miserable", () => {
    const c = withVirtue(make(woodman), "a-hunters-resolve"); // HEART 5
    const hurt = { ...c, state: { ...c.state, endurance: 3 } };
    expect(op(hurt, { type: "huntersResolve" }).character.state).toMatchObject({ endurance: 8, hope: c.state.hope - 1 });
    expect(applyOperation(content, wounded(hurt), { type: "huntersResolve" })).toEqual({ error: "huntersResolveNotNow" });
  });

  it("Herbal Remedies: (1d) on HEALING and a second journey's-end roll without mount Vigour", () => {
    const c = withVirtue(make(woodman), "herbal-remedies");
    expect(buildRoll(content, c, { kind: "skill", skill: "healing" }).options.bonusDice).toBe(1);
    const tired = { ...c, state: { ...c.state, fatigue: 5 } };
    expect(op(tired, { type: "arrival", travelReduction: 2, herbal: true }).character.state.fatigue).toBe(3);
  });

  it("Natural Watchfulness: Magical AWARENESS, EXPLORE and SCAN, and the Look-out role besides another", () => {
    const c = withVirtue({ ...make(woodman), journeyRole: "hunter" }, "natural-watchfulness");
    expect(buildRoll(content, c, { kind: "skill", skill: "scan" }).magicalSource).toBe("naturalWatchfulness");
    expect(coversRole(c, "look-out")).toBe(true);
    expect(coversRole(c, "hunter")).toBe(true);
    expect(coversRole(c, "scout")).toBe(false);
  });

  it("Staunching Song raises maximum Hope by 1", () => {
    const c = make(woodman);
    expect(deriveStats(content, withVirtue(c, "staunching-song")).maxHope).toBe(deriveStats(content, c).maxHope + 1);
  });
});
