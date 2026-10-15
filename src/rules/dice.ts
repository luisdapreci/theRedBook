// Core Rulebook pp. 17-23 (action resolution); p. 144 (adversary Feat die).
export const EYE = 11;
export const GANDALF = 12;
export const SUCCESS_ICON = 6;

export type FeatFace = number; // 1-10, EYE or GANDALF
export type Rng = () => number; // uniform in [0, 1)
export type Side = "hero" | "shadow";

export type RollOptions = {
  /** Ability rating = base number of Success dice. */
  rating: number;
  tn?: number;
  side?: Side;
  favoured?: boolean;
  illFavoured?: boolean;
  spendHope?: boolean;
  inspired?: boolean;
  /** Another hero spends 1 Hope to support (only one supporter allowed). */
  supported?: boolean;
  bonusDice?: number;
  penaltyDice?: number;
  weary?: boolean;
  miserable?: boolean;
  /** Magical success: auto-pass, roll Success dice only for icons. */
  magical?: boolean;
  /** Skill of the Eldar: a 10 on the Feat die also passes automatically, like a Gandalf rune. */
  eldar?: boolean;
  /** The Feat die shows this face without rolling (Mirror of Galadriel). */
  forceFeat?: FeatFace;
  /** Favoured by the Grey Wizard (Character Lifepaths p. 10): a 1 on the Feat die counts as 11. */
  oneIsEleven?: boolean;
  /** Flat bonus to the total, e.g. Close-fitting (+2 on PROTECTION). */
  modifier?: number;
};

export type Degree = "success" | "great" | "extraordinary";

export type RollResult = {
  featDice: FeatFace[];
  featKept: FeatFace | null;
  featValue: number;
  successDice: number[];
  /** Success dice values after Weary zeroes outlined results. */
  successValues: number[];
  total: number;
  icons: number;
  tn?: number;
  passed?: boolean;
  automatic?: "success" | "failure";
  degree?: Degree;
  successDiceCount: number;
  featMode: "normal" | "favoured" | "ill-favoured";
};

export const cryptoRng: Rng = () => {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0] / 2 ** 32;
};

const roll = (sides: number, rng: Rng) => Math.floor(rng() * sides) + 1;

/** Numeric value of a Feat face; the icons swap meaning for servants of the Shadow. */
export function featValue(face: FeatFace, side: Side = "hero"): number {
  if (face === EYE) return side === "hero" ? 0 : 10;
  if (face === GANDALF) return side === "hero" ? 10 : 0;
  return face;
}

/** Ordering used to pick best/worst Feat die: icon that auto-succeeds ranks highest. */
function featRank(face: FeatFace, side: Side): number {
  const best = side === "hero" ? GANDALF : EYE;
  const worst = side === "hero" ? EYE : GANDALF;
  if (face === best) return 11;
  if (face === worst) return 0;
  return face;
}

export function isAutoSuccessFace(face: FeatFace, side: Side = "hero"): boolean {
  return face === (side === "hero" ? GANDALF : EYE);
}

export function successDiceCount(o: RollOptions): number {
  const hope = o.spendHope ? (o.inspired ? 2 : 1) : 0;
  const support = o.supported ? 1 : 0;
  return Math.max(0, o.rating + hope + support + (o.bonusDice ?? 0) - (o.penaltyDice ?? 0));
}

export function featDiceCount(o: RollOptions): number {
  if (o.magical) return 0;
  if (o.forceFeat) return 1;
  return Boolean(o.favoured) !== Boolean(o.illFavoured) ? 2 : 1;
}

export function degreeFor(icons: number): Degree {
  if (icons >= 2) return "extraordinary";
  if (icons === 1) return "great";
  return "success";
}

export function rollTest(o: RollOptions, rng: Rng = cryptoRng): RollResult {
  const side = o.side ?? "hero";
  // Favoured and Ill-favoured cancel out (p. 20).
  const featMode =
    o.favoured && !o.illFavoured ? "favoured" : o.illFavoured && !o.favoured ? "ill-favoured" : "normal";
  const count = successDiceCount(o);

  const featDice: FeatFace[] = o.magical ? [] : o.forceFeat ? [o.forceFeat] : Array.from({ length: featDiceCount(o) }, () => roll(12, rng));
  const eleven = Boolean(o.oneIsEleven) && side === "hero";
  const rank = (face: FeatFace) => (eleven && face === 1 ? 10.5 : featRank(face, side));
  let featKept: FeatFace | null = null;
  if (featDice.length > 0) {
    featKept = featDice.reduce((a, b) => {
      const better = rank(b) > rank(a);
      return featMode === "ill-favoured" ? (better ? a : b) : better ? b : a;
    });
  }

  const successDice = Array.from({ length: count }, () => roll(6, rng));
  const successValues = successDice.map((d) => (o.weary && d <= 3 ? 0 : d));
  const icons = successDice.filter((d) => d === SUCCESS_ICON).length;
  const fv = featKept === null ? 0 : eleven && featKept === 1 ? 11 : featValue(featKept, side);
  const total = fv + successValues.reduce((a, b) => a + b, 0) + (o.modifier ?? 0);

  let automatic: RollResult["automatic"];
  if (o.magical) automatic = "success";
  else if (featKept !== null && isAutoSuccessFace(featKept, side)) automatic = "success";
  else if (o.eldar && side === "hero" && featKept === 10) automatic = "success";
  else if (o.miserable && side === "hero" && featKept === EYE) automatic = "failure";

  let passed: boolean | undefined;
  if (automatic) passed = automatic === "success";
  else if (o.tn !== undefined) passed = total >= o.tn;

  return {
    featDice,
    featKept,
    featValue: fv,
    successDice,
    successValues,
    total,
    icons,
    tn: o.tn,
    passed,
    automatic,
    degree: passed ? degreeFor(icons) : undefined,
    successDiceCount: count,
    featMode,
  };
}

/** Attribute TN = 20 (or 18 for short campaigns) minus the Attribute rating (p. 18). */
export function attributeTn(attribute: number, base: 20 | 18 = 20): number {
  return base - attribute;
}
