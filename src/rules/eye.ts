import type { Character } from "./character";
import { kinOf } from "./constants";
import { cryptoRng, type Rng } from "./dice";
import { GREY_WIZARD_EYE } from "./lifepath";

// The Eye of Mordor (p. 169-173).

/** Highest entry only (p. 170, as corrected by the errata): Dwarves 1, Dúnedain or Elves 2, High Elves 3, otherwise 0. */
const CULTURE_EYE: Record<string, number> = { dwarves: 1, elves: 2, rangers: 2, "high-elves": 3 };
export const cultureEye = (cultureId: string) => CULTURE_EYE[cultureId] ?? CULTURE_EYE[kinOf(cultureId)] ?? 0;

export function startingEye(heroes: Character[]) {
  const active = heroes.filter((c) => !c.retired && !c.succumbed);
  const parts = {
    culture: Math.max(0, ...active.map((c) => cultureEye(c.cultureId))),
    valour: active.filter((c) => c.valour >= 4).length,
    // Errata: +1 per Famous Weapon or Armour carried (equipped), not +2.
    famous: active.reduce((n, c) => n + c.magicalItems.filter((i) => i.kind === "famous" && i.equipped).length, 0),
    // Favoured by the Grey Wizard (Character Lifepaths p. 10).
    greyWizard: active.filter((c) => c.majorEvent?.id === "favoured-by-gandalf").length * GREY_WIZARD_EYE,
  };
  return { total: parts.culture + parts.valour + parts.famous + parts.greyWizard, parts };
}

export const HUNT_REGIONS = { border: 18, wild: 16, dark: 14 } as const;
export type HuntRegion = keyof typeof HUNT_REGIONS;
/** p. 172; Moria p. 40-42, 177: Fortify the Ancient Halls +4, foes following the Company −2 or −4. */
export const HUNT_MODIFIERS = { blessing: 4, discreet: 2, renown: -2, hunted: -4, fortified: 4, followed: -2, stalked: -4 } as const;
export type HuntModifier = keyof typeof HUNT_MODIFIERS;

/** Saruman shields the Company while his Shadow is below 16 (Hands of the White Wizard p. 116). */
export const sarumanWard = (shadow: number) => (shadow < 10 ? 4 : shadow < 16 ? 2 : 0);

export const huntThreshold = (region: HuntRegion, modifiers: HuntModifier[], sarumanShadow?: number) =>
  HUNT_REGIONS[region] + modifiers.reduce((n, m) => n + HUNT_MODIFIERS[m], 0) + (sarumanShadow === undefined ? 0 : sarumanWard(sarumanShadow));

/** Revealed when Eye Awareness matches or exceeds the Hunt threshold (p. 172). */
export const isRevealed = (eye: number, threshold: number) => eye >= threshold;

/** Index into the ten example Revelation episodes (p. 173). */
export const rollRevelation = (rng: Rng = cryptoRng) => Math.floor(rng() * 10);
