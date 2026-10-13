"use server";

import { z } from "zod";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import type { CampaignState } from "@/lib/campaign";
import { fellowshipRating, phaseEffects, phasePlanSchema, validatePlan } from "@/rules/fellowship";
import { startingEye } from "@/rules/eye";
import { applyToHeroes, loremasterCampaign } from "./hero-updates";

const uuid = z.uuid();

export type FellowshipResult = { ok: boolean; error?: string; state?: CampaignState; errors?: Record<string, string> };

/** Runs a Fellowship Phase for the whole Company (p. 118-123). */
export async function runFellowshipPhase(campaignId: string, input: unknown): Promise<FellowshipResult> {
  const plan = phasePlanSchema.safeParse(input);
  if (!plan.success) return { ok: false, error: "invalid" };
  const ctx = await loremasterCampaign(campaignId);
  if (!ctx) return { ok: false, error: "notAllowed" };
  const { supabase, state, heroes } = ctx;
  const invalid = validatePlan(plan.data, heroes);
  if (invalid) return { ok: false, error: invalid };

  const content = getCoreContent();
  const effects = phaseEffects(plan.data, content.patrons);
  const errors = await applyToHeroes(
    supabase,
    heroes.map((h) => h.id),
    (id) => [
      { type: "fellowshipPhase", shadowRemoved: plan.data.shadowRemoved, yule: plan.data.yule, elfLand: plan.data.elfLand },
      ...effects.heroOps.filter((o) => o.characterId === id).map((o) => o.op),
      ...effects.everyHero,
    ],
  );
  const patron = content.patrons.find((p) => p.id === state.patrons[0]);
  const rating = fellowshipRating(
    heroes.map((h) => h.character),
    patron,
    effects.bonus,
  ).total;
  const next: CampaignState = {
    ...state,
    fellowship: rating,
    fellowshipMax: rating,
    fellowshipBonus: effects.bonus,
    pondered: effects.pondered,
    counselled: effects.counselled,
    // The Voice of Wisdom Skills are chosen again for each Adventuring Phase.
    voiceSkills: [],
    // Songs can be sung again in the next Adventuring Phase (p. 123).
    songs: [...state.songs.map((s) => ({ ...s, used: false })), ...effects.songs].slice(-40),
    year: plan.data.yule ? state.year + 1 : state.year,
    // p. 172: Eye Awareness starts again from the starting score in the next Adventuring Phase.
    eyeAwareness: startingEye(heroes.map((h) => h.character)).total,
    phases: [
      ...state.phases,
      { year: state.year, season: state.season, yule: plan.data.yule, undertakings: plan.data.picks.map((p) => ({ id: p.id, by: p.by, free: p.free })) },
    ].slice(-20),
  };
  const { error } = await supabase.from("campaigns").update({ state: next }).eq("id", campaignId);
  if (error) return { ok: false, error: "failed" };
  return { ok: true, state: next, errors };
}

const allocationSchema = z.record(z.uuid(), z.number().int().min(1).max(20));

/** Resting Company spends Fellowship to distribute Hope (p. 71). */
export async function distributeHope(campaignId: string, input: unknown): Promise<FellowshipResult> {
  const allocations = allocationSchema.safeParse(input);
  if (!allocations.success) return { ok: false, error: "invalid" };
  const ctx = await loremasterCampaign(campaignId);
  if (!ctx) return { ok: false, error: "notAllowed" };
  const { supabase, state, heroes } = ctx;
  const entries = Object.entries(allocations.data).filter(([id]) => heroes.some((h) => h.id === id));
  const total = entries.reduce((n, [, v]) => n + v, 0);
  if (!total) return { ok: false, error: "invalid" };
  if (total > state.fellowship) return { ok: false, error: "notEnoughFellowship" };
  const errors = await applyToHeroes(
    supabase,
    entries.map(([id]) => id),
    (id) => [{ type: "gainHope", points: allocations.data[id] }],
  );
  const next = { ...state, fellowship: state.fellowship - total };
  const { error } = await supabase.from("campaigns").update({ state: next }).eq("id", campaignId);
  if (error) return { ok: false, error: "failed" };
  return { ok: true, state: next, errors };
}

/** Any member may spend Fellowship on a Patron's advantage (p. 52); the pool is shared. */
export async function spendFellowship(campaignId: string, points: number): Promise<{ ok: boolean; left?: number }> {
  if (!uuid.safeParse(campaignId).success || !Number.isInteger(points) || points < 1 || points > 99) return { ok: false };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("spend_fellowship", { cid: campaignId, points });
  if (error || data === null) return { ok: false };
  return { ok: true, left: data as number };
}

/** A player's Eye result or Shadow gain outside combat raises Eye Awareness (p. 170); ignored unless the Loremaster tracks it. */
export async function raiseEyeAwareness(campaignId: string, points: number): Promise<{ ok: boolean }> {
  if (!uuid.safeParse(campaignId).success || !Number.isInteger(points) || points < 1 || points > 10) return { ok: false };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("raise_eye_awareness", { cid: campaignId, points });
  return { ok: !error && data === true };
}
