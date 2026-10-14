"use server";

import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { getCoreContent } from "@/content";
import { SKILLS } from "@/rules/constants";
import { supportBonus, supportOfferSchema, resolveSupport } from "@/rules/support";
import { buildRoll } from "@/rules/rolls";
import { diceEvidenceSchema, payCombatRoll, rollChoicesSchema, verifyCombatDice } from "@/rules/combat-actions";
import { applyOperation } from "@/rules/operations";
import { EYE } from "@/rules/dice";
import { encounterSchema } from "@/rules/combat";
import { activityDataSchema, applyActivityAction, coversRole, journeyMode, journeySchema, journeySkill } from "@/rules/activities";
import { createClient } from "@/lib/supabase/server";
import { loremasterCampaign } from "./hero-updates";
import type { Character } from "@/rules/character";
import type { CampaignState } from "@/lib/campaign";

const grantSchema = z.object({ supporterId: z.uuid(), recipientId: z.uuid(), skill: z.enum(SKILLS), recipientSkill: z.enum(SKILLS) });
const rollSchema = z.object({
  characterId: z.uuid(), skill: z.enum(SKILLS), choices: rollChoicesSchema, dice: diceEvidenceSchema,
  label: z.string().min(1).max(120), rerolls: z.array(z.enum(["patron", "foresight", "mirror"])).max(10).default([]),
  activity: z.object({ kind: z.enum(["journey", "council", "endeavour"]), step: z.enum(["march", "event", "council", "endeavour"]), expected: z.unknown() }).optional(),
});
export type SupportedSkillRoll = z.infer<typeof rollSchema>;
export type SupportedSkillResult = { ok: boolean; error?: string; heroes?: Record<string, Character>; state?: CampaignState };

export async function grantSupport(campaignId: string, input: unknown, requestId: string) {
  const parsed = grantSchema.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(campaignId).success || !z.uuid().safeParse(requestId).success) return { ok: false };
  const snapshot = await loremasterCampaign(campaignId, true);
  if (!snapshot || (snapshot.role !== "loremaster" && snapshot.characterId !== parsed.data.supporterId)) return { ok: false };
  const party = Object.fromEntries(snapshot.heroes.map((hero) => [hero.id, hero.character]));
  if ("error" in supportBonus(party, parsed.data.recipientId, parsed.data.supporterId, parsed.data.skill)) return { ok: false };
  const { data, error } = await snapshot.supabase.rpc("grant_roll_support", { cid: campaignId, request_key: requestId, payload: parsed.data });
  return { ok: !error && supportOfferSchema.safeParse(data).success };
}

export async function revokeSupport(campaignId: string, offerId: string) {
  if (!z.uuid().safeParse(campaignId).success || !z.uuid().safeParse(offerId).success) return { ok: false };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("revoke_roll_support", { cid: campaignId, request_key: offerId, payload: {} });
  return { ok: !error && data?.ok === true };
}

export async function listSupport(campaignId: string) {
  const snapshot = await loremasterCampaign(campaignId, true);
  if (!snapshot) return [];
  const { data, error } = await snapshot.supabase.from("roll_support").select("*").eq("campaign_id", campaignId);
  if (error) return [];
  const party = Object.fromEntries(snapshot.heroes.map((hero) => [hero.id, hero.character]));
  return (data ?? []).flatMap((row) => {
    const parsed = supportOfferSchema.safeParse(row);
    if (!parsed.success || parsed.data.revoked || parsed.data.used_by || Date.parse(parsed.data.expires_at) <= Date.now()) return [];
    const bonus = supportBonus(party, parsed.data.recipient_id, parsed.data.supporter_id, parsed.data.skill);
    return "error" in bonus ? [] : [{ ...parsed.data, dice: bonus.dice, supporterName: party[parsed.data.supporter_id].name }];
  });
}

export async function commitSupportedSkill(campaignId: string, input: unknown, requestId: string): Promise<SupportedSkillResult> {
  const parsed = rollSchema.safeParse(input);
  if (!parsed.success || !parsed.data.choices.supportId || !z.uuid().safeParse(campaignId).success || !z.uuid().safeParse(requestId).success) return { ok: false, error: "invalid" };
  const action = parsed.data;
  const intent = JSON.parse(JSON.stringify({ type: "supportedSkill", action }));
  const supabase = await createClient();
  const current = async () => {
    const snapshot = await loremasterCampaign(campaignId, true);
    return { ok: true, heroes: snapshot ? Object.fromEntries(snapshot.heroes.map((hero) => [hero.id, hero.character])) : undefined, state: snapshot?.state };
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: receipt, error: receiptError } = await supabase.from("campaign_action_receipts").select("intent").eq("campaign_id", campaignId).eq("request_id", requestId).maybeSingle();
    if (receiptError) return { ok: false, error: "failed" };
    if (receipt) return isDeepStrictEqual(receipt.intent, intent) ? current() : { ok: false, error: "invalid" };
    const snapshot = await loremasterCampaign(campaignId, true);
    if (!snapshot || (snapshot.role !== "loremaster" && snapshot.characterId !== action.characterId)) return { ok: false, error: "notAllowed" };
    const party = Object.fromEntries(snapshot.heroes.map((hero) => [hero.id, hero.character]));
    const hero = party[action.characterId];
    if (!hero || hero.retired || hero.succumbed || hero.state.dying || hero.state.endurance === 0 || hero.state.conditions.includes("unconscious")) return { ok: false, error: "notAllowed" };
    const { data: encounterRow, error: encounterError } = await supabase.from("encounters").select("data, updated_at").eq("campaign_id", campaignId).maybeSingle();
    if (encounterError) return { ok: false, error: "failed" };
    const encounter = encounterRow ? encounterSchema.parse(encounterRow.data) : undefined;
    const combat = encounter && !encounter.escaped.includes(action.characterId) ? encounter : undefined;
    const { data: row, error } = await supabase.from("roll_support").select("*").eq("campaign_id", campaignId).eq("id", action.choices.supportId).maybeSingle();
    const offer = supportOfferSchema.safeParse(row);
    if (error || !offer.success) return { ok: false, error: "invalidSupport" };
    const support = resolveSupport(party, action.characterId, action.skill, action.choices, offer.data, combat);
    if ("error" in support || !support.supporterId) return { ok: false, error: "invalidSupport" };
    const content = getCoreContent();
    const built = buildRoll(content, hero, { kind: "skill", skill: action.skill }, support.choices);
    const result = verifyCombatDice(built.options, action.dice);
    if (!result) return { ok: false, error: "conflict" };
    const paid = payCombatRoll(content, hero, snapshot.state, built, action, action.skill, Boolean(combat));
    if ("error" in paid) return { ok: false, error: paid.error };
    if (!combat && hero.striderMode && result.featDice.includes(EYE)) {
      const applied = applyOperation(content, paid.character, { type: "striderEye", delta: 1, source: "roll" }, { combat: false });
      if ("error" in applied) return { ok: false, error: applied.error };
      paid.character = applied.character;
    }
    let activity;
    if (action.activity) {
      if (combat) return { ok: false, error: "notAllowed" };
      const context = action.activity;
      const { data: active, error: activeError } = await supabase.from("activities").select("data, updated_at").eq("campaign_id", campaignId).eq("kind", context.kind).maybeSingle();
      const current = activityDataSchema[context.kind].safeParse(active?.data);
      if (activeError || !active?.updated_at || !current.success || !isDeepStrictEqual(current.data, context.expected)) return { ok: false, error: "conflict" };
      if (context.kind === "journey") {
        const journey = journeySchema.parse(current.data);
        const mode = journeyMode(journey);
        if (journey.travellers.length && (!journey.travellers.includes(action.characterId) || !journey.travellers.includes(support.supporterId))) return { ok: false, error: "invalidSupport" };
        if (context.step === "march" && (action.skill !== "travel" || (mode !== "strider" && hero.journeyRole !== "guide"))) return { ok: false, error: "notAllowed" };
        if (context.step === "event" && (journeySkill(journey) !== action.skill || (mode !== "hobbit" && mode !== "strider" && (!journey.event || !coversRole(hero, journey.event.role) || !coversRole(party[support.supporterId], journey.event.role))))) return { ok: false, error: "notAllowed" };
      }
      const type = context.step === "march" ? "march" : context.step === "event" ? "eventRoll" : context.step === "council" ? "councilRoll" : "endeavourRoll";
      const next = applyActivityAction(context.kind, current.data, { type, passed: Boolean(result.passed), icons: result.passed ? result.icons : 0, by: action.characterId });
      if ("error" in next) return { ok: false, error: next.error };
      activity = { kind: context.kind, updatedAt: active.updated_at, data: next.data };
    }
    const heroes = snapshot.heroes.map((entry) => ({ id: entry.id, updatedAt: entry.updatedAt, data: entry.id === action.characterId ? paid.character : entry.id === support.supporterId ? { ...entry.rawData, state: { ...entry.rawData.state, hope: entry.character.state.hope - 1 } } : entry.rawData }));
    const eye = !combat && !hero.striderMode && snapshot.state.eyeTracking ? Number(result.featDice.includes(EYE)) + Math.max(0, paid.character.state.shadow - hero.state.shadow) : 0;
    const nextState = { ...snapshot.rawState, fellowship: snapshot.state.fellowship - paid.fellowship, ...(eye ? { eyeAwareness: Math.min(99, snapshot.state.eyeAwareness + eye) } : {}) };
    const response = await supabase.rpc("commit_supported_roll", { cid: campaignId, request_key: requestId, payload: {
      intent, supportId: offer.data.id, recipientId: action.characterId, skill: action.skill, choices: support.choices,
      campaignUpdatedAt: snapshot.updatedAt, heroes, ...(paid.fellowship || eye ? { state: nextState } : {}), ...(activity ? { activity } : {}),
      ...(combat ? { encounter: { instanceId: combat.instanceId, updatedAt: encounterRow!.updated_at, data: encounterRow!.data } } : {}),
      log: { characterId: action.characterId, label: action.label, roll: { options: built.options, result, supporterId: support.supporterId, supportSkill: offer.data.skill } },
    } });
    if (response.error?.code === "40001") continue;
    if (response.error || !response.data?.ok) return { ok: false, error: "failed" };
    return current();
  }
  return { ok: false, error: "conflict" };
}