import "server-only";
import { getCoreContent } from "@/content";
import type { createClient } from "@/lib/supabase/server";
import { characterSchema } from "@/rules/character";
import { applyOperation, type Operation } from "@/rules/operations";

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Applies operations to party heroes (the Loremaster may update characters in their campaign); returns errors by id. */
export async function applyToHeroes(supabase: Supabase, ids: string[], opsFor: (id: string) => Operation[]) {
  const errors: Record<string, string> = {};
  if (!ids.length) return errors;
  const content = getCoreContent();
  const { data: rows } = await supabase.from("characters").select("id, data").in("id", ids);
  for (const row of rows ?? []) {
    const parsed = characterSchema.safeParse(row.data);
    if (!parsed.success) continue;
    let character = parsed.data;
    for (const op of opsFor(row.id as string)) {
      const out = applyOperation(content, character, op);
      if ("error" in out) errors[row.id as string] = out.error;
      else character = out.character;
    }
    await supabase.from("characters").update({ data: character }).eq("id", row.id);
  }
  return errors;
}
