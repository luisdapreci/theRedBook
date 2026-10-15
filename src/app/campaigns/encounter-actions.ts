"use server";

import { supportOfferSchema } from "@/rules/support";
import type { RollChoices } from "@/rules/rolls";

import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { applyEncounterAction, encounterActionSchema, encounterSchema, LM_ACTIONS, type Encounter, type EncounterEvent } from "@/rules/combat";
import { applyOperation } from "@/rules/operations";
import { characterSchema, deriveStats, type Character } from "@/rules/character";
import { foeActionSchema, heroAttackSchema, heroProtectionSchema, heroTaskSchema, resolveFoeAction, resolveHeroAttack, resolveHeroProtection, resolveHeroTask } from "@/rules/combat-actions";
import type { CampaignState } from "@/lib/campaign";
import { loremasterCampaign, type CampaignSnapshot } from "./hero-updates";
import { fellAbilitySchema, resolveFellAbility } from "@/rules/fell-abilities";
import { validateConsequences } from "@/rules/physical-consequences";
import { luminescenceGuards } from "@/rules/treasure";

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
  const encounter = encounterSchema.parse({ name: parsedName.data, instanceId: crypto.randomUUID() });
  const { error } = await supabase.from("encounters").upsert({ campaign_id: campaignId, data: encounter });
  return { ok: !error, encounter };
}

/** Ends the fight: removes the encounter and clears every party member's stance and combat conditions. */
export async function endEncounter(campaignId: string, instanceId?: string, requestId: string = crypto.randomUUID()) {
  if (!uuid.safeParse(campaignId).success) return { ok: false };
  return runCombatTransaction(campaignId, requestId, { type: "endEncounter", instanceId }, (snapshot, encounter) => {
    if (snapshot.role !== "loremaster") return { error: "notAllowed" };
    if (encounter.instanceId !== instanceId) return { error: "conflict" };
    const content = getCoreContent();
    const heroes: Record<string, Character> = {};
    for (const hero of snapshot.heroes) {
      const result = applyOperation(content, hero.character, { type: "endCombat" });
      if ("error" in result) return result;
      heroes[hero.id] = result.character;
    }
    return { encounter: null, heroes };
  });
}

export type CombatCommitResult = { ok: boolean; error?: string; encounter?: Encounter | null; heroes?: Record<string, Character>; state?: CampaignState };
type CombatPlan = { encounter: Encounter | null; heroes?: Record<string, Character>; fellowship?: number; recovery?: number; support?: { id: string; recipientId: string; skill: string; choices: RollChoices }; log?: { characterId: string | null; label: string; roll: unknown } };

async function currentCombat(campaignId: string): Promise<CombatCommitResult> {
  const snapshot = await loremasterCampaign(campaignId, true);
  if (!snapshot) return { ok: true };
  const { data: row, error } = await snapshot.supabase.from("encounters").select("data").eq("campaign_id", campaignId).maybeSingle();
  const parsed = encounterSchema.safeParse(row?.data);
  return { ok: true, state: snapshot.state, heroes: Object.fromEntries(snapshot.heroes.map((hero) => [hero.id, hero.character])),
    ...(!error ? { encounter: row ? parsed.success ? parsed.data : undefined : null } : {}) };
}

async function runCombatTransaction(campaignId: string, requestId: string, input: Record<string, unknown>, prepare: (snapshot: CampaignSnapshot, encounter: Encounter) => CombatPlan | { error: string } | Promise<CombatPlan | { error: string }>): Promise<CombatCommitResult> {
  if (!uuid.safeParse(campaignId).success || !uuid.safeParse(requestId).success) return { ok: false, error: "invalid" };
  const intent = JSON.parse(JSON.stringify(input)) as Record<string, unknown>;
  const supabase = await createClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: receipt, error: receiptError } = await supabase.from("campaign_action_receipts").select("intent").eq("campaign_id", campaignId).eq("request_id", requestId).maybeSingle();
    if (receiptError) {
      console.error("combat receipt lookup failed:", receiptError.code, receiptError.message);
      return { ok: false, error: "failed" };
    }
    if (receipt) return isDeepStrictEqual(receipt.intent, intent) ? currentCombat(campaignId) : { ok: false, error: "invalid" };
    const snapshot = await loremasterCampaign(campaignId, true);
    if (!snapshot) return { ok: false, error: "notAllowed" };
    const { data: row, error: readError } = await supabase.from("encounters").select("data, updated_at").eq("campaign_id", campaignId).maybeSingle();
    const current = encounterSchema.safeParse(row?.data);
    if (readError || !row?.updated_at || !current.success) return { ok: false, error: "noEncounter" };
    const plan = await prepare(snapshot, current.data);
    if ("error" in plan) return { ok: false, error: plan.error };
    const heroes = snapshot.heroes.map((hero) => {
      let data = plan.heroes?.[hero.id] ?? hero.rawData;
      if (plan.recovery && !plan.heroes?.[hero.id] && !hero.character.retired && !hero.character.succumbed && !plan.encounter?.escaped.includes(hero.id)) {
        data = { ...hero.rawData, state: { ...hero.rawData.state, endurance: Math.min(deriveStats(getCoreContent(), hero.character).maxEndurance, hero.character.state.endurance + plan.recovery) } };
      }
      return { id: hero.id, updatedAt: hero.updatedAt, data };
    });
    if (Object.values(plan.heroes ?? {}).some((hero) => !characterSchema.safeParse(hero).success)) return { ok: false, error: "invalid" };
    if (plan.encounter && !encounterSchema.safeParse(plan.encounter).success) return { ok: false, error: "invalid" };
    const { data, error } = await supabase.rpc(plan.support ? "commit_supported_roll" : plan.recovery ? "commit_flame_of_hope" : "commit_combat_action", { cid: campaignId, request_key: requestId, payload: {
      intent, campaignUpdatedAt: snapshot.updatedAt, heroes,
      ...(plan.support ? { supportId: plan.support.id, recipientId: plan.support.recipientId, skill: plan.support.skill, choices: plan.support.choices } : {}),
      encounter: { instanceId: current.data.instanceId, updatedAt: row.updated_at, ...(plan.encounter ? { data: plan.encounter } : { delete: true }) },
      ...(plan.fellowship ? { state: { ...snapshot.rawState, fellowship: snapshot.state.fellowship - plan.fellowship } } : {}),
      ...(plan.log ? { log: plan.log } : {}),
    } });
    if (error?.code === "40001") continue;
    if (error || !data?.ok) {
      console.error("combat commit failed:", input.type, error?.code, error?.message ?? "Missing commit confirmation");
      return { ok: false, error: error?.code === "42501" ? "notAllowed" : "failed" };
    }
    return currentCombat(campaignId);
  }
  return { ok: false, error: "conflict" };
}

export async function commitHeroAttack(campaignId: string, input: unknown, requestId: string): Promise<CombatCommitResult> {
  const parsed = heroAttackSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return runCombatTransaction(campaignId, requestId, { type: "heroAttack", attack: parsed.data }, (snapshot, encounter) => {
    const hero = snapshot.heroes.find((entry) => entry.id === parsed.data.characterId);
    if (!hero || (snapshot.role !== "loremaster" && snapshot.characterId !== hero.id)) return { error: "notAllowed" };
    const result = validateConsequences(() => resolveHeroAttack(getCoreContent(), hero.character, encounter, snapshot.state, parsed.data));
    if ("error" in result) return result;
    return { encounter: result.encounter, heroes: { [hero.id]: result.character }, fellowship: result.fellowship, recovery: result.recovery,
      log: { characterId: hero.id, label: parsed.data.label, roll: { options: result.options, result: result.result, special: parsed.data.special } } };
  });
}

export async function commitFoeAction(campaignId: string, input: unknown, requestId: string): Promise<CombatCommitResult> {
  const parsed = foeActionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return runCombatTransaction(campaignId, requestId, { type: "foeAction", action: parsed.data }, (snapshot, encounter) => {
    if (snapshot.role !== "loremaster") return { error: "notAllowed" };
    const result = validateConsequences(() => resolveFoeAction(getCoreContent(), Object.fromEntries(snapshot.heroes.map((hero) => [hero.id, hero.character])), encounter, snapshot.state, parsed.data));
    if ("error" in result) return result;
    return { ...result, log: { characterId: null, label: parsed.data.label, roll: { options: result.options, result: result.result } } };
  });
}

export async function commitHeroProtection(campaignId: string, input: unknown, requestId: string): Promise<CombatCommitResult> {
  const parsed = heroProtectionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return runCombatTransaction(campaignId, requestId, { type: "heroProtection", action: parsed.data }, (snapshot, encounter) => {
    const hero = snapshot.heroes.find((entry) => entry.id === parsed.data.characterId);
    if (!hero || (snapshot.role !== "loremaster" && snapshot.characterId !== hero.id)) return { error: "notAllowed" };
    const result = validateConsequences(() => resolveHeroProtection(getCoreContent(), hero.character, encounter, snapshot.state, parsed.data));
    if ("error" in result) return result;
    return { encounter: result.encounter, heroes: { [hero.id]: result.character }, fellowship: result.fellowship,
      log: { characterId: hero.id, label: parsed.data.label, roll: { options: result.options, result: result.result } } };
  });
}

export type EncounterActionResult = { ok: boolean; error?: string; encounter?: Encounter; events?: EncounterEvent[] };

export async function commitFellAbility(campaignId: string, input: unknown, requestId: string): Promise<CombatCommitResult> {
  const parsed = fellAbilitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return runCombatTransaction(campaignId, requestId, { type: "fellAbility", action: parsed.data }, (snapshot, encounter) => {
    if (snapshot.role !== "loremaster") return { error: "notAllowed" };
    const result = validateConsequences(() => resolveFellAbility(getCoreContent(), Object.fromEntries(snapshot.heroes.map((entry) => [entry.id, entry.character])), encounter, parsed.data));
    if ("error" in result) return result;
    const foe = encounter.foes.find((entry) => entry.uid === parsed.data.foeUid)!;
    return { ...result, log: { characterId: null, label: `${foe.name}: ${result.name}`.slice(0, 120), roll: { note: result.cancelled ? `${result.name} cancelled` : result.name } } };
  });
}

export async function commitHeroTask(campaignId: string, input: unknown, requestId: string): Promise<CombatCommitResult> {
  const parsed = heroTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  return runCombatTransaction(campaignId, requestId, { type: "heroTask", action: parsed.data }, async (snapshot, encounter) => {
    const hero = snapshot.heroes.find((entry) => entry.id === parsed.data.characterId);
    if (!hero || (snapshot.role !== "loremaster" && snapshot.characterId !== hero.id)) return { error: "notAllowed" };
    let offer;
    if (parsed.data.choices.supportId) {
      const { data, error } = await snapshot.supabase.from("roll_support").select("*").eq("campaign_id", campaignId).eq("id", parsed.data.choices.supportId).maybeSingle();
      const valid = supportOfferSchema.safeParse(data);
      if (error || !valid.success) return { error: "invalidSupport" };
      offer = valid.data;
    }
    const result = resolveHeroTask(getCoreContent(), Object.fromEntries(snapshot.heroes.map((entry) => [entry.id, entry.character])), encounter, snapshot.state, parsed.data, offer);
    if ("error" in result) return { error: result.error ?? "failed" };
    const heroes: Record<string, Character> = { [hero.id]: result.character };
    if (result.support.supporterId) {
      const supporter = snapshot.heroes.find((entry) => entry.id === result.support.supporterId)!;
      heroes[supporter.id] = { ...supporter.rawData, state: { ...supporter.rawData.state, hope: supporter.character.state.hope - 1 } };
    }
    return { encounter: result.encounter, heroes, fellowship: result.fellowship,
      ...(offer ? { support: { id: offer.id, recipientId: hero.id, skill: result.skill, choices: result.support.choices } } : {}),
      log: { characterId: hero.id, label: parsed.data.label, roll: { options: result.options, result: result.result, task: parsed.data.task, supporterId: result.support.supporterId, supportSkill: offer?.skill } } };
  });
}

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
    if (out.encounter.round === 0 && out.encounter.heroesSurprised) {
      const snapshot = await loremasterCampaign(campaignId);
      if (!snapshot) return { ok: false, error: "notAllowed" };
      const foes = out.encounter.foes.filter((foe) => !foe.out).flatMap((foe) => content.adversaries.filter((adversary) => adversary.id === foe.adversaryId));
      if (luminescenceGuards(content, snapshot.heroes.map((hero) => hero.character), foes)) out.encounter.heroesSurprised = false;
    }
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
