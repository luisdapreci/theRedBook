import type { StriderTables } from "@/content/schemas";
import { cryptoRng, EYE, GANDALF, type FeatFace, type Rng, type RollResult } from "./dice";
import { equippedFamous } from "./treasure";
import type { Character } from "./character";

// The One Ring: Strider Mode (solo play).

export type Chance = keyof StriderTables["telling"]["thresholds"];
export const CHANCES: Chance[] = ["certain", "likely", "middling", "doubtful", "unthinkable"];

const roll = (sides: number, rng: Rng) => Math.floor(rng() * sides) + 1;
export const rollFeatDie = (rng: Rng = cryptoRng): FeatFace => roll(12, rng);
export const rollSuccessDie = (rng: Rng = cryptoRng) => roll(6, rng);

/** Telling Table (p. 10): yes on the threshold or better; the rune is always yes and the Eye always no, both with a twist. */
export function tellingAnswer(tables: StriderTables, chance: Chance, face: FeatFace): { yes: boolean; extreme: boolean } {
  if (face === GANDALF) return { yes: true, extreme: true };
  if (face === EYE) return { yes: false, extreme: true };
  return { yes: face >= tables.telling.thresholds[chance], extreme: false };
}

/** Fortune, Ill-fortune and Revelation tables are read off a single Feat die. */
export function featTableEntry(table: { eye: string; rows: string[]; gandalf: string }, face: FeatFace): string {
  if (face === EYE) return table.eye;
  if (face === GANDALF) return table.gandalf;
  return table.rows[face - 1];
}

/** Lore Table (p. 11-12): the Feat die picks the section, a Success die the row. */
export function loreEntry(tables: StriderTables, face: FeatFace, successDie: number): [string, string, string] {
  const section = face === EYE ? tables.lore.eye : face === GANDALF ? tables.lore.gandalf : tables.lore.numbers[face - 1];
  return section[successDie - 1];
}

/** Reading the Feat die (p. 8): a successful rune invites Fortune, a failed Eye Ill-fortune. */
export function fortuneFor(r: RollResult): "fortune" | "illFortune" | null {
  if (r.featKept === GANDALF && r.passed) return "fortune";
  if (r.featKept === EYE && r.passed === false) return "illFortune";
  return null;
}

/** Starting Eye Awareness for a lone hero (p. 13). */
export function striderStartingEye(c: Pick<Character, "valour" | "cultureId" | "magicalItems">): number {
  let eye = 0;
  if (c.valour >= 4) eye += 1;
  if (c.cultureId === "dwarves") eye += 1;
  if (c.cultureId === "elves" || c.cultureId === "rangers") eye += 2;
  eye += (["weapon", "armour", "helm", "shield"] as const).reduce((n, slot) => n + equippedFamous(c, slot).length, 0);
  return eye;
}

/** Solo Fellowship score (p. 4): 3 plus bonuses from Virtues, Blessings and Patron (added by the player). */
export const STRIDER_FELLOWSHIP = 3;
