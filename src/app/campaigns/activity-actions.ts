"use server";

import { z } from "zod";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { characterSchema } from "@/rules/character";
import { applyOperation, type Operation } from "@/rules/operations";
import {
  ACTIVITY_KINDS,
  activityActionSchema,
  activityDataSchema,
  applyActivityAction,
  journeyDays,
  LM_ACTIVITY_ACTIONS,
  type ActivityData,
  type ActivityKind,
} from "@/rules/activities";

const uuid = z.uuid();
const kindSchema = z.enum(ACTIVITY_KINDS);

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

export async function startActivity(campaignId: string, kind: unknown, input: unknown) {
  const k = kindSchema.safeParse(kind);
  if (!uuid.safeParse(campaignId).success || !k.success) return { ok: false };
  const parsed = activityDataSchema[k.data].safeParse(input);
  if (!parsed.success) return { ok: false };
  const { supabase, role } = await myRole(campaignId);
  if (role !== "loremaster") return { ok: false };
  const { error } = await supabase.from("activities").upsert({ campaign_id: campaignId, kind: k.data, data: parsed.data });
  return { ok: !error, data: parsed.data };
}

/** Ends an activity; a finished journey adds each hero's accumulated Fatigue (plus forced-march days) to their sheet (p. 111). */
export async function endActivity(campaignId: string, kind: unknown, applyFatigue = false) {
  const k = kindSchema.safeParse(kind);
  if (!uuid.safeParse(campaignId).success || !k.success) return { ok: false };
  const { supabase, role } = await myRole(campaignId);
  if (role !== "loremaster") return { ok: false };
  if (k.data === "journey" && applyFatigue) {
    const { data: row } = await supabase.from("activities").select("data").eq("campaign_id", campaignId).eq("kind", "journey").maybeSingle();
    const journey = activityDataSchema.journey.safeParse(row?.data);
    if (journey.success) {
      const forced = journey.data.forced ? journeyDays(journey.data) : 0;
      const ids = Object.keys(journey.data.fatigue);
      const { data: members } = await supabase.from("campaign_members").select("character_id").eq("campaign_id", campaignId);
      const party = [...new Set([...ids, ...(members ?? []).flatMap((m) => (m.character_id ? [m.character_id as string] : []))])];
      await applyToHeroes(supabase, party, (id) => ({ type: "addFatigue", points: (journey.data.fatigue[id] ?? 0) + forced }));
    }
  }
  const { error } = await supabase.from("activities").delete().eq("campaign_id", campaignId).eq("kind", k.data);
  return { ok: !error };
}

async function applyToHeroes(supabase: Awaited<ReturnType<typeof createClient>>, ids: string[], opFor: (id: string) => Operation) {
  if (!ids.length) return;
  const content = getCoreContent();
  const { data: rows } = await supabase.from("characters").select("id, data").in("id", ids);
  for (const row of rows ?? []) {
    const parsed = characterSchema.safeParse(row.data);
    if (!parsed.success) continue;
    const out = applyOperation(content, parsed.data, opFor(row.id as string));
    if (!("error" in out)) await supabase.from("characters").update({ data: out.character }).eq("id", row.id);
  }
}

export type ActivityResult<K extends ActivityKind = ActivityKind> = { ok: boolean; error?: string; data?: ActivityData[K]; events?: string[] };

export async function runActivityAction(campaignId: string, kind: unknown, input: unknown): Promise<ActivityResult> {
  const k = kindSchema.safeParse(kind);
  const parsed = activityActionSchema.safeParse(input);
  if (!uuid.safeParse(campaignId).success || !k.success || !parsed.success) return { ok: false, error: "invalid" };
  const { supabase, role } = await myRole(campaignId);
  if (!role) return { ok: false, error: "invalid" };
  if (LM_ACTIVITY_ACTIONS.has(parsed.data.type) && role !== "loremaster") return { ok: false, error: "notAllowed" };

  // Optimistic concurrency, as for encounters.
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row } = await supabase.from("activities").select("data, updated_at").eq("campaign_id", campaignId).eq("kind", k.data).maybeSingle();
    if (!row) return { ok: false, error: "noActivity" };
    const current = activityDataSchema[k.data].safeParse(row.data);
    if (!current.success) return { ok: false, error: "invalid" };
    const out = applyActivityAction(k.data, current.data as ActivityData[typeof k.data], parsed.data);
    if ("error" in out) return { ok: false, error: out.error };
    const { data: updated, error } = await supabase
      .from("activities")
      .update({ data: out.data })
      .eq("campaign_id", campaignId)
      .eq("kind", k.data)
      .eq("updated_at", row.updated_at)
      .select("kind");
    if (error) return { ok: false, error: "failed" };
    if (updated && updated.length === 1) return { ok: true, data: out.data, events: out.events };
  }
  return { ok: false, error: "conflict" };
}
