import { z } from "zod";

// Hero combat state shared by the character schema and the combat rules (p. 94-103).

export const STANCES = ["forward", "open", "defensive", "rearward", "skirmish"] as const;
export type Stance = (typeof STANCES)[number];

export const CONDITIONS = ["daunted", "seized", "shield-smashed", "knocked-back", "unconscious"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const SHADOW_SOURCES = ["dread", "greed", "sorcery", "misdeed"] as const;
export const INJURY_LEVELS = ["moderate", "severe", "grievous"] as const;
export type InjuryLevel = (typeof INJURY_LEVELS)[number];

/** Tests queued on a hero by the Loremaster (Piercing Blows, Strike Fear, Dreadful Spells…). */
export const pendingTestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("protection"),
    injury: z.number().int().min(1).max(40),
    illFavoured: z.boolean().default(false),
    weary: z.boolean().optional(),
    /** Deadly Wound: severity is rolled Ill-favoured (p. 157). */
    deadly: z.boolean().default(false),
    /** Orc-poison: a Wound also poisons (p. 150). */
    poison: z.boolean().default(false),
    from: z.string().max(80).default(""),
  }),
  z.object({
    kind: z.literal("shadow"),
    source: z.enum(SHADOW_SOURCES),
    points: z.number().int().min(1).max(10),
    onFail: z.enum(["", "daunted", "unconscious"]).default(""),
    illFavoured: z.boolean().optional(),
    /** The Black Breath: failing on an Eye brings the Black Shadow (Hands of the White Wizard p. 136). */
    blackBreath: z.boolean().optional(),
    deadlyVoice: z.boolean().optional(),
    from: z.string().max(80).default(""),
  }),
]);
export type PendingTest = z.infer<typeof pendingTestSchema>;
