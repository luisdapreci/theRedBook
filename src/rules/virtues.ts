import type { Character } from "./character";
import type { InjuryLevel } from "./combat-state";

/** Virtues usable a limited number of times, and when their uses come back. */
export const LIMITED_VIRTUES = {
  // Once per combat (p. 82, 89).
  "baruk-khazad": { reset: "combat", limit: () => 1 },
  "royalty-revealed": { reset: "combat", limit: () => 1 },
  // Once per Combat, Council or Journey (p. 82): restored after a fight or by hand.
  "the-language-of-birds": { reset: "combat", limit: () => 1 },
  // WISDOM times per Adventuring Phase (p. 84, 88).
  "elbereth-gilthoniel": { reset: "phase", limit: (c: Character) => c.wisdom },
  "foresight-of-their-kindred": { reset: "phase", limit: (c: Character) => c.wisdom },
  // Once per Fellowship Phase (Realms p. 129).
  "favour-of-the-lady": { reset: "phase", limit: () => 1 },
} as const satisfies Record<string, { reset: "combat" | "phase"; limit: (c: Character) => number }>;
export type LimitedVirtue = keyof typeof LIMITED_VIRTUES;
export const LIMITED_VIRTUE_IDS = Object.keys(LIMITED_VIRTUES) as LimitedVirtue[];

export const hasVirtue = (c: Pick<Character, "virtues">, id: string) => c.virtues.some((v) => v.id === id);

export const virtueUsesLeft = (c: Character, id: LimitedVirtue) =>
  hasVirtue(c, id) ? Math.max(0, LIMITED_VIRTUES[id].limit(c) - (c.state.virtueUses[id] ?? 0)) : 0;

/** Ancient Fire (Moria p. 188): Endurance loss from cold, fire and poison is one level lighter; null means none. */
export function injuryLevelFor(c: Pick<Character, "virtues">, source: string, level: InjuryLevel): InjuryLevel | null {
  if (!hasVirtue(c, "ancient-fire") || !["cold", "fire", "poison"].includes(source)) return level;
  return level === "grievous" ? "severe" : level === "severe" ? "moderate" : null;
}
