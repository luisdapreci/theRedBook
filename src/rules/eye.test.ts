import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, type Character } from "./character";
import type { Creation } from "./creation";
import { huntThreshold, isRevealed, rollRevelation, startingEye } from "./eye";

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

describe("Eye of Mordor (p. 169-173)", () => {
  it("starting Eye Awareness: highest culture entry, VALOUR 4+, famous gear", () => {
    expect(startingEye([make(), make()]).total).toBe(0);
    const famous = { uid: "sword00001", kind: "famous" as const, name: "Sting", slot: "weapon" as const, baseId: "short-sword", craftsmanship: "elven" as const, banes: [], qualities: [], awakened: 0, equipped: true, notes: "" };
    const party = [make({ cultureId: "dwarves" }), make({ cultureId: "rangers", valour: 4 }), make({ magicalItems: [famous] as unknown as Character["magicalItems"] })];
    expect(startingEye(party).parts).toEqual({ culture: 2, valour: 1, famous: 1, greyWizard: 0 });
    expect(startingEye(party).total).toBe(4);
  });

  it("Hunt threshold by region and modifiers; revealed at or above it", () => {
    expect(huntThreshold("border", [])).toBe(18);
    expect(huntThreshold("dark", ["discreet", "hunted"])).toBe(12);
    expect(isRevealed(16, huntThreshold("wild", []))).toBe(true);
    expect(isRevealed(15, 16)).toBe(false);
  });

  it("rolls one of the ten Revelation episodes", () => {
    expect(rollRevelation(() => 0)).toBe(0);
    expect(rollRevelation(() => 0.99)).toBe(9);
    expect(content.revelations).toHaveLength(10);
  });
});
