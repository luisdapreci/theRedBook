import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, deriveStats, type Character } from "./character";
import type { Creation } from "./creation";
import { EYE, GANDALF, rollTest, type Rng } from "./dice";
import { analyzeAttack, buildRoll, shadowReduction, woundSeverity } from "./rolls";
import { applyOperation, companyRestOperation, operationSchema, type Operation } from "./operations";

const content = getCoreContent();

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
  shield: null,
  usefulItems: [{ name: "Pipe", skill: "insight" }],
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

describe("buildRoll", () => {
  it("applies Favoured skills and useful items", () => {
    const c = make();
    const r = buildRoll(content, c, { kind: "skill", skill: "insight" }, { usefulItem: 0 });
    expect(r.options.favoured).toBe(true);
    expect(r.options.bonusDice).toBe(1);
    expect(r.options.tn).toBe(14);
    expect(r.notes.map((n) => n.code)).toEqual(expect.arrayContaining(["favoured.skill", "bonus.usefulItem"]));
  });

  it("ignores a useful item tied to another skill", () => {
    expect(buildRoll(content, make(), { kind: "skill", skill: "lore" }, { usefulItem: 0 }).options.bonusDice).toBe(0);
  });

  it("makes Hobbit WISDOM and Greed tests Favoured with +1d against Greed", () => {
    const r = buildRoll(content, make(), { kind: "shadow", source: "greed" });
    expect(r.options).toMatchObject({ favoured: true, bonusDice: 1, rating: 1, tn: 15 });
  });

  it("rolls Dread with VALOUR against the HEART TN", () => {
    expect(buildRoll(content, make(), { kind: "shadow", source: "dread" }).options).toMatchObject({ rating: 1, tn: 14 });
  });

  it("offers Magical success to Elves only on skill rolls", () => {
    const elf = make({
      cultureId: "elves",
      cultureFavouredSkill: "lore",
      cultureProficiency: "bows",
      extraProficiency: "swords",
      distinctiveFeatures: ["fair", "wary"],
      helm: false,
    });
    const r = buildRoll(content, elf, { kind: "skill", skill: "lore" }, { magical: true });
    expect(r.magicalSource).toBe("elvenSkill");
    expect(r.options.magical).toBe(true);
    expect(r.hopeCost).toBe(1);
    expect(buildRoll(content, make(), { kind: "skill", skill: "lore" }, { magical: true }).options.magical).toBe(false);
  });

  it("computes PROTECTION dice, injury TN and Close-fitting", () => {
    const r = buildRoll(content, make(), { kind: "protection", injury: 16 });
    expect(r.options).toMatchObject({ rating: 3, tn: 16, modifier: 2 });
  });

  it("sets attack TN to STRENGTH TN + Parry and Brawling at -1d", () => {
    const c = make();
    expect(buildRoll(content, c, { kind: "attack", weaponId: "bow", parry: 2 }).options).toMatchObject({ rating: 2, tn: 17 + 2 });
    expect(buildRoll(content, c, { kind: "attack", weaponId: "dagger", parry: 0 }).options).toMatchObject({ rating: 2, penaltyDice: 1 });
  });

  it("makes every roll Ill-favoured when Shadow reaches maximum Hope", () => {
    const c = make();
    c.state.shadow = deriveStats(content, c).maxHope;
    expect(buildRoll(content, c, { kind: "skill", skill: "song" }).options.illFavoured).toBe(true);
  });
});

describe("analyzeAttack (p. 98-99)", () => {
  it("scores a Piercing Blow on 10 or the rune, 9 with Keen", () => {
    const c = make({ reward: { id: "keen", target: "short-sword" } });
    const roll = (feat: number) => rollTest({ rating: 1, tn: 10 }, fixed([feat], [6]));
    expect(analyzeAttack(content, c, "short-sword", false, roll(9)).piercingBlow).toBe(true);
    expect(analyzeAttack(content, c, "bow", false, roll(9)).piercingBlow).toBe(false);
    expect(analyzeAttack(content, c, "bow", false, roll(GANDALF)).piercingBlow).toBe(true);
  });

  it("reports damage, injury and special damage steps", () => {
    const out = analyzeAttack(content, make(), "bow", false, rollTest({ rating: 2, tn: 10 }, fixed([8], [6, 4])));
    expect(out).toMatchObject({ hit: true, damage: 3, injury: 14, pierceStep: 2, heavyBlow: 3 + 1, fendOff: 0 });
  });
});

describe("Shadow and wounds", () => {
  it("cancels 1 Shadow per passed test plus icons", () => {
    expect(shadowReduction(rollTest({ rating: 2, tn: 10 }, fixed([8], [6, 6])))).toBe(3);
    expect(shadowReduction(rollTest({ rating: 0, tn: 20 }, fixed([3])))).toBe(0);
  });

  it("maps wound severity from the Feat die", () => {
    expect(woundSeverity(GANDALF)).toEqual({ kind: "moderate" });
    expect(woundSeverity(7)).toEqual({ kind: "severe", days: 7 });
    expect(woundSeverity(EYE)).toEqual({ kind: "grievous" });
  });

  it("caps Shadow at maximum Hope and flags a bout of madness", () => {
    const c = make();
    const max = deriveStats(content, c).maxHope;
    const r = op(c, { type: "gainShadow", points: max + 5, scars: 0 });
    expect(r.character.state.shadow).toBe(max);
    expect(r.events.map((e) => e.code)).toContain("boutOfMadnessLooms");
    const mad = op(r.character, { type: "boutOfMadness" });
    expect(mad.character.state.shadow).toBe(0);
    expect(mad.character.flaws).toEqual(["troubled"]);
  });

  it("hardens will: all Shadow becomes one Scar", () => {
    const c = op(make(), { type: "gainShadow", points: 3, scars: 0 }).character;
    const h = op(c, { type: "hardenWill" }).character;
    expect(h.state).toMatchObject({ shadow: 0, shadowScars: 1 });
  });

  it("a second Wound leaves the hero Dying", () => {
    const w1 = op(make(), { type: "wound", severity: { kind: "severe", days: 6 } }).character;
    expect(w1.state).toMatchObject({ wounded: true, injuryDays: 6, dying: false });
    const fa = op(w1, { type: "firstAid", days: 3 }).character;
    expect(fa.state.injuryDays).toBe(3);
    expect(applyOperation(content, fa, { type: "firstAid", days: 1 })).toEqual({ error: "firstAidNotPossible" });
    const w2 = op(fa, { type: "wound", severity: { kind: "moderate" } }).character;
    expect(w2.state).toMatchObject({ dying: true, endurance: 0 });
    const saved = op(w2, { type: "saveFromDying" }).character;
    expect(saved.state).toMatchObject({ dying: false, endurance: 1, injuryDays: 13 });
  });
});

describe("rests and Fellowship Phase (p. 71, 119)", () => {
  it("shares Cram using the provider's Wisdom without applying it twice to its owner", () => {
    const provider = make();
    provider.virtues.push({ id: "cram" });
    provider.wisdom = 4;
    provider.state.endurance = 1;
    const companion = make();
    companion.state.endurance = 1;
    const rest = companyRestOperation([provider, companion], "short");
    expect(op(companion, rest).character.state.endurance).toBe(1 + companion.attributes.strength + 4);
    expect(op(provider, rest).character.state.endurance).toBe(1 + provider.attributes.strength + 4);
    expect(companyRestOperation([{ ...provider, retired: true }, companion], "short")).toEqual({ type: "shortRest", cram: 0 });
  });

  it("short rest recovers STRENGTH, nothing when Wounded", () => {
    const c = make();
    c.state.endurance = 5;
    expect(op(c, { type: "shortRest" }).character.state.endurance).toBe(8);
    c.state.wounded = true;
    expect(op(c, { type: "shortRest" }).character.state.endurance).toBe(5);
  });

  it("prolonged rest restores all Endurance, or STRENGTH if Wounded, and 1 Hope at zero", () => {
    const c = make();
    const d = deriveStats(content, c);
    c.state.endurance = 2;
    c.state.hope = 0;
    const r = op(c, { type: "prolongedRest", safe: false }).character;
    expect(r.state.endurance).toBe(d.maxEndurance);
    expect(r.state.hope).toBe(1);
  });

  it("Fellowship Phase: HEART Hope (half for Rangers), Shadow removal capped for Elves, Yule bonus", () => {
    const c = make();
    c.state.hope = 0;
    c.state.shadow = 3;
    const r = op(c, { type: "fellowshipPhase", shadowRemoved: 2, yule: false }).character;
    expect(r.state.hope).toBe(6);
    expect(r.state.shadow).toBe(1);

    const ranger = make({
      cultureId: "rangers",
      kingsOfMenAttribute: "heart",
      attributeSet: 0, // 7/5/2 -> HEART 6
      cultureFavouredSkill: "lore",
      cultureProficiency: "swords",
      extraProficiency: "bows",
      distinctiveFeatures: ["bold", "stern"],
      weapons: ["sword", "bow"],
      reward: { id: "keen", target: "sword" },
    });
    ranger.state.hope = 0;
    expect(op(ranger, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character.state.hope).toBe(3);

    const yule = op(c, { type: "fellowshipPhase", shadowRemoved: 0, yule: true }).character;
    expect(yule.state.hope).toBe(deriveStats(content, c).maxHope);
    expect(yule.skillPoints).toBe(5);
  });
});

describe("official sheet fields", () => {
  const uid = "11111111-2222-3333-4444-555555555555";
  const portrait = `${uid}/${uid}-1760400000000.webp`;

  it("stores Patron, war gear Notes and a portrait path, and clears the portrait", () => {
    const c = op(make(), { type: "details", patch: { patron: "Bilbo Baggins", gearNotes: { bow: "Strung with Elven hair" }, portrait } }).character;
    expect(c).toMatchObject({ patron: "Bilbo Baggins", gearNotes: { bow: "Strung with Elven hair" }, portrait });
    expect(op(c, { type: "details", patch: { portrait: null } }).character.portrait).toBeUndefined();
  });

  it("rejects portrait paths outside the uid/character-timestamp pattern", () => {
    for (const bad of ["../x.webp", `${uid}/${uid}-1.webp`, `${uid}/${uid}-1760400000000.png`, `${uid}/../${uid}-1760400000000.webp`]) {
      expect(operationSchema.safeParse({ type: "details", patch: { portrait: bad } }).success).toBe(false);
    }
    expect(operationSchema.safeParse({ type: "details", patch: { portrait: `${uid}/${uid}-1760400000000.jpg` } }).success).toBe(true);
  });
});
