import { describe, expect, it } from "vitest";
import { getCoreContent, getLore, getTables } from "@/content";
import { createCharacter, deriveStats } from "./character";
import { validateCreation, type Creation } from "./creation";
import { encounterSchema, foeAttackRoll, newFoe } from "./combat";

// Hobbit Tales: Fairy-blood, the four adversaries, the Shire tables and lore.
const content = getCoreContent();
const adv = (id: string) => content.adversaries.find((a) => a.id === id)!;

const hobbit: Creation = {
  name: "Rory",
  cultureId: "hobbits",
  attributeSet: 0,
  cultureFavouredSkill: "stealth",
  cultureProficiency: "bows",
  extraProficiency: "swords",
  distinctiveFeatures: ["fairy-blood", "merry"],
  callingId: "warden",
  callingFavouredSkills: ["healing", "insight"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["bow"],
  armour: null,
  helm: false,
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "keen", target: "bow" },
};

describe("Hobbit Tales", () => {
  it("loads its adversaries, tables and lore", () => {
    expect(content.adversaries.filter((a) => a.source.book === "hobbit-tales").map((a) => a.id)).toEqual([
      "dwarven-scoundrels",
      "jack-the-stone-troll",
      "orc-veteran",
      "burnt-beast",
    ]);
    const tables = getTables().rolls.filter((r) => r.group === "hobbit-tales");
    expect(tables).toHaveLength(13);
    expect(tables.find((t) => t.id === "inn-gossip")?.rows.find((r) => r.roll === "gandalf")?.name).toBe("'Mad Baggins'");
    expect(getLore().filter((l) => l.source.book === "hobbit-tales").length).toBeGreaterThan(40);
  });

  it("Fairy-blood joins the Hobbit list of Distinctive Features", () => {
    expect(content.cultures.find((c) => c.id === "hobbits")?.distinctiveFeatures).toContain("fairy-blood");
    expect(content.cultures.find((c) => c.id === "dwarves")?.distinctiveFeatures).not.toContain("fairy-blood");
    expect(validateCreation(content, hobbit)).toEqual([]);
    expect(createCharacter(content, hobbit).distinctiveFeatures).toEqual(["fairy-blood", "merry"]);
  });

  it("the Dwarven 'Scoundrels' Fierce Folk makes the attack Favoured without (1d)", () => {
    const c = createCharacter(content, hobbit);
    const target = { characterId: "hero", character: c, derived: deriveStats(content, c), runeShield: false };
    const dwarves = adv("dwarven-scoundrels");
    const roll = foeAttackRoll(dwarves, newFoe(dwarves, "abcd"), dwarves.attacks[0], target, { ...encounterSchema.parse({}), round: 1 }, { fierce: true });
    expect(roll).toMatchObject({ hateCost: 1, options: { favoured: true, bonusDice: 0 } });
  });
});
