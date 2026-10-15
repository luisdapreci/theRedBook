"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { characterSchema, createCharacter, type Character } from "@/rules/character";
import { creationSchema, validateCreation, type Creation, type CreationIssue } from "@/rules/creation";
import { advancementSchema, applyAdvancement, validateAdvancement, type AdvancementIssue } from "@/rules/advancement";
import { applyOperation, operationSchema } from "@/rules/operations";
import { applyHeirlooms, heirContext, validateInheritedGear } from "@/rules/heir";
import { instantiatePregen } from "@/content/pregens";

export type CreateResult = { issues: CreationIssue[] };

export async function createPregenCharacter(input: unknown) {
  const parsed = z.string().min(1).max(60).safeParse(input);
  if (!parsed.success) return { ok: false };
  const supabase = await createClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  if (authError || !claims?.claims?.sub) return { ok: false };
  const character = instantiatePregen(parsed.data);
  if (!character) return { ok: false };
  const { data, error } = await supabase.from("characters").insert({ data: character }).select("id").single();
  if (error || !data?.id) return { ok: false };
  revalidatePath("/characters");
  redirect(`/characters/${data.id}`);
}

async function createHeir(creation: Creation, requestId: string | undefined): Promise<{ id: string } | CreateResult> {
  if (!creation.heir || !z.uuid().safeParse(requestId).success) return { issues: [{ field: "heir", code: "invalid" }] };
  const supabase = await createClient();
  const { data: claims, error: authError } = await supabase.auth.getClaims();
  const actor = claims?.claims?.sub;
  if (authError || !actor) return { issues: [{ field: "heir", code: "unknown" }] };
  const intent = JSON.parse(JSON.stringify(creation)) as Creation;
  const content = getCoreContent();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: receipt, error: receiptError } = await supabase.from("heir_successions").select("heir_id, request_id, intent").eq("parent_id", creation.heir.of).maybeSingle();
    if (receiptError) return { issues: [{ field: "heir", code: "saveFailed" }] };
    if (receipt) return receipt.request_id === requestId && isDeepStrictEqual(receipt.intent, intent)
      ? { id: receipt.heir_id } : { issues: [{ field: "heir", code: "alreadySucceeded" }] };
    const { data: row, error: readError } = await supabase.from("characters").select("data, owner_id, updated_at").eq("id", creation.heir.of).maybeSingle();
    const parent = characterSchema.safeParse(row?.data);
    if (readError || !parent.success || row?.owner_id !== actor || !row.updated_at) return { issues: [{ field: "heir", code: "unknown" }] };
    if (parent.data.retired || parent.data.succumbed || !parent.data.heir.name) return { issues: [{ field: "heir", code: "invalid" }] };
    const context = heirContext(content, parent.data);
    const issues = validateCreation(content, creation, context);
    if (issues.length) return { issues };
    const base = createCharacter(content, creation, context);
    const inherited = applyHeirlooms(base, parent.data, creation.heir.heirlooms);
    const gearIssues = validateInheritedGear(content, inherited);
    if (gearIssues.length) return { issues: gearIssues };
    if (!characterSchema.safeParse(inherited).success) return { issues: [{ field: "heir", code: "invalid" }] };
    const { data, error } = await supabase.rpc("commit_heir_succession", {
      parent_key: creation.heir.of, request_key: requestId, payload: { intent, parentUpdatedAt: row.updated_at, heir: base },
    });
    if (error?.code === "40001") continue;
    if (error || !z.uuid().safeParse(data?.id).success) return { issues: [{ field: "heir", code: "saveFailed" }] };
    return { id: data.id };
  }
  return { issues: [{ field: "heir", code: "saveFailed" }] };
}

export async function createCharacterAction(input: unknown, requestId?: string): Promise<CreateResult> {
  const parsed = creationSchema.safeParse(input);
  if (!parsed.success) {
    return { issues: parsed.error.issues.map((i) => ({ field: String(i.path[0] ?? ""), code: "invalid" })) };
  }
  const content = getCoreContent();
  const creation = parsed.data;
  if (creation.heir) {
    const result = await createHeir(creation, requestId);
    if ("issues" in result) return result;
    revalidatePath("/characters");
    redirect(`/characters/${result.id}`);
  }
  const issues = validateCreation(content, creation);
  if (issues.length > 0) return { issues };

  const character = createCharacter(content, creation);

  const supabase = await createClient();
  const { data, error } = await supabase.from("characters").insert({ data: character }).select("id").single();
  if (error || !data) {
    console.error("insert character failed:", error?.message);
    return { issues: [{ field: "", code: "saveFailed" }] };
  }
  revalidatePath("/characters");
  redirect(`/characters/${data.id}`);
}

const stateSchema = characterSchema.shape.state.partial();
const idSchema = z.uuid();

/** Read-modify-write of a character; RLS restricts the update to the owner or campaign Loremaster. */
async function mutateCharacter(id: string, change: (c: Character) => Character | { error: string } | Promise<Character | { error: string }>) {
  if (!idSchema.safeParse(id).success) return { ok: false as const };
  const supabase = await createClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error: readError } = await supabase.from("characters").select("data, updated_at").eq("id", id).single();
    const current = characterSchema.safeParse(row?.data);
    if (readError || !current.success || !row?.updated_at) return { ok: false as const };
    const next = await change(current.data);
    if ("error" in next) return { ok: false as const, error: next.error };
    const { error, count } = await supabase.from("characters").update({ data: next }, { count: "exact" }).eq("id", id).eq("updated_at", row.updated_at);
    if (error) return { ok: false as const };
    if (count === 1) return { ok: true as const, character: next };
  }
  return { ok: false as const };
}

export async function updateCharacterState(id: string, patch: unknown) {
  const parsedPatch = stateSchema.safeParse(patch);
  if (!parsedPatch.success) return { ok: false };
  const res = await mutateCharacter(id, (c) => ({ ...c, state: { ...c.state, ...parsedPatch.data } }));
  return { ok: res.ok };
}

const pointsDelta = z.object({ skill: z.number().int().min(-100).max(100), adventure: z.number().int().min(-100).max(100) });

export async function awardPoints(id: string, delta: unknown) {
  const parsed = pointsDelta.safeParse(delta);
  if (!parsed.success) return { ok: false };
  const res = await mutateCharacter(id, (c) => ({
    ...c,
    skillPoints: Math.max(0, c.skillPoints + parsed.data.skill),
    adventurePoints: Math.max(0, c.adventurePoints + parsed.data.adventure),
  }));
  return { ok: res.ok, character: res.ok ? res.character : undefined };
}

export type OperationEvent = { code: string; params?: Record<string, string | number> };

export async function runCharacterOperation(id: string, input: unknown) {
  const parsed = operationSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (parsed.data.type === "fellowshipPhase" || parsed.data.type === "endFellowshipPhase") {
    const supabase = await createClient();
    const { data: memberships, error } = await supabase.from("campaign_members").select("campaign_id").eq("character_id", id);
    if (error || (parsed.data.type === "fellowshipPhase" && memberships?.length)) return { ok: false, error: "companyPhaseRequired" };
  }
  const content = getCoreContent();
  let events: OperationEvent[] = [];
  let error: string | undefined;
  const res = await mutateCharacter(id, async (c) => {
    if ((parsed.data.type === "fellowshipPhase" || parsed.data.type === "endFellowshipPhase") && c.fellowship?.campaignId && c.fellowship.open) {
      error = "companyPhaseRequired";
      return { error };
    }
    let combat = Boolean(c.state.stance);
    if (c.striderMode) {
      const supabase = await createClient();
      const { data: memberships, error: memberError } = await supabase.from("campaign_members").select("campaign_id").eq("character_id", id);
      if (memberError) return { error: "failed" };
      const ids = (memberships ?? []).map((member) => member.campaign_id as string);
      if (ids.length) {
        const { data: encounters, error: encounterError } = await supabase.from("encounters").select("data").in("campaign_id", ids);
        if (encounterError) return { error: "failed" };
        combat = (encounters ?? []).some((encounter) => !Array.isArray(encounter.data?.escaped) || !encounter.data.escaped.includes(id));
      }
    }
    const out = applyOperation(content, c, parsed.data, { combat });
    if ("error" in out) {
      error = out.error;
      return { error: out.error };
    }
    events = out.events;
    return out.character;
  });
  return { ok: res.ok, error, events: res.ok ? events : [], character: res.ok ? res.character : undefined };
}

export async function advanceCharacter(id: string, input: unknown) {
  const parsed = advancementSchema.safeParse(input);
  if (!parsed.success) return { ok: false, issues: [{ field: "", code: "invalid" }] as AdvancementIssue[] };
  if (!parsed.data.phaseId) return { ok: false, issues: [{ field: "phase", code: "phaseRequired" }] as AdvancementIssue[] };
  const content = getCoreContent();
  let issues: AdvancementIssue[] = [];
  const res = await mutateCharacter(id, (c) => {
    issues = validateAdvancement(content, c, parsed.data);
    return issues.length ? { error: "invalid" } : applyAdvancement(c, parsed.data);
  });
  return { ok: res.ok, issues, character: res.ok ? res.character : undefined };
}

export async function deleteCharacter(id: string) {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return;
  const supabase = await createClient();
  await supabase.from("characters").delete().eq("id", parsedId.data);
  revalidatePath("/characters");
  redirect("/characters");
}
