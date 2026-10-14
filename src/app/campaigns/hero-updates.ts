import "server-only";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { campaignStateSchema, type CampaignState } from "@/lib/campaign";
import { characterSchema, type Character } from "@/rules/character";
import { applyOperation, type Operation } from "@/rules/operations";

export type HeroUpdate = { id: string; updatedAt: string; data: Character };
export type TransactionPlan = {
  heroes: HeroUpdate[];
  state?: CampaignState;
  activity?: { kind: "journey" | "council" | "endeavour"; updatedAt: string; delete?: boolean; data?: unknown };
};
export type TransactionResult = { ok: boolean; state?: CampaignState; activity?: unknown; error?: string; errors?: Record<string, string> };
const committedResult = z.object({ ok: z.literal(true), state: campaignStateSchema.optional(), activity: z.unknown().optional(), activityKind: z.enum(["journey", "council", "endeavour"]).optional() });

async function committedResponse(supabase: Awaited<ReturnType<typeof createClient>>, campaignId: string, data: unknown): Promise<TransactionResult> {
  const result = committedResult.safeParse(data);
  if (!result.success) return { ok: false, error: "failed" };
  const response: TransactionResult = result.data;
  if (response.state) {
    const { data: current, error } = await supabase.from("campaigns").select("state").eq("id", campaignId).single();
    response.state = !error && current ? campaignStateSchema.parse(current.state) : undefined;
  }
  if (result.data.activityKind) {
    const { data: current, error } = await supabase.from("activities").select("data").eq("campaign_id", campaignId).eq("kind", result.data.activityKind).maybeSingle();
    response.activity = !error && current ? current.data : undefined;
  }
  return response;
}

/** The campaign, its state and its heroes, if the caller is its Loremaster. */
export async function loremasterCampaign(campaignId: string, allowPlayer = false) {
  if (!z.uuid().safeParse(campaignId).success) return null;
  const supabase = await createClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const { data: members, error: membersError } = await supabase.from("campaign_members").select("user_id, role, character_id").eq("campaign_id", campaignId);
  if (authError || membersError) return null;
  const me = (members ?? []).find((m) => m.user_id === claims?.claims?.sub);
  if (!me || (!allowPlayer && me.role !== "loremaster")) return null;
  const { data: row, error: campaignError } = await supabase.from("campaigns").select("state, updated_at").eq("id", campaignId).single();
  if (campaignError || !row?.updated_at) return null;
  const ids = [...new Set((members ?? []).flatMap((member) => member.character_id ? [member.character_id as string] : []))];
  const { data: rows, error: heroesError } = ids.length ? await supabase.from("characters").select("id, data, updated_at").in("id", ids) : { data: [], error: null };
  if (heroesError || rows?.length !== ids.length) return null;
  const heroes = (rows ?? []).flatMap((r) => {
    const parsed = characterSchema.safeParse(r.data);
    return parsed.success && r.updated_at ? [{ id: r.id as string, character: parsed.data, rawData: r.data, updatedAt: r.updated_at as string }] : [];
  });
  if (heroes.length !== ids.length) return null;
  return { supabase, state: campaignStateSchema.parse(row.state), rawState: row.state, updatedAt: row.updated_at as string, heroes, role: me.role as "player" | "loremaster", characterId: me.character_id as string | null };
}

export type CampaignSnapshot = NonNullable<Awaited<ReturnType<typeof loremasterCampaign>>>;

export function prepareHeroUpdates(heroes: CampaignSnapshot["heroes"], opsFor: (id: string) => Operation[], contextFor?: (id: string) => Parameters<typeof applyOperation>[3]) {
  const errors: Record<string, string> = {};
  const updates: HeroUpdate[] = [];
  const content = getCoreContent();
  for (const hero of heroes) {
    let character = hero.character;
    for (const op of opsFor(hero.id)) {
      const out = applyOperation(content, character, op, contextFor?.(hero.id));
      if ("error" in out) {
        errors[hero.id] = out.error;
        break;
      }
      character = out.character;
    }
    const valid = characterSchema.safeParse(character);
    if (!valid.success) errors[hero.id] = "invalid";
    else updates.push({ id: hero.id, updatedAt: hero.updatedAt, data: valid.data });
  }
  return Object.keys(errors).length ? { error: "failed", errors } : { heroes: updates };
}

export async function runCampaignTransaction(
  campaignId: string,
  requestId: string,
  intent: Record<string, unknown>,
  prepare: (snapshot: CampaignSnapshot) => TransactionPlan | { error: string; errors?: Record<string, string> } | Promise<TransactionPlan | { error: string; errors?: Record<string, string> }>,
): Promise<TransactionResult> {
  if (!z.uuid().safeParse(campaignId).success || !z.uuid().safeParse(requestId).success) return { ok: false, error: "invalid" };
  intent = JSON.parse(JSON.stringify(intent)) as Record<string, unknown>;
  const supabase = await createClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: receipt, error: receiptError } = await supabase.from("campaign_action_receipts")
      .select("intent, response").eq("campaign_id", campaignId).eq("request_id", requestId).maybeSingle();
    if (receiptError) return { ok: false, error: "failed" };
    if (receipt) {
      if (!isDeepStrictEqual(receipt.intent, intent)) return { ok: false, error: "invalid" };
      return committedResponse(supabase, campaignId, receipt.response);
    }
    const snapshot = await loremasterCampaign(campaignId);
    if (!snapshot) return { ok: false, error: "notAllowed" };
    const plan = await prepare(snapshot);
    if ("error" in plan) return { ok: false, ...plan };
    const { data, error } = await supabase.rpc("commit_campaign_action", {
      cid: campaignId, request_key: requestId, payload: { intent, campaignUpdatedAt: snapshot.updatedAt, ...plan },
    });
    if (error?.code === "40001") continue;
    if (error) return { ok: false, error: error.code === "42501" ? "notAllowed" : "failed" };
    return committedResponse(supabase, campaignId, data);
  }
  return { ok: false, error: "failed" };
}
