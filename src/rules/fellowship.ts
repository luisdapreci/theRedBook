import { z } from "zod";
import type { Patron } from "@/content/schemas";
import { SONG_KINDS, type Song } from "@/lib/campaign";
import type { Character } from "./character";
import { EYE, GANDALF, type FeatFace } from "./dice";
import { EVENT_FELLOWSHIP } from "./lifepath";
import type { Operation } from "./operations";
import { ELF_LANDS } from "./operations";
import { newUid } from "./treasure";
import { STRIDER_FELLOWSHIP } from "./strider";

// Fellowship rating (p. 54-55) and Fellowship Phase undertakings (p. 121-123).

/** Yule undertakings may be chosen by any number of heroes; `free` names the Calling that makes it free. */
export const UNDERTAKINGS = {
  "fortify-halls": { yule: false, free: null },
  "gather-rumours": { yule: false, free: "warden" },
  "heal-scars": { yule: true, free: null },
  "meet-patron": { yule: false, free: "messenger" },
  "ponder-maps": { yule: false, free: "scholar" },
  "raise-heir": { yule: true, free: null },
  "recount-story": { yule: true, free: null },
  "strengthen-fellowship": { yule: false, free: "captain" },
  "study-magical-items": { yule: false, free: "treasure-hunter" },
  "write-song": { yule: false, free: "champion" },
  "visit-treasury": { yule: false, free: null },
  // Tales from the Lone-lands p. 40.
  "stone-of-the-hapless": { yule: false, free: null },
  "hunt-with-the-lossoth": { yule: false, free: null },
} as const;
export type UndertakingId = keyof typeof UNDERTAKINGS;
export const UNDERTAKING_IDS = Object.keys(UNDERTAKINGS) as UndertakingId[];

type Hero = { id: string; character: Character };

export function fellowshipRating(heroes: Character[], patron: Patron | undefined, bonus: number) {
  const available = heroes.filter((hero) => !hero.retired && !hero.succumbed);
  const solo = available.length === 1 && available[0].striderMode;
  const active = solo ? available : available.filter((hero) => !hero.striderMode);
  const parts = {
    heroes: solo ? STRIDER_FELLOWSHIP : active.length,
    // Bree-blood (Men of Bree blessing) and Three is Company (p. 86).
    breeBlood: active.filter((c) => c.cultureId === "men-of-bree").length,
    threeIsCompany: active.filter((c) => c.virtues.some((v) => v.id === "three-is-company")).length,
    // Twice-baked Honey-cakes (Peoples of Wilderland p. 4).
    honeyCakes: active.filter((c) => c.virtues.some((v) => v.id === "twice-baked-honey-cakes")).length,
    // Reclusive -1, Mirthful +1 (Character Lifepaths p. 9).
    lifepath: active.reduce((n, c) => n + ((c.majorEvent && EVENT_FELLOWSHIP[c.majorEvent.id]) ?? 0), 0),
    patron: patron?.fellowship ?? 0,
    bonus,
  };
  return { total: Object.values(parts).reduce((a, b) => a + b, 0), parts };
}

/** Free undertakings for the Callings in the Company (p. 121). */
export const freeUndertakings = (heroes: Pick<Character, "callingId">[]) =>
  UNDERTAKING_IDS.filter((id) => heroes.some((h) => h.callingId === UNDERTAKINGS[id].free));

export const phasePlanSchema = z.object({
  yule: z.boolean(),
  shadowRemoved: z.number().int().min(0).max(3),
  /** Spent in an Elf-land (Realms of the Three Rings p. 8). */
  elfLand: z.enum(["", ...ELF_LANDS]).optional(),
  picks: z
    .array(
      z.object({
        id: z.enum(UNDERTAKING_IDS as [UndertakingId, ...UndertakingId[]]),
        /** The hero taking it; "" for the Company as a whole. */
        by: z.string().max(60).default(""),
        free: z.boolean().default(false),
        patron: z.string().max(40).optional(),
        song: z.object({ title: z.string().trim().min(1).max(80), kind: z.enum(SONG_KINDS) }).optional(),
      }),
    )
    .max(12),
});
export type PhasePlan = z.infer<typeof phasePlanSchema>;

/** Checks the choice of undertakings against p. 121; returns an error code or null. */
export function validatePlan(plan: PhasePlan, heroes: Hero[]): string | null {
  const free = plan.picks.filter((p) => p.free);
  const chosen = plan.picks.filter((p) => !p.free);
  if (free.length > 1) return "tooManyFree";
  if (free.some((p) => !freeUndertakings(heroes.map((h) => h.character)).includes(p.id))) return "notFree";
  const ids = new Set(heroes.map((h) => h.id));
  if (plan.picks.some((pick) => pick.by && !ids.has(pick.by))) return "needsHero";
  if (plan.yule) {
    if (chosen.some((p) => !ids.has(p.by))) return "needsHero";
    if (new Set(chosen.map((p) => p.by)).size < chosen.length) return "onePerHero";
  } else {
    if (chosen.length > 1) return "tooMany";
    if (plan.picks.some((p) => UNDERTAKINGS[p.id].yule)) return "yuleOnly";
  }
  if (plan.picks.some((p) => UNDERTAKINGS[p.id].yule && !ids.has(p.by))) return "needsHero";
  const shared = plan.picks.filter((p) => !UNDERTAKINGS[p.id].yule).map((p) => p.id);
  if (new Set(shared).size < shared.length) return "duplicate";
  if (plan.picks.some((p) => p.id === "write-song" && !p.song)) return "needsSong";
  return null;
}

/** What the chosen undertakings change for the Company and its heroes. */
export function phaseEffects(plan: PhasePlan, patrons: Patron[]) {
  let bonus = 0;
  const songs: Song[] = [];
  const heroOps: { characterId: string; op: Operation }[] = [];
  const everyHero: Operation[] = [];
  for (const p of plan.picks) {
    if (p.id === "strengthen-fellowship") bonus += 1;
    const advantage = p.id === "meet-patron" ? patrons.find((x) => x.id === p.patron)?.advantage : undefined;
    // Bilbo (p. 52): meeting him raises Fellowship by 1.
    if (advantage === "meetBonus") bonus += 1;
    // Fróra (Moria p. 18): 1 Treasure for each hero in the Company.
    if (advantage === "meetTreasure") everyHero.push({ type: "addTreasure", points: 1, carried: false });
    // Círdan's Hearth (Realms p. 21): each hero may remove 1 Shadow.
    if (p.id === "meet-patron" && p.patron === "cirdan") everyHero.push({ type: "loseShadow", points: 1 });
    if (p.id === "write-song" && p.song) songs.push({ uid: newUid(), title: p.song.title, kind: p.song.kind, used: false });
    if (p.id === "heal-scars" && p.by) heroOps.push({ characterId: p.by, op: { type: "healScars" } });
    // Journey to the Stone of the Hapless: Hope equal to one's Shadow Scars.
    if (p.id === "stone-of-the-hapless") {
      if (p.by) heroOps.push({ characterId: p.by, op: { type: "scarHope" } });
      else everyHero.push({ type: "scarHope" });
    }
  }
  return {
    bonus,
    pondered: plan.picks.some((p) => p.id === "ponder-maps"),
    // Elrond (Rivendell p. 7): visiting him adds +1 to journey event Feat rolls.
    counselled: plan.picks.some((p) => p.id === "meet-patron" && patrons.find((x) => x.id === p.patron)?.advantage === "journeyFeat"),
    songs,
    heroOps,
    everyHero,
  };
}

/**
 * +1 per source (Ponder Storied and Figured Maps p. 122, Elrond's counsel) to the event Feat roll; an Eye counts as 0
 * once modified.
 */
export function ponderFace(face: FeatFace, bonus = 1): FeatFace {
  if (face === GANDALF || bonus === 0) return face;
  return Math.min(10, (face === EYE ? 0 : face) + bonus) as FeatFace;
}
