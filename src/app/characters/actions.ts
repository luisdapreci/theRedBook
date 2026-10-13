"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { characterSchema, createCharacter } from "@/rules/character";
import { creationSchema, validateCreation, type CreationIssue } from "@/rules/creation";

export type CreateResult = { issues: CreationIssue[] };

export async function createCharacterAction(input: unknown): Promise<CreateResult> {
  const parsed = creationSchema.safeParse(input);
  if (!parsed.success) {
    return { issues: parsed.error.issues.map((i) => ({ field: String(i.path[0] ?? ""), code: "invalid" })) };
  }
  const content = getCoreContent();
  const issues = validateCreation(content, parsed.data);
  if (issues.length > 0) return { issues };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("characters")
    .insert({ data: createCharacter(content, parsed.data) })
    .select("id")
    .single();
  if (error || !data) {
    console.error("insert character failed:", error?.message);
    return { issues: [{ field: "", code: "saveFailed" }] };
  }
  revalidatePath("/characters");
  redirect(`/characters/${data.id}`);
}

const stateSchema = characterSchema.shape.state.partial();
const idSchema = z.uuid();

export async function updateCharacterState(id: string, patch: unknown) {
  const parsedId = idSchema.safeParse(id);
  const parsedPatch = stateSchema.safeParse(patch);
  if (!parsedId.success || !parsedPatch.success) return { ok: false };

  const supabase = await createClient();
  const { data: row } = await supabase.from("characters").select("data").eq("id", parsedId.data).single();
  const current = characterSchema.safeParse(row?.data);
  if (!current.success) return { ok: false };

  const next = { ...current.data, state: { ...current.data.state, ...parsedPatch.data } };
  // RLS restricts the update to the owner; zero rows means not allowed.
  const { error, count } = await supabase
    .from("characters")
    .update({ data: next }, { count: "exact" })
    .eq("id", parsedId.data);
  return { ok: !error && count === 1 };
}

export async function deleteCharacter(id: string) {
  const parsedId = idSchema.safeParse(id);
  if (!parsedId.success) return;
  const supabase = await createClient();
  await supabase.from("characters").delete().eq("id", parsedId.data);
  revalidatePath("/characters");
  redirect("/characters");
}
