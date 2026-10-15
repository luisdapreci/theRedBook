import { describe, expect, it } from "vitest";
import { attributeTn, evaluateTest, EYE, featDiceCount, GANDALF, rollTest, successDiceCount, type Rng, type RollOptions } from "./dice";

/** Feeds exact faces: d12 faces first (Feat), then d6 faces (Success), in roll order. */
function fixed(feat: number[], success: number[] = []): Rng {
  const values = [...feat.map((f) => (f - 0.5) / 12), ...success.map((s) => (s - 0.5) / 6)];
  let i = 0;
  return () => {
    if (i >= values.length) throw new Error("rng exhausted");
    return values[i++];
  };
}

describe("physical dice", () => {
  it("calculates the same complete result from entered faces", () => {
    const options = { rating: 2, tn: 18 };
    const faces = { featDice: [8], successDice: [4, 6] };
    expect(evaluateTest(options, faces)).toEqual(rollTest(options, fixed([8], [4, 6])));
    expect(evaluateTest(options, faces)).toMatchObject({ total: 18, icons: 1, passed: true, degree: "great" });
    expect(evaluateTest({ ...options, weary: true }, { featDice: [8], successDice: [3, 6] }).total).toBe(14);
  });

  it.each<RollOptions>([
    { rating: 2, favoured: true }, { rating: 2, illFavoured: true }, { rating: 2, favoured: true, illFavoured: true },
    { rating: 2, side: "shadow", favoured: true }, { rating: 2, miserable: true }, { rating: 2, magical: true },
    { rating: 2, forceFeat: GANDALF }, { rating: 0, eldar: true }, { rating: 2, oneIsEleven: true, favoured: true },
    { rating: 1, spendHope: true, inspired: true, supported: true, modifier: 2, weary: true },
  ])("preserves automatic evaluation for %j", (options) => {
    for (const value of [0, 0.2, 0.79, 0.88, 0.99]) {
      const result = rollTest(options, () => value);
      expect(evaluateTest(options, result)).toEqual(result);
    }
  });

  it.each([
    { featDice: [], successDice: [1] }, { featDice: [1, 2], successDice: [1] },
    { featDice: [13], successDice: [1] }, { featDice: [1.5], successDice: [1] },
    { featDice: [1], successDice: [] }, { featDice: [1], successDice: [0] },
    { featDice: [1], successDice: [7] }, { featDice: [1], successDice: [Number.NaN] },
  ])("rejects invalid faces without substituting random dice: %j", (faces) => {
    expect(() => evaluateTest({ rating: 1 }, faces)).toThrow("Invalid dice");
  });

  it("rejects editable replacements for a forced Feat and Feat dice on magical tests", () => {
    expect(() => evaluateTest({ rating: 0, forceFeat: GANDALF }, { featDice: [1], successDice: [] })).toThrow();
    expect(() => evaluateTest({ rating: 0, magical: true }, { featDice: [GANDALF], successDice: [] })).toThrow();
  });
});

describe("attributeTn (p. 18)", () => {
  it("is 20 minus the attribute, or 18 for short campaigns", () => {
    expect(attributeTn(7)).toBe(13);
    expect(attributeTn(7, 18)).toBe(11);
  });
});

describe("rollTest basics (p. 17-18)", () => {
  it.each<RollOptions>([
    { rating: 0 }, { rating: 0, favoured: false }, { rating: 0, illFavoured: false },
    { rating: 0, favoured: true }, { rating: 0, illFavoured: true },
    { rating: 0, favoured: true, illFavoured: true },
    { rating: 0, magical: true }, { rating: 0, magical: true, favoured: true },
    { rating: 0, forceFeat: GANDALF, favoured: true },
  ])("uses the same Feat count for previews and execution: %j", (options) => {
    expect(rollTest(options, () => 0.5).featDice).toHaveLength(featDiceCount(options));
  });

  it("adds Feat and Success dice and compares to TN", () => {
    // Hanar's example: Awareness 2, Feat 8, Success 4 and 5 vs TN 13.
    const r = rollTest({ rating: 2, tn: 13 }, fixed([8], [4, 5]));
    expect(r.total).toBe(17);
    expect(r.passed).toBe(true);
    expect(r.degree).toBe("success");
  });

  it("rolls only the Feat die when the rating is zero", () => {
    const r = rollTest({ rating: 0, tn: 14 }, fixed([9]));
    expect(r.successDice).toEqual([]);
    expect(r.passed).toBe(false);
  });

  it("counts the Eye as zero for heroes", () => {
    const r = rollTest({ rating: 1, tn: 4 }, fixed([EYE], [5]));
    expect(r.featValue).toBe(0);
    expect(r.total).toBe(5);
    expect(r.passed).toBe(true);
  });

  it("Gandalf rune is an automatic success regardless of TN", () => {
    const r = rollTest({ rating: 1, tn: 30 }, fixed([GANDALF], [1]));
    expect(r.automatic).toBe("success");
    expect(r.passed).toBe(true);
  });

  it("leaves pass/fail undefined without a TN", () => {
    expect(rollTest({ rating: 1 }, fixed([5], [5])).passed).toBeUndefined();
  });
});

describe("degree of success (p. 18)", () => {
  it.each([
    [[5, 5], "success"],
    [[6, 5], "great"],
    [[6, 6], "extraordinary"],
  ] as const)("%j -> %s", (dice, degree) => {
    expect(rollTest({ rating: 2, tn: 10 }, fixed([10], [...dice])).degree).toBe(degree);
  });

  it("has no degree on failure even with icons", () => {
    const r = rollTest({ rating: 1, tn: 20 }, fixed([1], [6]));
    expect(r.passed).toBe(false);
    expect(r.icons).toBe(1);
    expect(r.degree).toBeUndefined();
  });
});

describe("Favoured / Ill-favoured (p. 20)", () => {
  it("Favoured keeps the best Feat die, rune beats 10", () => {
    expect(rollTest({ rating: 0, favoured: true }, fixed([10, GANDALF])).featKept).toBe(GANDALF);
    expect(rollTest({ rating: 0, favoured: true }, fixed([EYE, 2])).featKept).toBe(2);
  });

  it("Ill-favoured keeps the worst Feat die, Eye is worst", () => {
    expect(rollTest({ rating: 0, illFavoured: true }, fixed([3, EYE])).featKept).toBe(EYE);
    expect(rollTest({ rating: 0, illFavoured: true }, fixed([GANDALF, 7])).featKept).toBe(7);
  });

  it("both at once roll a single Feat die", () => {
    const r = rollTest({ rating: 0, favoured: true, illFavoured: true }, fixed([4]));
    expect(r.featDice).toHaveLength(1);
    expect(r.featMode).toBe("normal");
  });
});

describe("bonus and penalty dice (p. 20-21)", () => {
  it("Hope gives 1d, 2d when Inspired", () => {
    expect(successDiceCount({ rating: 2, spendHope: true })).toBe(3);
    expect(successDiceCount({ rating: 2, spendHope: true, inspired: true })).toBe(4);
  });

  it("Inspired alone gives nothing without spending Hope", () => {
    expect(successDiceCount({ rating: 2, inspired: true })).toBe(2);
  });

  it("matches the book example: support 1d + inspired Hope 2d - penalty 1d = +2d", () => {
    expect(
      successDiceCount({ rating: 1, supported: true, spendHope: true, inspired: true, penaltyDice: 1 }),
    ).toBe(3);
  });

  it("cannot go below zero Success dice", () => {
    expect(successDiceCount({ rating: 1, penaltyDice: 3 })).toBe(0);
  });
});

describe("conditions (p. 22)", () => {
  it("Weary zeroes outlined results 1-3 but keeps icons", () => {
    const r = rollTest({ rating: 3, tn: 14, weary: true }, fixed([8], [3, 4, 6]));
    expect(r.successValues).toEqual([0, 4, 6]);
    expect(r.total).toBe(18);
    expect(r.icons).toBe(1);
  });

  it("Miserable fails automatically on an Eye", () => {
    const r = rollTest({ rating: 3, tn: 5, miserable: true }, fixed([EYE], [6, 6, 6]));
    expect(r.automatic).toBe("failure");
    expect(r.passed).toBe(false);
  });

  it("Miserable does not affect other Feat results", () => {
    expect(rollTest({ rating: 1, tn: 5, miserable: true }, fixed([5], [1])).passed).toBe(true);
  });
});

describe("Magical success (p. 21)", () => {
  it("passes automatically and rolls only Success dice", () => {
    const r = rollTest({ rating: 2, tn: 30, magical: true }, fixed([], [6, 2]));
    expect(r.featDice).toEqual([]);
    expect(r.passed).toBe(true);
    expect(r.degree).toBe("great");
  });
});

describe("Shadow side Feat die (p. 144)", () => {
  it("Eye is highest and an automatic success; rune is 0", () => {
    const eye = rollTest({ rating: 0, tn: 30, side: "shadow" }, fixed([EYE]));
    expect(eye.featValue).toBe(10);
    expect(eye.automatic).toBe("success");

    const rune = rollTest({ rating: 1, tn: 30, side: "shadow" }, fixed([GANDALF], [4]));
    expect(rune.featValue).toBe(0);
    expect(rune.passed).toBe(false);
  });

  it("Favoured adversary prefers the Eye over the rune", () => {
    expect(rollTest({ rating: 0, side: "shadow", favoured: true }, fixed([GANDALF, EYE])).featKept).toBe(EYE);
  });
});
