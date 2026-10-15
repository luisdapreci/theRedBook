import { z } from "zod";
import { ATTRIBUTES, MAJOR_EVENTS, SKILLS, STANDARDS_OF_LIVING, type Attribute, type MajorEvent, type SkillId, type StandardOfLiving } from "./constants";
import { EYE, GANDALF, validFaces } from "./dice";

export function majorEventFor(face: number): MajorEvent {
  if (!validFaces([face], 1, 12)) throw new RangeError("Invalid Major Event die");
  return MAJOR_EVENTS[face === EYE ? 0 : face === GANDALF ? 11 : face];
}

// Character Lifepaths p. 9-10: Major Events.

/** The event and the player's choices: the Attribute TN lowered, Favoured Skills gained or given up. */
export const majorEventSchema = z.object({
  id: z.enum(MAJOR_EVENTS),
  attribute: z.enum(ATTRIBUTES).optional(),
  skills: z.array(z.enum(SKILLS as [SkillId, ...SkillId[]])).max(2).default([]),
});
export type MajorEventChoice = z.infer<typeof majorEventSchema>;

/** Attribute whose TN rises by 1; another of the player's choice falls by 1. */
export const EVENT_TN: Partial<Record<MajorEvent, Attribute>> = { "half-wise": "wits", grim: "heart", clumsy: "strength" };
export const EVENT_EXPERIENCE: Partial<Record<MajorEvent, number>> = { hounded: 10, destitute: 5, blessed: -5 };
export const EVENT_STANDARD: Partial<Record<MajorEvent, number>> = { destitute: -1, blessed: 1 };
export const EVENT_FELLOWSHIP: Partial<Record<MajorEvent, number>> = { reclusive: -1, mirthful: 1 };
/** Favoured Skills chosen: added (reclusive) or no longer Favoured (mirthful, simple). */
export const EVENT_SKILLS: Partial<Record<MajorEvent, { count: number; add: boolean }>> = {
  reclusive: { count: 1, add: true },
  mirthful: { count: 1, add: false },
  simple: { count: 2, add: false },
};
export const EVENT_STATS: Partial<Record<MajorEvent, { endurance?: number; parry?: number; hope?: number }>> = {
  slender: { endurance: -2, parry: 1 },
  vigorous: { endurance: 2, parry: -1 },
  simple: { hope: 2 },
};
export const GREY_WIZARD_EYE = 2;

export function shiftStandard(s: StandardOfLiving, by: number): StandardOfLiving {
  const i = Math.min(STANDARDS_OF_LIVING.length - 1, Math.max(0, STANDARDS_OF_LIVING.indexOf(s) + by));
  return STANDARDS_OF_LIVING[i];
}

/** TN changes from the event, added to the Attribute TNs. */
export function eventTn(e: { id: MajorEvent; attribute?: Attribute } | undefined): Partial<Record<Attribute, number>> {
  const raised = e && EVENT_TN[e.id];
  if (!raised || !e.attribute || e.attribute === raised) return {};
  return { [raised]: 1, [e.attribute]: -1 };
}
