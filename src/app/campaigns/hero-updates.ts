import "server-only";
import { z } from "zod";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { campaignStateSchema } from "@/lib/campaign";
import { characterSchema } from "@/rules/character";
import { applyOperation, type Operation } from "@/rules/operations";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** The campaign, its state and its heroes, if the caller is its Loremaster. */
export async function loremasterCampaign(campaignId: string) {
  if (!z.uuid().safeParse(campaignId).success) return null;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { data: members } = await supabase.from("campaign_members").select("user_id, role, character_id").eq("campaign_id", campaignId);
  const me = (members ?? []).find((m) => m.user_id === claims?.claims?.sub);
  if (me?.role !== "loremaster") return null;
  const { data: row } = await supabase.from("campaigns").select("state").eq("id", campaignId).single();
  const ids = (members ?? []).flatMap((m) => (m.character_id ? [m.character_id as string] : []));
  const { data: rows } = ids.length ? await supabase.from("characters").select("id, data").in("id", ids) : { data: [] };
  const heroes = (rows ?? []).flatMap((r) => {
    const parsed = characterSchema.safeParse(r.data);
    return parsed.success ? [{ id: r.id as string, character: parsed.data }] : [];
  });
  return { supabase, state: campaignStateSchema.parse(row?.state ?? {}), heroes };
}

/** Applies operations to party heroes (the Loremaster may update characters in their campaign); returns errors by id. */
export async function applyToHeroes(supabase: Supabase, ids: string[], opsFor: (id: string) => Operation[]) {
  const errors: Record<string, string> = {};
  if (!ids.length) return errors;
  const content = getCoreContent();
  const { data: rows } = await supabase.from("characters").select("id, data").in("id", ids);
  for (const row of rows ?? []) {
    const parsed = characterSchema.safeParse(row.data);
    if (!parsed.success) continue;
    let character = parsed.data;
    for (const op of opsFor(row.id as string)) {
      const out = applyOperation(content, character, op);
      if ("error" in out) errors[row.id as string] = out.error;
      else character = out.character;
    }
    await supabase.from("characters").update({ data: character }).eq("id", row.id);
  }
  return errors;
}
