import { describe, expect, it } from "vitest";
import { getCoreContent, getLore } from "@/content";
import { createCharacter, deriveStats, type Character } from "./character";
import { baseAttributes, validateCreation, type Creation } from "./creation";
import { GANDALF, rollTest, type Rng } from "./dice";
import { buildRoll } from "./rolls";
import { applyOperation, type Operation } from "./operations";
import { availableVirtues } from "./advancement";
import { startingEye } from "./eye";
import { striderStartingEye } from "./strider";
import { phaseEffects, ponderFace } from "./fellowship";

// Rivendell (rules as revised in Realms of the Three Rings p. 124-126).
const content = getCoreContent();

const highElf: Creation = {
  name: "Gilfanon",
  cultureId: "high-elves",
  attributeSet: 0, // STR 5 HEART 2 WITS 7
  kingsOfMenAttribute: "heart",
  cultureFavouredSkill: "healing",
  cultureProficiency: "swords",
  extraProficiency: "bows",
  distinctiveFeatures: ["fair", "wilful"],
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

const make = (patch: Partial<Creation> = {}) => createCharacter(content, { ...highElf, ...patch });
const withVirtue = (c: Character, id: string): Character => ({ ...c, virtues: [...c.virtues, { id }] as Character["virtues"] });
const op = (c: Character, o: Operation) => {
  const r = applyOperation(content, c, o);
  if ("error" in r) throw new Error(r.error);
  return r;
};
const fixed = (feat: number[], success: number[] = []): Rng => {
  const values = [...feat.map((f) => (f - 0.5) / 12), ...success.map((s) => (s - 0.5) / 6)];
  let i = 0;
  return () => values[i++];
};

describe("High Elves of Rivendell", () => {
  it("loads the culture and Virtues from Realms of the Three Rings, Elrond from Rivendell", () => {
    const culture = content.cultures.find((c) => c.id === "high-elves")!;
    expect(culture.source).toMatchObject({ book: "three-rings", page: 124, documentId: "realms-of-the-three-rings", pageKind: "printed", pdfPage: 128 });
    expect(content.cultures.filter((c) => c.id === "high-elves")).toHaveLength(1);
    expect(content.patrons.find((p) => p.id === "elrond")?.source.book).toBe("rivendell");
    expect(culture.favouredSkillOptions).toEqual(["awareness", "healing"]);
    expect(content.virtues.filter((v) => v.culture === "high-elves")).toHaveLength(4);
    expect(content.patrons.find((p) => p.id === "elrond")?.advantage).toBe("journeyFeat");
    expect(getLore().some((l) => l.id === "miruvor")).toBe(true);
  });

  it("Elven-wise adds 1 to a chosen Attribute, required at creation", () => {
    const culture = content.cultures.find((c) => c.id === "high-elves")!;
    expect(baseAttributes(culture, highElf)).toEqual({ strength: 5, heart: 3, wits: 7 });
    expect(validateCreation(content, { ...highElf, kingsOfMenAttribute: undefined }).map((i) => i.field)).toContain("kingsOfMenAttribute");
    expect(validateCreation(content, highElf)).toEqual([]);
    const c = make();
    expect(deriveStats(content, c).maxHope).toBe(3 + 6 + 2); // + Confidence
    expect(deriveStats(content, c).maxEndurance).toBe(5 + 22);
  });

  it("Elven-wise allows a Magical success on any Skill roll, even unrated or Miserable", () => {
    const c = make();
    const miserable = { ...c, state: { ...c.state, hope: 1, shadow: 1 } };
    const r = buildRoll(content, miserable, { kind: "skill", skill: "stealth" }, { magical: true });
    expect(r.magicalSource).toBe("elvenWise");
    expect(r.options.magical).toBe(true);
    expect(buildRoll(content, c, { kind: "valour" }, { magical: true }).options.magical).toBe(false);
  });

  it("chooses Virtues from both the High Elves and the Elves of Lindon", () => {
    const ids = availableVirtues(content, make(), 2).map((v) => v.id);
    expect(ids).toEqual(expect.arrayContaining(["skill-of-the-eldar", "might-of-the-firstborn"]));
    expect(ids.some((id) => content.virtues.find((v) => v.id === id)?.culture === "elves")).toBe(true);
    expect(ids.some((id) => content.virtues.find((v) => v.id === id)?.culture === "dwarves")).toBe(false);
    expect(availableVirtues(content, make(), 1).some((v) => v.culture === "high-elves")).toBe(false);
  });

  it("Skill of the Eldar turns a 10 on a Skill roll into an automatic success", () => {
    const c = withVirtue(make(), "skill-of-the-eldar");
    const r = buildRoll(content, c, { kind: "skill", skill: "riddle" });
    expect(r.options.eldar).toBe(true);
    expect(rollTest({ ...r.options, tn: 30 }, fixed([10], [1, 1])).passed).toBe(true);
    expect(rollTest({ ...r.options, tn: 30 }, fixed([9], [1, 1])).passed).toBe(false);
    expect(rollTest({ ...r.options, tn: 30 }, fixed([GANDALF], [1, 1])).passed).toBe(true);
    expect(buildRoll(content, make(), { kind: "skill", skill: "riddle" }).options.eldar).toBe(false);
  });

  it("Beauty of the Stars raises maximum Hope by 1", () => {
    const c = make();
    expect(deriveStats(content, withVirtue(c, "beauty-of-the-stars")).maxHope).toBe(deriveStats(content, c).maxHope + 1);
  });

  it("Beset by Woe: Shadow is removed only at Yule", () => {
    const c = make();
    const shadowed = { ...c, state: { ...c.state, shadow: 3 } };
    expect(op(shadowed, { type: "fellowshipPhase", shadowRemoved: 3, yule: false }).character.state.shadow).toBe(3);
    expect(op(shadowed, { type: "fellowshipPhase", shadowRemoved: 3, yule: true }).character.state.shadow).toBe(0);
  });

  it("raises starting Eye Awareness by 3", () => {
    const c = make();
    expect(startingEye([c]).parts.culture).toBe(3);
    expect(striderStartingEye(c)).toBe(3);
  });
});

describe("Rivendell: Elrond and Miruvor", () => {
  it("meeting Elrond adds +1 to journey event Feat rolls, stacking with pondered maps", () => {
    const fx = phaseEffects({ yule: false, shadowRemoved: 0, picks: [{ id: "meet-patron", by: "", free: false, patron: "elrond" }] }, content.patrons);
    expect(fx.counselled).toBe(true);
    expect(fx.bonus).toBe(0);
    expect(ponderFace(5, 2)).toBe(7);
    expect(ponderFace(9, 2)).toBe(10);
    expect(ponderFace(5, 0)).toBe(5);
  });

  it("the Medicinal Tonic restores all Endurance and cuts a Wound's healing by 1 day (Realms p. 39)", () => {
    const c = make();
    const max = deriveStats(content, c).maxEndurance;
    const wounded = { ...c, state: { ...c.state, endurance: 3, wounded: true, injury: "severe", injuryDays: 7 } } as Character;
    const after = op(wounded, { type: "medicinalTonic" }).character.state;
    expect(after).toMatchObject({ endurance: max, injuryDays: 6, wounded: true });
    const almost = { ...c, state: { ...c.state, wounded: true, injury: "moderate", injuryDays: 1 } } as Character;
    expect(op(almost, { type: "medicinalTonic" }).character.state).toMatchObject({ injuryDays: 0, wounded: false, injury: "" });
    expect(op({ ...c, state: { ...c.state, endurance: 2 } }, { type: "medicinalTonic" }).character.state.endurance).toBe(max);
    expect(applyOperation(content, c, { type: "medicinalTonic" })).toEqual({ error: "notWounded" });
  });
});
