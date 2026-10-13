import { describe, expect, it } from "vitest";
import { getCoreContent, getLore, getTables } from "@/content";
import { createCharacter, deriveStats, type Character } from "./character";
import type { Creation } from "./creation";
import { encounterSchema, foeAttackRoll, newFoe, type Encounter } from "./combat";

// Ruins of the Lost Realm: adversaries, tables, treasure and lore (Saruman as Patron comes from Hands of the White Wizard).
const content = getCoreContent();
const adversary = (id: string) => content.adversaries.find((a) => a.id === id)!;
const enc = (patch: Partial<Encounter> = {}): Encounter => ({ ...encounterSchema.parse({}), ...patch });

const hobbit: Creation = {
  name: "Tolman",
  cultureId: "hobbits",
  attributeSet: 0,
  cultureFavouredSkill: "stealth",
  cultureProficiency: "bows",
  extraProficiency: "swords",
  distinctiveFeatures: ["eager", "merry"],
  callingId: "scholar",
  callingFavouredSkills: ["lore", "riddle"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["short-sword"],
  armour: null,
  helm: false,
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "keen", target: "short-sword" },
};
const attackOn = (c: Character, id: string, e = enc({ round: 1 })) => {
  const adv = adversary(id);
  return foeAttackRoll(adv, newFoe(adv, "abcd"), adv.attacks[0], { characterId: "hero", character: c, derived: deriveStats(content, c), runeShield: false }, e);
};

describe("Ruins of the Lost Realm", () => {
  it("loads its adversaries, tables, treasure and lore, without a second Saruman Patron", () => {
    const ruins = content.adversaries.filter((a) => a.source.book === "ruins");
    expect(ruins).toHaveLength(25);
    expect(ruins.some((a) => a.id === "zoril" || a.id === "usapthon")).toBe(false);
    expect(content.patrons.filter((p) => p.id === "saruman")).toHaveLength(1);
    expect(getTables().rolls.filter((r) => r.group === "ruins").map((r) => r.id)).toEqual(["lost-in-mount-gram", "wise-women-disposition"]);
    expect(content.treasures.find((t) => t.id === "emerald-bracelet")?.blessings).toEqual(["awareness"]);
    expect(getLore().filter((l) => l.source.book === "ruins").length).toBeGreaterThan(40);
  });

  it("Snow-wights freeze the blood of every hero at the start of the fight, without Hate", () => {
    expect(adversary("snow-wight").abilities.find((a) => a.id === "freeze-the-blood")?.shadow).toMatchObject({ points: 2, targets: "all", free: true });
  });

  it("the Ghost Bird's Wooden Stilts reach Rearward heroes for free", () => {
    const c = createCharacter(content, hobbit);
    const rear: Character = { ...c, state: { ...c.state, stance: "rearward" } };
    const stilts = attackOn(rear, "ghost-bird");
    expect(stilts.reaches).toBe(true);
    expect(stilts.hateCost).toBe(0);
    expect(attackOn(rear, "drustan").reaches).toBe(false);
  });

  it("Radgul's Hatred favours his attacks against Hobbits", () => {
    expect(attackOn(createCharacter(content, hobbit), "radgul").options.favoured).toBe(true);
  });
});
