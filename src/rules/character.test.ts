import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, deriveStats } from "./character";
import { masterySkillOptions, previousExperienceSpent, raiseCost, SKILL_LEVEL_COST, validateCreation, type Creation, type HeirContext } from "./creation";

const content = getCoreContent();
const culture = (id: string) => content.cultures.find((c) => c.id === id)!;

const hobbit: Creation = {
  name: "Folco Boffin",
  cultureId: "hobbits",
  attributeSet: 0, // STR 3, HEART 6, WITS 5
  cultureFavouredSkill: "stealth",
  cultureProficiency: "bows",
  extraProficiency: "swords",
  distinctiveFeatures: ["merry", "inquisitive"],
  callingId: "treasure-hunter",
  callingFavouredSkills: ["explore", "scan"],
  skillRaises: { lore: 2 },
  proficiencyRaises: {},
  weapons: ["bow", "short-sword"],
  armour: "leather-shirt",
  helm: false,
  shield: "buckler",
  usefulItems: [{ name: "Pipe", skill: "insight" }],
  virtue: { id: "hardiness" },
  reward: { id: "keen", target: "short-sword" },
};

describe("previous experience (p. 46)", () => {
  it("matches the book example: LORE 1 -> 4 costs 10", () => {
    expect(raiseCost(SKILL_LEVEL_COST, 1, 4)).toBe(10);
  });

  it("counts only raises above the culture rating", () => {
    expect(previousExperienceSpent(culture("hobbits"), hobbit)).toBe(3); // LORE 0 -> 2 = 1 + 2
  });

  it("cannot buy a skill above 4", () => {
    expect(raiseCost(SKILL_LEVEL_COST, 0, 5)).toBe(Infinity);
  });
});

describe("validateCreation", () => {
  it.each(["stealth", "explore", "scan"] as const)("rejects Mastery for already favoured %s", (skill) => {
    expect(validateCreation(content, { ...hobbit, virtue: { id: "mastery", skills: [skill, "awe"] } }))
      .toContainEqual({ field: "virtue", code: "notAnOption" });
  });

  it("keeps selected Mastery skills available and requires two distinct new skills", () => {
    const draft: Creation = { ...hobbit, virtue: { id: "mastery", skills: ["awe", "lore"] } };
    expect(masterySkillOptions(draft)).toEqual(expect.arrayContaining(["awe", "lore"]));
    expect(validateCreation(content, draft)).toEqual([]);
    expect(createCharacter(content, draft).favouredSkills).toHaveLength(5);
    for (const skills of [[], ["awe"], ["awe", "awe"]] as const) {
      expect(validateCreation(content, { ...draft, virtue: { id: "mastery", skills: [...skills] } }))
        .toContainEqual({ field: "virtue", code: "masteryNeedsTwoSkills" });
    }
  });

  it("excludes family heritage and skills added by a Major Event from Mastery", () => {
    const heir: HeirContext = { reserve: 10, standard: "common", favouredSkills: ["lore"], heirlooms: [] };
    const draft: Creation = {
      ...hobbit,
      heir: { of: "00000000-0000-4000-8000-000000000001", heritageSkill: "lore", heirlooms: [] },
      majorEvent: { id: "reclusive", skills: ["hunting"] },
      virtue: { id: "mastery", skills: ["lore", "hunting"] },
    };
    expect(masterySkillOptions(draft, heir)).not.toContain("lore");
    expect(masterySkillOptions(draft, heir)).not.toContain("hunting");
    expect(validateCreation(content, draft, heir)).toContainEqual({ field: "virtue", code: "notAnOption" });
  });

  it("preserves Major Events removing favoured status after Mastery", () => {
    const draft: Creation = {
      ...hobbit,
      virtue: { id: "mastery", skills: ["awe", "lore"] },
      majorEvent: { id: "mirthful", skills: ["awe"] },
    };
    expect(validateCreation(content, draft)).toEqual([]);
    expect(createCharacter(content, draft).favouredSkills).not.toContain("awe");
  });

  it("accepts a valid Hobbit", () => {
    expect(validateCreation(content, hobbit)).toEqual([]);
  });

  it("enforces culture weapon limits and one weapon per proficiency", () => {
    const issues = validateCreation(content, { ...hobbit, weapons: ["great-bow", "bow"] });
    expect(issues.map((i) => i.code)).toEqual(expect.arrayContaining(["forbidden", "onePerProficiency"]));
  });

  it("enforces Standard of Living for mail", () => {
    const issues = validateCreation(content, { ...hobbit, armour: "coat-of-mail" });
    expect(issues).toContainEqual(expect.objectContaining({ field: "armour", code: "standardOfLiving" }));
  });

  it("rejects overspent previous experience", () => {
    const issues = validateCreation(content, { ...hobbit, skillRaises: { lore: 4, athletics: 2 } });
    expect(issues).toContainEqual(expect.objectContaining({ code: "overspent" }));
  });

  it("requires Kings of Men attribute for Rangers", () => {
    const ranger: Creation = {
      ...hobbit,
      cultureId: "rangers",
      cultureFavouredSkill: "hunting",
      cultureProficiency: "swords",
      extraProficiency: "bows",
      distinctiveFeatures: ["bold", "stern"],
      weapons: ["long-sword", "bow"],
      reward: { id: "keen", target: "long-sword" },
    };
    expect(validateCreation(content, ranger)).toContainEqual(expect.objectContaining({ field: "kingsOfMenAttribute" }));
    expect(validateCreation(content, { ...ranger, kingsOfMenAttribute: "heart" })).toEqual([]);
  });
});

describe("createCharacter / deriveStats (p. 29-30, 38, 69-71)", () => {
  it("selects TN independently from solo character benefits and preserves legacy defaults", () => {
    const shortCampaign = createCharacter(content, { ...hobbit, tnBase: 18 });
    expect(deriveStats(content, shortCampaign).tnBase).toBe(18);
    expect(shortCampaign.striderMode).toBe(false);
    expect(shortCampaign.distinctiveFeatures).not.toContain("strider");
    const solo = createCharacter(content, { ...hobbit, striderMode: true, tnBase: 20 });
    expect(deriveStats(content, solo).tnBase).toBe(20);
    expect(solo.distinctiveFeatures).toContain("strider");
    delete solo.tnBase;
    expect(deriveStats(content, solo).tnBase).toBe(18);
  });

  it("derives Hobbit stats", () => {
    const c = createCharacter(content, hobbit);
    const d = deriveStats(content, c);
    expect(d.tn).toEqual({ strength: 17, heart: 14, wits: 15 });
    expect(d.maxEndurance).toBe(3 + 18 + 2); // + Hardiness
    expect(d.maxHope).toBe(6 + 10);
    expect(d.parry).toBe(5 + 12);
    expect(d.shieldParry).toBe(1);
    expect(d.load).toBe(2 + 1 + 3 + 2); // bow, short sword, leather shirt, buckler
    expect(c.skills.lore).toBe(2);
    expect(c.favouredSkills.sort()).toEqual(["explore", "scan", "stealth"]);
    expect(c.treasure).toBe(30);
    expect(c.state.endurance).toBe(d.maxEndurance);
    expect(d.weary).toBe(false);
    expect(d.miserable).toBe(false);
  });

  it("halves Dwarf armour Load, rounding up, but not shields", () => {
    const dwarf = createCharacter(content, {
      ...hobbit,
      cultureId: "dwarves",
      cultureFavouredSkill: "craft",
      cultureProficiency: "axes",
      extraProficiency: "bows",
      distinctiveFeatures: ["proud", "stern"],
      weapons: ["axe"],
      armour: "mail-shirt",
      helm: true,
      shield: "shield",
      reward: { id: "keen", target: "axe" },
    });
    // axe 2 + mail 9->5 + helm 4->2 + shield 4
    expect(deriveStats(content, dwarf).load).toBe(13);
  });

  it("applies Prowess, Nimbleness and Kings of Men", () => {
    const c = createCharacter(content, {
      ...hobbit,
      cultureId: "rangers",
      kingsOfMenAttribute: "strength",
      attributeSet: 4, // 5/5/4
      virtue: { id: "prowess", attribute: "wits" },
    });
    const d = deriveStats(content, c);
    expect(c.attributes.strength).toBe(6);
    expect(d.tn.wits).toBe(20 - 4 - 1);
    expect(d.maxEndurance).toBe(6 + 20);
  });

  it("flags Weary and Miserable from current state", () => {
    const c = createCharacter(content, hobbit);
    const d0 = deriveStats(content, c);
    c.state.endurance = d0.load;
    c.state.shadow = 3;
    c.state.shadowScars = 1;
    c.state.hope = 4;
    const d = deriveStats(content, c);
    expect(d.weary).toBe(true);
    expect(d.miserable).toBe(true);
  });
});
