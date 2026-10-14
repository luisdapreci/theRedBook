"use server";

import { z } from "zod";
import { applyToHeroes, loremasterCampaign } from "./hero-updates";
import { companyRestOperation, type Operation } from "@/rules/operations";

const companyActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("rest"), rest: z.enum(["short", "prolonged"]), safe: z.boolean().default(false) }),
  z.object({ type: z.literal("award"), skill: z.number().int().min(0).max(50), adventure: z.number().int().min(0).max(50) }),
]);

/** Loremaster actions applied to every hero in the Company. */
export async function runCompanyAction(campaignId: string, input: unknown): Promise<{ ok: boolean; error?: string; errors?: Record<string, string> }> {
  const action = companyActionSchema.safeParse(input);
  if (!action.success) return { ok: false, error: "invalid" };
  const ctx = await loremasterCampaign(campaignId);
  if (!ctx) return { ok: false, error: "notAllowed" };
  const a = action.data;
  const op: Operation =
    a.type === "award"
      ? { type: "awardPoints", skill: a.skill, adventure: a.adventure }
      : companyRestOperation(ctx.heroes.map((hero) => hero.character), a.rest, a.safe);
  const errors = await applyToHeroes(
    ctx.supabase,
    ctx.heroes.map((h) => h.id),
    () => [op],
  );
  return { ok: true, errors };
}
