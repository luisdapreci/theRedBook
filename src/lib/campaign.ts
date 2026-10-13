import { z } from "zod";

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;

export const campaignStateSchema = z.object({
  fellowship: z.number().int().min(0).max(99).catch(0),
  fellowshipMax: z.number().int().min(0).max(99).catch(0),
  eyeAwareness: z.number().int().min(0).max(99).catch(0),
  year: z.number().int().min(1).max(9999).catch(2965),
  season: z.enum(SEASONS).catch("spring"),
});

export type CampaignState = z.infer<typeof campaignStateSchema>;
export type CampaignRole = "loremaster" | "player";
