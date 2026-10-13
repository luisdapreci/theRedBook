import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { RollOptions, RollResult } from "@/rules/dice";

const rollSchema = z.object({
  options: z.looseObject({ rating: z.number(), tn: z.number().optional() }),
  result: z.looseObject({
    featDice: z.array(z.number()),
    featKept: z.number().nullable(),
    successDice: z.array(z.number()),
    successValues: z.array(z.number()),
    total: z.number(),
    icons: z.number(),
  }),
});

export type RollLogRow = {
  id: number;
  user_id: string;
  character_id: string | null;
  label: string;
  roll: unknown;
  created_at: string;
};

export type ParsedRoll = { options: RollOptions; result: RollResult };

export function parseRoll(roll: unknown): ParsedRoll | null {
  const parsed = rollSchema.safeParse(roll);
  return parsed.success ? (parsed.data as unknown as ParsedRoll) : null;
}

const noteSchema = z.object({ note: z.string().max(300) });

/** A text entry in the roll feed, e.g. how Success icons were spent. */
export function parseNote(roll: unknown): string | null {
  const parsed = noteSchema.safeParse(roll);
  return parsed.success ? parsed.data.note : null;
}

export async function postNote(supabase: SupabaseClient, entry: { campaignId: string; characterId?: string | null; label: string; note: string }) {
  const { error } = await supabase.from("roll_log").insert({
    campaign_id: entry.campaignId,
    character_id: entry.characterId ?? null,
    label: entry.label.slice(0, 120),
    roll: { note: entry.note.slice(0, 300) },
  });
  return !error;
}

export async function postRoll(
  supabase: SupabaseClient,
  entry: { campaignId: string; characterId?: string | null; label: string; options: RollOptions; result: RollResult },
) {
  const { error } = await supabase.from("roll_log").insert({
    campaign_id: entry.campaignId,
    character_id: entry.characterId ?? null,
    label: entry.label.slice(0, 120),
    roll: { options: entry.options, result: entry.result },
  });
  return !error;
}
