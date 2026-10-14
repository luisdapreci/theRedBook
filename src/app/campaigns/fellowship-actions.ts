"use server";

import { z } from "zod";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import type { CampaignState } from "@/lib/campaign";
import { fellowshipRating, phaseEffects, phasePlanSchema, validatePlan } from "@/rules/fellowship";
import { startingEye } from "@/rules/eye";
import { prepareHeroUpdates, runCampaignTransaction } from "./hero-updates";

const uuid = z.uuid();

export type FellowshipResult = { ok: boolean; error?: string; state?: CampaignState; errors?: Record<string, string> };

/** Runs a Fellowship Phase for the whole Company (p. 118-123). */
export async function runFellowshipPhase(campaignId: string, input: unknown, requestId: string = crypto.randomUUID()): Promise<FellowshipResult> {
  const plan = phasePlanSchema.safeParse(input);
  if (!plan.success) return { ok: false, error: "invalid" };
  return runCampaignTransaction(campaignId, requestId, { type: "fellowship", plan: plan.data }, ({ state, heroes }) => {
    if (state.fellowshipPhase?.open) return { error: "phaseAlreadyOpen" };
    const active = heroes.filter((hero) => !hero.character.retired && !hero.character.succumbed);
    if (!active.length) return { error: "phaseRequired" };
    const invalid = validatePlan(plan.data, active);
    if (invalid) return { error: invalid };
    const content = getCoreContent();
    const effects = phaseEffects(plan.data, content.patrons);
    const prepared = prepareHeroUpdates(heroes, (id) => !active.some((hero) => hero.id === id) ? [] : [
      { type: "fellowshipPhase", shadowRemoved: plan.data.shadowRemoved, yule: plan.data.yule, elfLand: plan.data.elfLand },
      ...effects.heroOps.filter((operation) => operation.characterId === id).map((operation) => operation.op),
      ...effects.everyHero,
    ], (id) => ({ combat: false, fellowship: { id: requestId, campaignId, undertakings: plan.data.picks.filter((pick) => !pick.by || pick.by === id || pick.free).map((pick) => pick.id) } }));
    if ("error" in prepared) return prepared;
    const updatedHeroes = prepared.heroes.map((hero) => hero.data);
    const patron = content.patrons.find((entry) => entry.id === state.patrons[0]);
    const rating = fellowshipRating(updatedHeroes, patron, effects.bonus).total;
    const next: CampaignState = {
      ...state, fellowship: rating, fellowshipMax: rating, fellowshipBonus: effects.bonus,
      fellowshipPhase: { id: requestId, open: true, yule: plan.data.yule },
      pondered: effects.pondered, counselled: effects.counselled, voiceSkills: [],
      songs: [...state.songs.map((song) => ({ ...song, used: false })), ...effects.songs].slice(-40),
      year: plan.data.yule ? state.year + 1 : state.year,
      eyeAwareness: startingEye(updatedHeroes).total,
      phases: [...state.phases, {
        year: state.year, season: state.season, yule: plan.data.yule,
        undertakings: plan.data.picks.map((pick) => ({ id: pick.id, by: pick.by, free: pick.free })),
      }].slice(-20),
    };
    return { ...prepared, state: next };
  });
}

export async function endFellowshipPhase(campaignId: string, phaseId: string, requestId: string): Promise<FellowshipResult> {
  if (!uuid.safeParse(phaseId).success) return { ok: false, error: "invalid" };
  return runCampaignTransaction(campaignId, requestId, { type: "endFellowship", phaseId }, ({ state, heroes }) => {
    if (!state.fellowshipPhase?.open || state.fellowshipPhase.id !== phaseId) return { error: "phaseRequired" };
    const prepared = prepareHeroUpdates(heroes, (id) => {
      const hero = heroes.find((entry) => entry.id === id)!.character;
      return hero.fellowship?.open && hero.fellowship.id === phaseId ? [{ type: "endFellowshipPhase", phaseId }] : [];
    });
    if ("error" in prepared) return prepared;
    return { ...prepared, state: { ...state, fellowshipPhase: { ...state.fellowshipPhase, open: false } } };
  });
}

const allocationSchema = z.record(z.uuid(), z.number().int().min(1).max(20));

/** Resting Company spends Fellowship to distribute Hope (p. 71). */
export async function distributeHope(campaignId: string, input: unknown, requestId: string = crypto.randomUUID()): Promise<FellowshipResult> {
  const allocations = allocationSchema.safeParse(input);
  if (!allocations.success) return { ok: false, error: "invalid" };
  return runCampaignTransaction(campaignId, requestId, { type: "distributeHope", allocations: allocations.data }, ({ state, heroes }) => {
    const entries = Object.entries(allocations.data);
    if (entries.some(([id]) => !heroes.some((hero) => hero.id === id))) return { error: "invalid" };
    const total = entries.reduce((sum, [, points]) => sum + points, 0);
    if (!total) return { error: "invalid" };
    if (total > state.fellowship) return { error: "notEnoughFellowship" };
    const prepared = prepareHeroUpdates(heroes, (id) => allocations.data[id] ? [{ type: "gainHope", points: allocations.data[id] }] : []);
    if ("error" in prepared) return prepared;
    return { ...prepared, state: { ...state, fellowship: state.fellowship - total } };
  });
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
