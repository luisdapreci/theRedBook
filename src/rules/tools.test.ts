import { describe, expect, it } from "vitest";
import { getCoreContent, getTables } from "@/content";
import { EYE, GANDALF, rollTest, type Rng } from "./dice";
import { featEntry, generateNamelessThing, randomName, rollOdds } from "./tools";

const content = getCoreContent();
const lcg = (seed: number): Rng => () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32;
  return seed / 2 ** 32;
};

describe("roll odds", () => {
  it("matches hand-computed cases", () => {
    // No Success dice, TN 1: everything but the Eye (worth 0) succeeds.
    expect(rollOdds({ dice: 0, tn: 1 }).success).toBeCloseTo(11 / 12);
    expect(rollOdds({ dice: 1, tn: 1 }).success).toBeCloseTo(1);
    // Weary: an Eye plus a 1-3 is 0.
    expect(rollOdds({ dice: 1, tn: 1, weary: true }).success).toBeCloseTo(11 / 12 + 1 / 24);
    // Miserable: the Eye always fails.
    expect(rollOdds({ dice: 1, tn: 1, miserable: true }).success).toBeCloseTo(11 / 12);
    // Only the rune can beat an impossible TN.
    expect(rollOdds({ dice: 0, tn: 40 }).success).toBeCloseTo(1 / 12);
    expect(rollOdds({ dice: 0, tn: 40, favoured: true }).success).toBeCloseTo(1 - (11 / 12) ** 2);
  });

  it("agrees with simulated rolls", () => {
    const o = { dice: 3, tn: 16, favoured: true, weary: true };
    const odds = rollOdds(o);
    const rng = lcg(42);
    let ok = 0;
    let great = 0;
    const n = 40000;
    for (let i = 0; i < n; i++) {
      const r = rollTest({ rating: o.dice, tn: o.tn, favoured: true, weary: true }, rng);
      if (r.passed) {
        ok++;
        if (r.icons >= 1) great++;
      }
    }
    expect(Math.abs(ok / n - odds.success)).toBeLessThan(0.01);
    expect(Math.abs(great / n - odds.great)).toBeLessThan(0.01);
    expect(odds.extraordinary).toBeLessThanOrEqual(odds.great);
  });
});

describe("generators", () => {
  it("uses the actual Eye/Gandalf endpoints for all six Nameless Thing tables", () => {
    const table = getTables().namelessThing;
    expect([featEntry(table.names, EYE), featEntry(table.names, GANDALF)]).toEqual(["The Bane", "The Flame"]);
    expect([featEntry(table.shapes, EYE), featEntry(table.shapes, GANDALF)]).toEqual(["Bat-like", "Troll-like"]);
    expect([featEntry(table.before, EYE), featEntry(table.before, GANDALF)]).toEqual(["notice a deadly silence", "feel a terrible cold"]);
    expect([featEntry(table.first, EYE), featEntry(table.first, GANDALF)]).toEqual(["a great shadow, with a dark form in its midst", "a beautiful creature, a phantom of the mind"]);
    expect([featEntry(table.abilities, EYE), featEntry(table.abilities, GANDALF)]).toEqual(["Thing of Terror", "Fear of Fire"]);
    for (const [face, level, armour, endurance, might, proficiency, abilities] of [[EYE, 12, 5, 120, 3, 4, 5], [GANDALF, 6, 2, 60, 2, 2, 2]] as const) {
      const random = lcg(123);
      let first = true;
      const thing = generateNamelessThing(table, () => {
        if (first) { first = false; return (face - 0.5) / 12; }
        return random();
      });
      expect(thing.stats).toEqual({ level, armour, endurance, might, proficiency, abilities });
      expect(thing.attacks.every((attack) => attack.rating === proficiency)).toBe(true);
      expect(thing.abilities).toHaveLength(abilities + 2);
    }
  });

  it("reads Feat-die tables: rune, 1-10, Eye", () => {
    const chetwood = getTables().encounters.find((x) => x.id === "chetwood")!;
    expect(featEntry(chetwood, GANDALF).name).toBe("Fitch Talltree");
    expect(featEntry(chetwood, 7).name).toBe("Sinkhole");
    expect(featEntry(chetwood, EYE).name).toBe("Troll of the Weather Hills");
  });

  it("creates a Nameless Thing with two attack forms and its Fell abilities", () => {
    for (let seed = 1; seed < 30; seed++) {
      const thing = generateNamelessThing(getTables().namelessThing, lcg(seed));
      expect(thing.attacks).toHaveLength(2);
      expect(thing.attacks[0].name).not.toBe(thing.attacks[1].name);
      expect(thing.abilities).toHaveLength(thing.stats.abilities + 2);
      expect(new Set(thing.abilities).size).toBe(thing.abilities.length);
      expect(thing.abilities.slice(-2)).toEqual(["Fear of Fire", "Hate Sunlight"]);
    }
  });

  it("names follow the culture's lists", () => {
    const bree = content.cultures.find((c) => c.id === "men-of-bree")!;
    const name = randomName(bree, "female", lcg(3));
    expect(bree.names.female.some((n) => name.startsWith(n))).toBe(true);
  });

  it("Undead have Thing of Terror instead of Strike Fear (errata)", () => {
    const wight = content.adversaries.find((a) => a.id === "barrow-wight")!;
    expect(wight.abilities.map((a) => a.id)).toContain("thing-of-terror");
    expect(wight.abilities.map((a) => a.id)).not.toContain("strike-fear");
  });
});
