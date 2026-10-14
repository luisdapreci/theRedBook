"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { campaignStateSchema } from "@/lib/campaign";

const uuid = z.uuid();

export type FormState = { error?: "invalid" | "notFound" | "failed" };

export async function createCampaign(_prev: FormState, formData: FormData): Promise<FormState> {
  const name = z.string().trim().min(1).max(80).safeParse(formData.get("name"));
  if (!name.success) return { error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("campaigns").insert({ name: name.data }).select("id").single();
  if (error || !data) {
    console.error("create campaign failed:", error?.message);
    return { error: "failed" };
  }
  revalidatePath("/campaigns");
  redirect(`/campaigns/${data.id}`);
}

export async function joinCampaign(_prev: FormState, formData: FormData): Promise<FormState> {
  const code = z.string().trim().regex(/^[0-9a-fA-F]{8}$/).safeParse(formData.get("code"));
  if (!code.success) return { error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_campaign", { code: code.data });
  if (error) return { error: "failed" };
  if (!data) return { error: "notFound" };
  revalidatePath("/campaigns");
  redirect(`/campaigns/${data}`);
}

export async function setMyCharacter(campaignId: string, characterId: string | null) {
  if (!uuid.safeParse(campaignId).success || (characterId !== null && !uuid.safeParse(characterId).success)) return { ok: false };
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const { error, count } = await supabase
    .from("campaign_members")
    .update({ character_id: characterId }, { count: "exact" })
    .eq("campaign_id", campaignId)
    .eq("user_id", claims?.claims?.sub ?? "");
  revalidatePath(`/campaigns/${campaignId}`);
  return { ok: !error && count === 1 };
}

const statePatch = campaignStateSchema.omit({ fellowshipPhase: true, phases: true }).partial();

export async function updateCampaignState(campaignId: string, patch: unknown) {
  const parsed = statePatch.safeParse(patch);
  if (!uuid.safeParse(campaignId).success || !parsed.success) return { ok: false };
  const supabase = await createClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data: row, error: readError } = await supabase.from("campaigns").select("state, updated_at").eq("id", campaignId).single();
    if (readError || !row?.updated_at) return { ok: false };
    const next = { ...campaignStateSchema.parse(row.state), ...parsed.data };
    const { error, count } = await supabase.from("campaigns").update({ state: next }, { count: "exact" }).eq("id", campaignId).eq("updated_at", row.updated_at);
    if (error) return { ok: false };
    if (count === 1) return { ok: true };
  }
  return { ok: false };
}

export async function leaveCampaign(campaignId: string) {
  if (!uuid.safeParse(campaignId).success) return;
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  await supabase.from("campaign_members").delete().eq("campaign_id", campaignId).eq("user_id", claims?.claims?.sub ?? "");
  revalidatePath("/campaigns");
  redirect("/campaigns");
}

export async function deleteCampaign(campaignId: string) {
  if (!uuid.safeParse(campaignId).success) return;
  const supabase = await createClient();
  await supabase.from("campaigns").delete().eq("id", campaignId);
  revalidatePath("/campaigns");
  redirect("/campaigns");
}
