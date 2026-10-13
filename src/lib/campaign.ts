import { z } from "zod";

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export const SONG_KINDS = ["lay", "victory", "walking"] as const;

const slug = z.string().regex(/^[a-z0-9-]+$/).max(40);

export const songSchema = z.object({
  uid: z.string().regex(/^[a-z0-9]{6,12}$/),
  title: z.string().trim().min(1).max(80),
  kind: z.enum(SONG_KINDS),
  /** Each song can be sung once per Adventuring Phase (p. 123). */
  used: z.boolean().default(false),
});
export type Song = z.infer<typeof songSchema>;

export const phaseRecordSchema = z.object({
  year: z.number().int(),
  season: z.enum(SEASONS),
  yule: z.boolean(),
  undertakings: z.array(z.object({ id: slug, by: z.string().max(60), free: z.boolean() })).max(12),
});
export type PhaseRecord = z.infer<typeof phaseRecordSchema>;

export const campaignStateSchema = z.object({
  fellowship: z.number().int().min(0).max(99).catch(0),
  fellowshipMax: z.number().int().min(0).max(99).catch(0),
  eyeAwareness: z.number().int().min(0).max(99).catch(0),
  year: z.number().int().min(1).max(9999).catch(2965),
  season: z.enum(SEASONS).catch("spring"),
  /** The first is the Company's Patron, whose bonus adds to Fellowship (p. 52). */
  patrons: z.array(slug).max(8).catch([]),
  /** Strengthen Fellowship and similar: +1 each until the next Fellowship Phase (p. 123). */
  fellowshipBonus: z.number().int().min(0).max(9).catch(0),
  /** Ponder Storied and Figured Maps: +1 to journey event Feat rolls until the next Fellowship Phase (p. 122). */
  pondered: z.boolean().catch(false),
  /** Met Elrond as Patron (Rivendell p. 7): another +1 to journey event Feat rolls until the next Fellowship Phase. */
  counselled: z.boolean().catch(false),
  songs: z.array(songSchema).max(40).catch([]),
  phases: z.array(phaseRecordSchema).max(20).catch([]),
  /** The Eye of Mordor rules are optional (p. 169): heroes' Eyes and Shadow raise Eye Awareness only when on. */
  eyeTracking: z.boolean().catch(false),
  huntRegion: z.enum(["border", "wild", "dark"]).catch("wild"),
  huntModifiers: z.array(z.enum(["blessing", "discreet", "renown", "hunted", "fortified", "followed", "stalked"])).max(7).catch([]),
});

export type CampaignState = z.infer<typeof campaignStateSchema>;
export type CampaignRole = "loremaster" | "player";
