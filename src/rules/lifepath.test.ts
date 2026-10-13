import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, deriveStats } from "./character";
import { previousExperiencePoints, validateCreation, type Creation } from "./creation";
import { rollTest } from "./dice";
import { startingEye } from "./eye";
import { fellowshipRating } from "./fellowship";
import { buildRoll } from "./rolls";

// Character Lifepaths: backstories and Major Events.
const content = getCoreContent();

const hobbit: Creation = {
  name: "Lotho",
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
  weapons: ["bow"],
  armour: null,
  helm: false,
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "keen", target: "bow" },
};
const make = (patch: Partial<Creation>) => createCharacter(content, { ...hobbit, ...patch });
const issues = (patch: Partial<Creation>) => validateCreation(content, { ...hobbit, ...patch }).map((i) => `${i.field}:${i.code}`);

describe("Character Lifepaths", () => {
  it("every backstory is a valid choice for its culture", () => {
    const { cultures, backstories } = content.lifepaths;
    expect(backstories).toHaveLength(36);
    for (const b of backstories) {
      const culture = content.cultures.find((c) => c.id === b.culture)!;
      expect(cultures).toContain(b.culture);
      const set = culture.attributeSets.findIndex((s) => s.strength === b.attributes.strength && s.heart === b.attributes.heart && s.wits === b.attributes.wits);
      expect(set, b.id).toBeGreaterThanOrEqual(0);
      expect(culture.favouredSkillOptions, b.id).toContain(b.favouredSkill);
      for (const f of b.features) expect(culture.distinctiveFeatures, b.id).toContain(f);
    }
    expect(issues({ backstory: "hobbits-3" })).toEqual([]);
    expect(issues({ backstory: "dwarves-1" })).toEqual(["backstory:notAnOption"]);
    expect(make({ backstory: "hobbits-3" }).backstory).toBe("hobbits-3");
  });

  it("Hounded by the Shadow, Destitute and Blessed change scars, experience and Standard of Living", () => {
    expect(make({ majorEvent: { id: "hounded", skills: [] } }).state.shadowScars).toBe(1);
    expect(previousExperiencePoints({ majorEvent: { id: "hounded", skills: [] } })).toBe(20);
    expect(previousExperiencePoints({ majorEvent: { id: "blessed", skills: [] } })).toBe(5);
    const poor = make({ majorEvent: { id: "destitute", skills: [] } });
    expect(deriveStats(content, poor).standardOfLiving).toBe("frugal");
    const rich = make({ majorEvent: { id: "blessed", skills: [] } });
    expect(deriveStats(content, rich).standardOfLiving).toBe("prosperous");
    expect(rich.treasure).toBe(content.standardsOfLiving.find((s) => s.id === "prosperous")!.treasure);
  });

  it("Half-wise, Grim and Clumsy shift Attribute TNs", () => {
    expect(issues({ majorEvent: { id: "grim", skills: [] } })).toEqual(["majorEvent:required"]);
    expect(issues({ majorEvent: { id: "grim", attribute: "heart", skills: [] } })).toEqual(["majorEvent:notAnOption"]);
    const plain = deriveStats(content, make({}));
    const grim = deriveStats(content, make({ majorEvent: { id: "grim", attribute: "wits", skills: [] } }));
    expect(grim.tn.heart).toBe(plain.tn.heart + 1);
    expect(grim.tn.wits).toBe(plain.tn.wits - 1);
  });

  it("Reclusive, Mirthful and Simple change Favoured Skills and the Fellowship rating", () => {
    expect(issues({ majorEvent: { id: "reclusive", skills: ["stealth"] } })).toEqual(["majorEvent:notAnOption"]);
    const loner = make({ majorEvent: { id: "reclusive", skills: ["riddle"] } });
    expect(loner.favouredSkills).toContain("riddle");
    const simple = make({ majorEvent: { id: "simple", skills: ["stealth", "healing"] } });
    expect(simple.favouredSkills).toEqual(["insight"]);
    expect(deriveStats(content, simple).maxHope).toBe(deriveStats(content, make({})).maxHope + 2);
    const merry = make({ majorEvent: { id: "mirthful", skills: ["insight"] } });
    expect(fellowshipRating([loner, merry, merry], undefined, 0).parts.lifepath).toBe(1);
  });

  it("Slender and Vigorous trade Endurance for Parry", () => {
    const base = deriveStats(content, make({}));
    const slender = deriveStats(content, make({ majorEvent: { id: "slender", skills: [] } }));
    expect([slender.maxEndurance, slender.parry]).toEqual([base.maxEndurance - 2, base.parry + 1]);
    const vigorous = deriveStats(content, make({ majorEvent: { id: "vigorous", skills: [] } }));
    expect([vigorous.maxEndurance, vigorous.parry]).toEqual([base.maxEndurance + 2, base.parry - 1]);
  });

  it("Favoured by the Grey Wizard: a 1 on the Feat die counts as 11, and the Eye starts 2 higher", () => {
    const c = make({ majorEvent: { id: "favoured-by-gandalf", skills: [] } });
    expect(startingEye([c]).parts.greyWizard).toBe(2);
    const built = buildRoll(content, c, { kind: "skill", skill: "riddle" });
    expect(built.options.oneIsEleven).toBe(true);
    const one = rollTest({ ...built.options, tn: 11, rating: 0 }, () => 0);
    expect([one.featKept, one.featValue, one.passed]).toEqual([1, 11, true]);
    const favoured = rollTest({ ...built.options, rating: 0, favoured: true }, (() => {
      const v = [0.5 / 12, 9.5 / 12];
      let i = 0;
      return () => v[i++];
    })());
    expect(favoured.featKept).toBe(1);
  });
});
