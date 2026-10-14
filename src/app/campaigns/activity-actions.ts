"use server";

import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { getCoreContent } from "@/content";
import { resolveArmour } from "@/rules/character";
import { rollWoundSeverity } from "@/rules/combat";
import { createClient } from "@/lib/supabase/server";
import {
  ACTIVITY_KINDS,
  activityActionSchema,
  activityDataSchema,
  applyActivityAction,
  eventConsequences,
  journeySchema,
  journeyDays,
  LM_ACTIVITY_ACTIONS,
  type ActivityData,
  type ActivityKind,
} from "@/rules/activities";
import { prepareHeroUpdates, runCampaignTransaction } from "./hero-updates";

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
  const data = { ...parsed.data, instanceId: crypto.randomUUID() };
  const { error } = await supabase.from("activities").upsert({ campaign_id: campaignId, kind: k.data, data });
  return { ok: !error, data };
}

/** Ends an activity; a finished journey adds each hero's accumulated Fatigue (plus forced-march days) to their sheet (p. 111). */
export async function endActivity(campaignId: string, kind: unknown, applyFatigue = false, requestId: string = crypto.randomUUID(), instanceId?: string) {
  const k = kindSchema.safeParse(kind);
  if (!uuid.safeParse(campaignId).success || !k.success) return { ok: false };
  return runCampaignTransaction(campaignId, requestId, { type: "endActivity", kind: k.data, applyFatigue, instanceId }, async ({ supabase, heroes }) => {
    const { data: row, error } = await supabase.from("activities").select("data, updated_at").eq("campaign_id", campaignId).eq("kind", k.data).maybeSingle();
    if (error || !row?.updated_at) return { error: "failed" };
    if (row.data?.instanceId !== instanceId) return { error: "invalid" };
    let fatigue: Record<string, number> = {};
    let forced = 0;
    if (k.data === "journey" && applyFatigue) {
      const journey = activityDataSchema.journey.safeParse(row.data);
      if (!journey.success || journey.data.phase !== "arrived") return { error: "invalid" };
      fatigue = journey.data.fatigue;
      if (Object.keys(fatigue).some((id) => !heroes.some((hero) => hero.id === id))) return { error: "invalid" };
      forced = journey.data.forced ? journeyDays(journey.data) : 0;
    }
    const prepared = prepareHeroUpdates(heroes, (id) => k.data === "journey" && applyFatigue ? [{ type: "addFatigue", points: (fatigue[id] ?? 0) + forced }] : []);
    if ("error" in prepared) return prepared;
    return { ...prepared, activity: { kind: k.data, updatedAt: row.updated_at as string, delete: true } };
  });
}

export type ActivityResult<K extends ActivityKind = ActivityKind> = { ok: boolean; error?: string; data?: ActivityData[K]; events?: string[] };

export async function completeJourneyEvent(campaignId: string, input: unknown, requestId: string) {
  const expected = journeySchema.pick({ instanceId: true, position: true, event: true }).safeParse(input);
  if (!expected.success || !expected.data.event?.result) return { ok: false, error: "invalid" };
  return runCampaignTransaction(campaignId, requestId, { type: "completeJourneyEvent", expected: expected.data }, async ({ supabase, heroes, state }) => {
    const { data: row, error } = await supabase.from("activities").select("data, updated_at").eq("campaign_id", campaignId).eq("kind", "journey").maybeSingle();
    const current = journeySchema.safeParse(row?.data);
    if (error || !row?.updated_at || !current.success) return { error: "failed" };
    const journey = current.data;
    if (journey.instanceId !== expected.data.instanceId || journey.position !== expected.data.position || !isDeepStrictEqual(journey.event, expected.data.event)) return { error: "invalid" };
    const event = journey.event!;
    const target = heroes.find((hero) => hero.id === (event.targetId || event.result?.by));
    if (!target) return { error: "invalid" };
    const content = getCoreContent();
    const party = heroes.map((hero) => ({ ...hero, name: hero.character.name, armourType: resolveArmour(content, hero.character, "armour")?.def.type ?? null }));
    const severity = !event.result!.passed && (event.kind === "terribleMisfortune" || event.kind === "deadlyDark")
      ? { type: "wound" as const, severity: rollWoundSeverity(target.character.virtues.some((virtue) => virtue.id === "tough-as-old-tree-roots")) } : undefined;
    const consequences = eventConsequences(journey, party, target.id, severity);
    const next = applyActivityAction("journey", journey, { type: "eventDone", fatigue: consequences.fatigue, days: consequences.days });
    if ("error" in next) return next;
    const prepared = prepareHeroUpdates(heroes, (id) => consequences.ops.filter((operation) => operation.characterId === id).map((operation) => operation.op));
    if ("error" in prepared) return prepared;
    return {
      ...prepared,
      ...(consequences.eye ? { state: { ...state, eyeAwareness: Math.min(99, state.eyeAwareness + consequences.eye) } } : {}),
      activity: { kind: "journey" as const, updatedAt: row.updated_at as string, data: next.data },
    };
  });
}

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
