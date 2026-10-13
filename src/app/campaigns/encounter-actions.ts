"use server";

import { z } from "zod";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { applyEncounterAction, encounterActionSchema, encounterSchema, LM_ACTIONS, type Encounter, type EncounterEvent } from "@/rules/combat";
import { applyOperation } from "@/rules/operations";
import { characterSchema } from "@/rules/character";

const uuid = z.uuid();

async function myRole(campaignId: string) {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { data } = await supabase
    .from("campaign_members")
    .select("role")
    .eq("campaign_id", campaignId)
    .eq("user_id", claims?.claims?.sub ?? "")
    .maybeSingle();
  return { supabase, role: (data?.role as string | undefined) ?? null };
}

export async function startEncounter(campaignId: string, name: string) {
  const parsedName = z.string().trim().max(80).safeParse(name);
  if (!uuid.safeParse(campaignId).success || !parsedName.success) return { ok: false };
  const { supabase, role } = await myRole(campaignId);
  if (role !== "loremaster") return { ok: false };
  const encounter = encounterSchema.parse({ name: parsedName.data });
  const { error } = await supabase.from("encounters").upsert({ campaign_id: campaignId, data: encounter });
  return { ok: !error, encounter };
}

/** Ends the fight: removes the encounter and clears every party member's stance and combat conditions. */
export async function endEncounter(campaignId: string) {
  if (!uuid.safeParse(campaignId).success) return { ok: false };
  const { supabase, role } = await myRole(campaignId);
  if (role !== "loremaster") return { ok: false };
  const { error } = await supabase.from("encounters").delete().eq("campaign_id", campaignId);
  const { data: members } = await supabase.from("campaign_members").select("character_id").eq("campaign_id", campaignId);
  const ids = (members ?? []).flatMap((m) => (m.character_id ? [m.character_id as string] : []));
  if (ids.length) {
    const content = getCoreContent();
    const { data: rows } = await supabase.from("characters").select("id, data").in("id", ids);
    for (const row of rows ?? []) {
      const parsed = characterSchema.safeParse(row.data);
      if (!parsed.success) continue;
      const out = applyOperation(content, parsed.data, { type: "endCombat" });
      if (!("error" in out)) await supabase.from("characters").update({ data: out.character }).eq("id", row.id);
    }
  }
  return { ok: !error };
}

export type EncounterActionResult = { ok: boolean; error?: string; encounter?: Encounter; events?: EncounterEvent[] };

export async function runEncounterAction(campaignId: string, input: unknown): Promise<EncounterActionResult> {
  const parsed = encounterActionSchema.safeParse(input);
  if (!uuid.safeParse(campaignId).success || !parsed.success) return { ok: false, error: "invalid" };
  const { supabase, role } = await myRole(campaignId);
  if (!role) return { ok: false, error: "invalid" };
  if (LM_ACTIONS.has(parsed.data.type) && role !== "loremaster") return { ok: false, error: "notAllowed" };
  const content = getCoreContent();

  // Optimistic concurrency: retry if someone else changed the encounter meanwhile.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row } = await supabase.from("encounters").select("data, updated_at").eq("campaign_id", campaignId).maybeSingle();
    if (!row) return { ok: false, error: "noEncounter" };
    const current = encounterSchema.safeParse(row.data);
    if (!current.success) return { ok: false, error: "invalid" };
    const out = applyEncounterAction(content, current.data, parsed.data);
    if ("error" in out) return { ok: false, error: out.error };
    const { data: updated, error } = await supabase
      .from("encounters")
      .update({ data: out.encounter })
      .eq("campaign_id", campaignId)
      .eq("updated_at", row.updated_at)
      .select("campaign_id");
    if (error) return { ok: false, error: "failed" };
    if (updated && updated.length === 1) return { ok: true, encounter: out.encounter, events: out.events };
  }
  return { ok: false, error: "conflict" };
}
