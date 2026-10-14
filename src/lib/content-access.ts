import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type ContentRole = "player" | "loremaster";

export const getContentRole = cache(async (): Promise<ContentRole> => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  return data.user.app_metadata?.account_role === "loremaster" ? "loremaster" : "player";
});

export function visibleContent<Entry extends { visibility?: string }>(entries: Entry[], role: ContentRole): Entry[] {
  return entries.filter((entry) => entry.visibility === "player" || (role === "loremaster" && entry.visibility === "loremaster"));
}