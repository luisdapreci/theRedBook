import { describe, expect, it } from "vitest";
import { getCoreContent, getLore, getTables } from "@/content";
import { createCharacter, type Character } from "./character";
import type { Creation } from "./creation";
import { applyOperation } from "./operations";
import { phaseEffects, validatePlan } from "./fellowship";

// Tales from the Lone-lands: adversaries, voyage and northern waste tables, treasure, undertakings and lore.
const content = getCoreContent();

const bree: Creation = {
  name: "Tom",
  cultureId: "men-of-bree",
  attributeSet: 0,
  cultureFavouredSkill: "insight",
  cultureProficiency: "axes",
  extraProficiency: "bows",
  distinctiveFeatures: ["eager", "rustic"],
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

describe("Tales from the Lone-lands", () => {
  it("loads its adversaries, tables, treasures and lore", () => {
    expect(content.adversaries.filter((a) => a.source.book === "lone-lands")).toHaveLength(12);
    expect(getTables().rolls.filter((r) => r.group === "lone-lands").map((r) => r.id)).toEqual(["voyage-events", "northern-waste-events"]);
    expect(content.treasures.find((t) => t.id === "ring-of-gurgolwen")?.blessings).toEqual(["awe", "craft"]);
    expect(getLore().some((l) => l.id === "heroic-lineage")).toBe(true);
  });

  it("Journey to the Stone of the Hapless recovers Hope equal to Shadow Scars", () => {
    const c = createCharacter(content, bree);
    const scarred: Character = { ...c, state: { ...c.state, hope: 0, shadowScars: 2 } };
    const plan = { yule: false, shadowRemoved: 0, picks: [{ id: "stone-of-the-hapless" as const, by: "", free: false }] };
    expect(validatePlan(plan, [{ id: "h1", character: scarred }])).toBeNull();
    const fx = phaseEffects(plan, content.patrons);
    expect(fx.everyHero).toEqual([{ type: "scarHope" }]);
    const r = applyOperation(content, scarred, fx.everyHero[0]);
    expect("error" in r ? r.error : r.character.state.hope).toBe(2);
  });
});
