import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { characterSchema, createCharacter, deriveStats, type Character } from "./character";
import { advancementCost, applyAdvancement, availableVirtues, validateAdvancement } from "./advancement";
import type { SkillId } from "./constants";

const content = getCoreContent();

function dwarf(): Character {
  const c = createCharacter(content, {
    name: "Nár",
    cultureId: "dwarves",
    attributeSet: 0,
    cultureFavouredSkill: "craft",
    cultureProficiency: "axes",
    extraProficiency: "bows",
    distinctiveFeatures: ["proud", "stern"],
    callingId: "scholar",
    callingFavouredSkills: ["lore", "riddle"],
    skillRaises: {},
    proficiencyRaises: {},
    weapons: ["axe", "bow"],
    armour: "mail-shirt",
    helm: true,
    shield: null,
    usefulItems: [],
    virtue: { id: "hardiness" },
    reward: { id: "keen", target: "axe" },
  });
  return { ...c, skillPoints: 20, adventurePoints: 20, fellowship: { id: "phase-1", open: true, yule: false, skills: [], proficiencies: [], rank: false, undertakings: [], completed: [] } };
}

describe("advancement costs (p. 119)", () => {
  it("costs the table value of the new level", () => {
    const c = dwarf(); // lore 1, scan 3, axes 2
    expect(advancementCost(c, { skills: ["lore", "scan"], proficiencies: ["axes"] })).toEqual({ skillCost: 8 + 20, adventureCost: 12 });
  });

  it("charges the new VALOUR/WISDOM rank to Adventure points", () => {
    const c = dwarf();
    expect(advancementCost(c, { skills: [], proficiencies: [], rank: { kind: "wisdom", virtue: { id: "confidence" } } }).adventureCost).toBe(8);
  });
});

describe("validateAdvancement", () => {
  it("preserves phase limits across separate purchases and serialization", () => {
    const hero = dwarf();
    hero.skillPoints = 100;
    hero.adventurePoints = 100;
    const saved = characterSchema.parse(JSON.parse(JSON.stringify(applyAdvancement(hero, { skills: ["lore"], proficiencies: ["axes"], rank: { kind: "wisdom", virtue: { id: "confidence" } } }))));
    expect(validateAdvancement(content, saved, { skills: ["lore"], proficiencies: ["axes"], rank: { kind: "valour", reward: { id: "cunning-make", target: "armour" } } }).filter((issue) => issue.code === "oneRankEach")).toHaveLength(3);
    expect(validateAdvancement(content, saved, { skills: ["riddle"], proficiencies: [] })).toEqual([]);
    saved.fellowship!.open = false;
    expect(validateAdvancement(content, saved, { skills: ["riddle"], proficiencies: [] })).toContainEqual({ field: "phase", code: "phaseRequired" });
    delete saved.fellowship;
    expect(validateAdvancement(content, saved, { skills: ["riddle"], proficiencies: [] })).toContainEqual({ field: "phase", code: "phaseRequired" });
  });

  it("rejects spending more than available", () => {
    const issues = validateAdvancement(content, dwarf(), { skills: ["scan", "travel"], proficiencies: [] }); // 20 + 20
    expect(issues).toContainEqual(expect.objectContaining({ field: "skillPoints", code: "notEnoughPoints" }));
  });

  it("allows one rank per skill per phase", () => {
    const issues = validateAdvancement(content, dwarf(), { skills: ["lore", "lore"], proficiencies: [] });
    expect(issues).toContainEqual(expect.objectContaining({ code: "oneRankEach" }));
  });

  it("offers cultural virtues only from WISDOM 2 and only of your culture", () => {
    const c = dwarf();
    const ids = availableVirtues(content, c, 2).map((v) => v.id);
    expect(ids).toContain("stone-hard");
    expect(ids).not.toContain("elvish-dreams");
    expect(availableVirtues(content, c, 1).map((v) => v.id)).not.toContain("stone-hard");
  });

  it("Broken Spells needs three Skills with at least one rank (errata)", () => {
    const c = dwarf();
    const unrated = Object.entries(c.skills).find(([, v]) => v === 0)![0] as SkillId;
    const rated = (Object.entries(c.skills).filter(([, v]) => v > 0).map(([s]) => s) as SkillId[]).slice(0, 3);
    const rank = (skills: SkillId[]) => validateAdvancement(content, c, { skills: [], proficiencies: [], rank: { kind: "wisdom", virtue: { id: "broken-spells", skills } } });
    expect(rank([...rated.slice(0, 2), unrated])).toContainEqual(expect.objectContaining({ code: "brokenSpellsNeedsSkills" }));
    expect(rank(rated.slice(0, 2))).toContainEqual(expect.objectContaining({ code: "brokenSpellsNeedsSkills" }));
    expect(rank(rated)).toEqual([]);
  });

  it("each Virtue can be taken only once (errata)", () => {
    const c = dwarf();
    c.virtues.push({ id: "confidence" });
    expect(availableVirtues(content, c, 2).map((v) => v.id)).not.toContain("confidence");
  });

  it("does not apply the same Reward twice to one item", () => {
    const issues = validateAdvancement(content, dwarf(), { skills: [], proficiencies: [], rank: { kind: "valour", reward: { id: "keen", target: "axe" } } });
    expect(issues).toContainEqual(expect.objectContaining({ code: "rewardAlreadyApplied" }));
  });
});

describe("applyAdvancement", () => {
  it("raises ratings, deducts points and applies virtue effects", () => {
    const c = dwarf();
    const before = deriveStats(content, c);
    const next = applyAdvancement(c, {
      skills: ["lore"],
      proficiencies: ["axes"],
      rank: { kind: "wisdom", virtue: { id: "untameable-spirit" } },
    });
    expect(next.skills.lore).toBe(2);
    expect(next.proficiencies.axes).toBe(3);
    expect(next.wisdom).toBe(2);
    expect(next.skillPoints).toBe(20 - 8);
    expect(next.adventurePoints).toBe(20 - 12 - 8);
    expect(deriveStats(content, next).maxHope).toBe(before.maxHope + 1);
  });

  it("adds Mastery skills to Favoured and a Reward to gear", () => {
    const c = dwarf();
    const wise = applyAdvancement(c, { skills: [], proficiencies: [], rank: { kind: "wisdom", virtue: { id: "mastery", skills: ["awe", "scan"] } } });
    expect(wise.favouredSkills).toEqual(expect.arrayContaining(["awe", "scan"]));
    const brave = applyAdvancement(c, { skills: [], proficiencies: [], rank: { kind: "valour", reward: { id: "cunning-make", target: "armour" } } });
    expect(deriveStats(content, brave).load).toBe(deriveStats(content, c).load - 1); // mail 9 -> 7 -> halved 4 (was 5)
  });
});
