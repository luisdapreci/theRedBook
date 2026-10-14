import { describe, expect, it } from "vitest";
import { getCoreContent, getTables } from "@/content";
import { createCharacter, deriveStats, type Character } from "./character";
import { validateCreation, type Creation } from "./creation";
import { EYE, GANDALF, type Rng } from "./dice";
import { applyOperation } from "./operations";
import { availableVirtues } from "./advancement";
import { encounterSchema, flameOf, foeAttackRoll, injuryOperation, newFoe, type Encounter } from "./combat";
import { injuryLevelFor } from "./virtues";
import { phaseEffects } from "./fellowship";
import type { FamousItem } from "./treasure";
import { applyActivityAction, eventConsequences, journeyDays, journeySchema, marchDistance, moriaEvent, roleSkill, type Journey, type JourneyEvent, type PartyHero } from "./activities";
import { rollTable, tableRow } from "./tools";

// Moria: Through the Doors of Durin.
const content = getCoreContent();
const adv = (id: string) => content.adversaries.find((a) => a.id === id)!;

const dwarf: Creation = {
  name: "Narvi",
  cultureId: "nogrod-belegost",
  attributeSet: 0, // STR 7 HEART 2 WITS 5
  cultureFavouredSkill: "craft",
  cultureProficiency: "axes",
  extraProficiency: "swords",
  distinctiveFeatures: ["cunning", "stern"],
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
const make = (patch: Partial<Creation> = {}) => createCharacter(content, { ...dwarf, ...patch });
const withVirtue = (c: Character, id: string): Character => ({ ...c, virtues: [...c.virtues, { id }] as Character["virtues"] });
const famous = (patch: Partial<FamousItem>): FamousItem => ({
  uid: "mithril01",
  kind: "famous",
  name: "Mithril",
  slot: "helm",
  baseId: "helm",
  craftsmanship: "dwarven",
  banes: [],
  qualities: [],
  curse: null,
  equipped: true,
  notes: "",
  ...patch,
});
const enc = (patch: Partial<Encounter> = {}): Encounter => ({ ...encounterSchema.parse({}), ...patch });
const target = (c: Character) => ({ characterId: "hero", character: c, derived: deriveStats(content, c), runeShield: false });
const fixed = (values: number[]): Rng => {
  let i = 0;
  return () => (values[i++] - 0.5) / 12;
};

describe("Moria content", () => {
  it("loads the Dwarves of Nogrod and Belegost, Patrons, adversaries, Mithril rewards and treasures", () => {
    expect(validateCreation(content, dwarf)).toEqual([]);
    expect(content.adversaries.filter((a) => a.source.book === "moria")).toHaveLength(32);
    expect(content.patrons.filter((p) => p.source.book === "moria").map((p) => p.id)).toEqual(["frora", "mjolin", "daza", "nal"]);
    expect(content.enchantedRewards.some((e) => e.id === "mithril-weapon")).toBe(true);
    expect(content.treasures.filter((t) => t.source.book === "moria")).toHaveLength(10);
    expect(flameOf(adv("durins-bane"))).toBe("severe");
    expect(flameOf(adv("ash-wraith"))).toBe("moderate");
  });

  it("Nogrod and Belegost Dwarves take Durin's Folk Virtues except Broken Spells and Durin's Way", () => {
    const ids = availableVirtues(content, make(), 2).map((v) => v.id);
    expect(ids).toEqual(expect.arrayContaining(["ancient-fire", "telchars-secrets", "stone-hard"]));
    expect(ids).not.toContain("broken-spells");
    expect(ids).not.toContain("durins-way");
    expect(deriveStats(content, withVirtue(make(), "ancient-fire")).maxEndurance).toBe(deriveStats(content, make()).maxEndurance + 1);
  });

  it("Ancient Fire lightens cold, fire and poison by one level", () => {
    const c = withVirtue(make(), "ancient-fire");
    expect(injuryLevelFor(c, "fire", "grievous")).toBe("severe");
    expect(injuryLevelFor(c, "poison", "moderate")).toBeNull();
    expect(injuryLevelFor(c, "falling", "moderate")).toBe("moderate");
    const r = applyOperation(content, c, injuryOperation(c, "cold", "moderate"));
    expect("error" in r ? r.error : r.events.map((e) => e.code)).toEqual(["ancientFire"]);
    if (!("error" in r)) expect(r.character.state.endurance).toBe(c.state.endurance);
    // Severe lightened to moderate: two Feat dice, keep the lower loss.
    expect(injuryOperation(c, "fire", "severe", fixed([9, 2]))).toMatchObject({ roll: 2, level: "severe" });
  });

  it("Mithril helms weigh nothing; Mithril weapons lose Load by 1 or the proficiency rating", () => {
    const bare = make();
    const helmed = { ...bare, magicalItems: [famous({ qualities: [{ id: "mithril-helm", active: true }] })] };
    expect(deriveStats(content, helmed).load).toBe(deriveStats(content, bare).load);
    const axe = famous({ slot: "weapon", baseId: "axe", qualities: [{ id: "mithril-weapon", active: true }] });
    const armed = { ...bare, gear: { ...bare.gear, weapons: [] }, magicalItems: [axe] };
    // Axe Load 2, Axes rating 2: Load 0.
    expect(deriveStats(content, armed).load).toBe(deriveStats(content, bare).load - 2);
  });

  it("Hatred reaches kindred cultures; Ghastly Wings strike the Rearward stance for free", () => {
    const highElf = createCharacter(content, {
      ...dwarf,
      cultureId: "high-elves",
      kingsOfMenAttribute: "heart",
      cultureFavouredSkill: "healing",
      cultureProficiency: "swords",
      extraProficiency: "bows",
      distinctiveFeatures: ["fair", "wilful"],
      weapons: ["sword"],
      reward: { id: "keen", target: "sword" },
    });
    const har = adv("har");
    expect(foeAttackRoll(har, newFoe(har, "abcd"), har.attacks[0], target(highElf), enc({ round: 1 })).options.favoured).toBe(true);
    const troll = adv("stone-troll-robber");
    expect(foeAttackRoll(troll, newFoe(troll, "abcd"), troll.attacks[0], target(make()), enc({ round: 1 })).options.favoured).toBe(true);
    const c = make();
    c.state.stance = "rearward";
    const bat = adv("great-carrion-bat");
    const r = foeAttackRoll(bat, newFoe(bat, "abce"), bat.attacks[0], target(c), enc({ round: 1 }));
    expect(r).toMatchObject({ reaches: true, hateCost: 0 });
  });

  it("meeting Fróra gives every hero 1 Treasure", () => {
    const fx = phaseEffects({ yule: false, shadowRemoved: 0, picks: [{ id: "meet-patron", by: "", free: false, patron: "frora" }] }, content.patrons);
    expect(fx.everyHero).toEqual([{ type: "addTreasure", points: 1, carried: false }]);
  });

  it("a Dwarf may take the Moria-madness Flaws instead of the Shadow Path's", () => {
    const c = make();
    const mad = { ...c, state: { ...c.state, shadow: 20 } };
    const r = applyOperation(content, mad, { type: "boutOfMadness", moria: true });
    expect("error" in r ? r.error : r.character.flaws).toEqual(["moria:distracted"]);
    const elf = createCharacter(content, { ...dwarf, cultureId: "elves", cultureFavouredSkill: "lore", cultureProficiency: "bows", distinctiveFeatures: ["fair", "wary"] });
    expect(applyOperation(content, { ...elf, state: { ...elf.state, shadow: 20 } }, { type: "boutOfMadness", moria: true })).toEqual({ error: "invalid" });
  });
});

describe("Journeys in the Dark (Moria p. 34-41)", () => {
  const party = (c: Character): PartyHero[] => [{ id: "a", name: "A", character: c, armourType: null }];
  const journey = (patch: Partial<Journey> = {}) => journeySchema.parse({ hexes: 20, moria: "upper", region: "dark", ...patch });

  it("Delvers use CRAFT; the Moria events table replaces the core one", () => {
    expect(roleSkill("hunter", true)).toBe("craft");
    expect(roleSkill("hunter", false)).toBe("hunting");
    expect([EYE, 1, 3, 6, 10, GANDALF].map((f) => moriaEvent(f))).toEqual(["deadlyDark", "longDark", "watchfulEyes", "branchingPaths", "rightWay", "dreadAndWonder"]);
    const r = applyActivityAction("journey", journey({ phase: "event" }), { type: "setEvent", role: "scout", face: 7, terrain: "normal" });
    expect("error" in r ? r.error : r.data.event?.kind).toBe("branchingPaths");
  });

  it("marches 1 hex (2 miles) on a failure and counts 10 miles a day", () => {
    expect(marchDistance(false, 0, "summer", true)).toBe(1);
    expect(marchDistance(true, 2, "summer", true)).toBe(5);
    expect(journeyDays(journey({ hexes: 20 }))).toBe(4);
    expect(journeyDays(journey({ hexes: 20, forced: true }))).toBe(2);
  });

  it("event consequences: Shadow, Wounds, days, Hope and Eye Awareness", () => {
    const c = make();
    const failed = (kind: JourneyEvent, passed = false) =>
      eventConsequences(journey({ event: { role: "scout", kind, targetId: "a", face: 1, terrain: "normal", result: { passed, icons: 0, by: "a" } } }), party(c), "a", {
        type: "wound",
        severity: { kind: "moderate" },
      });
    expect(failed("deadlyDark")).toMatchObject({ eye: 1, ops: [{ op: { type: "wound" } }] });
    expect(failed("longDark").ops[0].op).toMatchObject({ type: "queueTest", test: { points: 2 } });
    expect(failed("watchfulEyes").eye).toBe(1);
    expect(failed("branchingPaths")).toMatchObject({ days: 1, fatigue: { a: 3 } });
    expect(failed("rightWay", true).days).toBe(-1);
    expect(failed("dreadAndWonder", true).ops[0].op).toEqual({ type: "gainHope", points: 1 });
  });

  it("rolls book tables, ranges included", () => {
    const peril = getTables().rolls.find((x) => x.id === "moria-water-peril")!;
    expect(tableRow(peril, 4)?.name).toBe("Poisoned by the Mines");
    expect(tableRow(peril, EYE)?.name).toBe("Lurking Foe");
    const band = getTables().rolls.find((x) => x.id === "moria-orc-band-leader")!;
    expect(rollTable(band, "normal", () => (8 - 0.5) / 12).row?.name).toBe("Orc-chieftain");
  });
});
