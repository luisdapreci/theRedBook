import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, type Character } from "./character";
import type { Creation } from "./creation";
import { EYE, GANDALF, type Rng } from "./dice";
import { applyOperation, type Operation } from "./operations";
import { buildRoll } from "./rolls";
import { rollEvent } from "./activities";
import { fellowshipRating, freeUndertakings, phaseEffects, ponderFace, validatePlan, type PhasePlan } from "./fellowship";
import { supportBonus } from "./support";

const content = getCoreContent();
const base: Creation = {
  name: "Test",
  cultureId: "hobbits",
  attributeSet: 0,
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
const make = (patch: Partial<Character> = {}): Character => ({ ...createCharacter(content, base), ...patch });
const op = (c: Character, o: Operation) => {
  const r = applyOperation(content, c, o);
  if ("error" in r) throw new Error(r.error);
  return r.character;
};
const patron = (id: string) => content.patrons.find((p) => p.id === id)!;
const plan = (patch: Partial<PhasePlan>): PhasePlan => ({ yule: false, shadowRemoved: 0, picks: [], ...patch });

describe("Fellowship rating (p. 54-55)", () => {
  it("validates a distinct, willing-capable supporter and uses the supporter's Focus direction", () => {
    const recipient = make({ name: "Recipient", fellowshipFocus: "supporter" });
    const supporter = make({ name: "Supporter", skills: { ...make().skills, lore: 1 } });
    const party = { recipient, supporter };
    expect(supportBonus(party, "recipient", "supporter", "lore")).toEqual({ dice: 1 });
    supporter.fellowshipFocus = "recipient";
    expect(supportBonus(party, "recipient", "supporter", "lore")).toEqual({ dice: 2 });
    supporter.fellowshipFocus = recipient.name;
    expect(supportBonus({ ...party, duplicate: { ...recipient } }, "recipient", "supporter", "lore")).toEqual({ dice: 1 });
    supporter.fellowshipFocus = "recipient";
    expect(supportBonus(party, "recipient", "recipient", "lore")).toHaveProperty("error");
    supporter.skills.lore = 0;
    expect(supportBonus(party, "recipient", "supporter", "lore")).toHaveProperty("error");
    supporter.skills.lore = 1;
    supporter.state.hope = 0;
    expect(supportBonus(party, "recipient", "supporter", "lore")).toHaveProperty("error");
    expect(buildRoll(content, recipient, { kind: "attack", weaponId: "bow", parry: 0 }, { supportedByFocus: true }).options.supported).toBe(false);
    expect(buildRoll(content, recipient, { kind: "protection", injury: 14 }, { supported: true }).options.supported).toBe(false);
  });

  it("gives a solo Strider base 3 with the usual culture, virtue, patron and undertaking bonuses", () => {
    const hero = make({ striderMode: true, cultureId: "men-of-bree", virtues: [{ id: "three-is-company" }] });
    expect(fellowshipRating([hero], patron("gandalf"), 1)).toMatchObject({
      total: 8, parts: { heroes: 3, breeBlood: 1, threeIsCompany: 1, patron: 2, bonus: 1 },
    });
    expect(fellowshipRating([hero, make({ retired: true })], undefined, 0).total).toBe(5);
    expect(fellowshipRating([make({ tnBase: 18 })], undefined, 0).parts.heroes).toBe(1);
  });

  it("counts heroes, Bree-blood, Three is Company, the Patron and undertakings", () => {
    const heroes = [
      make(),
      make({ cultureId: "men-of-bree" }),
      make({ virtues: [{ id: "three-is-company" }] }),
      make({ striderMode: true }),
    ];
    const r = fellowshipRating(heroes, patron("gandalf"), 1);
    expect(r.parts).toEqual({ heroes: 3, breeBlood: 1, threeIsCompany: 1, honeyCakes: 0, lifepath: 0, patron: 2, bonus: 1 });
    expect(r.total).toBe(8);
  });
});

describe("Fellowship Phase undertakings (p. 121-123)", () => {
  const heroes = [
    { id: "a", character: make() },
    { id: "b", character: make({ callingId: "scholar" }) },
  ];

  it("offers free undertakings for the Callings in the Company", () => {
    expect(freeUndertakings(heroes.map((h) => h.character))).toEqual(["gather-rumours", "ponder-maps"]);
  });

  it("limits an ordinary phase to one Company undertaking plus one free one", () => {
    expect(validatePlan(plan({ picks: [{ id: "meet-patron", by: "", free: false }, { id: "ponder-maps", by: "", free: true }] }), heroes)).toBeNull();
    expect(validatePlan(plan({ picks: [{ id: "meet-patron", by: "", free: false }, { id: "study-magical-items", by: "", free: false }] }), heroes)).toBe("tooMany");
    expect(validatePlan(plan({ picks: [{ id: "write-song", by: "", free: true, song: { title: "x", kind: "lay" } }] }), heroes)).toBe("notFree");
    expect(validatePlan(plan({ picks: [{ id: "heal-scars", by: "a", free: false }] }), heroes)).toBe("yuleOnly");
    expect(validatePlan(plan({ picks: [{ id: "ponder-maps", by: "", free: false }, { id: "ponder-maps", by: "", free: true }] }), heroes)).toBe("duplicate");
    expect(validatePlan(plan({ picks: [{ id: "write-song", by: "", free: false }] }), heroes)).toBe("needsSong");
  });

  it("at Yule each hero chooses one, and Yule undertakings may repeat", () => {
    const yule = (picks: PhasePlan["picks"]) => validatePlan(plan({ yule: true, picks }), heroes);
    expect(yule([{ id: "heal-scars", by: "a", free: false }, { id: "heal-scars", by: "b", free: false }])).toBeNull();
    expect(yule([{ id: "meet-patron", by: "a", free: false }, { id: "meet-patron", by: "b", free: false }])).toBe("duplicate");
    expect(yule([{ id: "heal-scars", by: "a", free: false }, { id: "raise-heir", by: "a", free: false }])).toBe("onePerHero");
    expect(yule([{ id: "heal-scars", by: "", free: false }])).toBe("needsHero");
  });

  it("turns undertakings into Fellowship bonus, maps, songs and hero operations", () => {
    const fx = phaseEffects(
      plan({
        yule: true,
        picks: [
          { id: "strengthen-fellowship", by: "a", free: false },
          { id: "heal-scars", by: "b", free: false },
          { id: "meet-patron", by: "", free: true, patron: "bilbo" },
          { id: "write-song", by: "c", free: false, song: { title: "Ballad", kind: "lay" } },
          { id: "ponder-maps", by: "d", free: false },
        ],
      }),
      content.patrons,
    );
    expect(fx.bonus).toBe(2);
    expect(fx.pondered).toBe(true);
    expect(fx.songs).toMatchObject([{ title: "Ballad", kind: "lay", used: false }]);
    expect(fx.heroOps).toEqual([{ characterId: "b", op: { type: "healScars" } }]);
  });

  it("pondered maps add 1 to the event Feat die, an Eye counting as 0", () => {
    expect(ponderFace(EYE)).toBe(1);
    expect(ponderFace(9)).toBe(10);
    expect(ponderFace(10)).toBe(10);
    expect(ponderFace(GANDALF)).toBe(GANDALF);
    const values = [(1 - 0.5) / 6, (11 - 0.5) / 12, (5 - 0.5) / 12];
    let i = 0;
    const rng: Rng = () => values[i++];
    expect(rollEvent("dark", undefined, rng, true)).toMatchObject({ face: 1, event: "despair" });
  });

  it("Heal Scars and Recount a Story on the sheet; Yule ages the hero", () => {
    const before = make({ adventurePoints: 6, age: 33 });
    const c = op(before, { type: "fellowshipPhase", shadowRemoved: 0, yule: true });
    c.state.shadowScars = 1;
    const healed = op(c, { type: "healScars" });
    expect(healed.state.shadowScars).toBe(0);
    expect(healed.adventurePoints).toBe(1);
    expect(applyOperation(content, healed, { type: "healScars" })).toEqual({ error: "noScars" });

    const fresh = content.distinctiveFeatures.find((f) => f.id !== "strider" && !c.distinctiveFeatures.includes(f.id))!.id;
    expect(op(c, { type: "recountStory", from: "merry", to: fresh }).distinctiveFeatures).toEqual([fresh, "rustic"]);
    expect(applyOperation(content, c, { type: "recountStory", from: "merry", to: "rustic" })).toEqual({ error: "invalidFeature" });

    expect(c.age).toBe(34);
    expect(applyOperation(content, c, { type: "fellowshipPhase", shadowRemoved: 0, yule: true })).toEqual({ error: "phaseAlreadyOpen" });
    const awarded = op(c, { type: "awardPoints", skill: 3, adventure: 2 });
    expect([awarded.skillPoints - c.skillPoints, awarded.adventurePoints - c.adventurePoints]).toEqual([3, 2]);
  });

  it("keeps recovery and undertaking limits until an explicit phase end", () => {
    const hero = make({ treasure: 30, adventurePoints: 30 });
    const opened = op(hero, { type: "fellowshipPhase", shadowRemoved: 0, yule: true });
    const raised = op(opened, { type: "raiseHeir", name: "Heir", points: 5 });
    const saved = JSON.parse(JSON.stringify(raised)) as Character;
    expect(applyOperation(content, saved, { type: "raiseHeir", name: "", points: 5 })).toEqual({ error: "undertakingUsed" });
    const fresh = content.distinctiveFeatures.find((feature) => !saved.distinctiveFeatures.includes(feature.id))!.id;
    expect(applyOperation(content, saved, { type: "recountStory", from: "merry", to: fresh })).toEqual({ error: "undertakingNotChosen" });
    const closed = op(saved, { type: "endFellowshipPhase", phaseId: saved.fellowship!.id });
    expect(applyOperation(content, closed, { type: "raiseHeir", name: "", points: 5 })).toEqual({ error: "phaseRequired" });
    const next = op(closed, { type: "fellowshipPhase", shadowRemoved: 0, yule: true });
    expect(op(next, { type: "raiseHeir", name: "", points: 5 }).heir.reserve).toBe(10);
  });
});

describe("Patrons and songs in rolls", () => {
  it("a Patron's advantage makes the roll Favoured", () => {
    const r = buildRoll(content, make(), { kind: "shadow", source: "dread" }, { patron: "Gandalf" });
    expect(r.options.favoured).toBe(true);
    expect(r.notes).toContainEqual({ code: "favoured.patron", params: { name: "Gandalf" } });
  });

  it("a successful song lets a Weary hero ignore Weary", () => {
    const c = make();
    c.state.endurance = 1;
    c.state.fatigue = 30;
    expect(buildRoll(content, c, { kind: "skill", skill: "travel" }).options.weary).toBe(true);
    expect(buildRoll(content, c, { kind: "skill", skill: "travel" }, { songLifted: true }).options.weary).toBe(false);
  });
});
