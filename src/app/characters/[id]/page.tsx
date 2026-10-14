import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { AppHeader } from "@/components/app-header";
import { CharacterSheet } from "@/components/characters/character-sheet";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { characterSchema } from "@/rules/character";

const load = cache(async (id: string) => {
  if (!z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const [{ data }, { data: claims }] = await Promise.all([
    supabase.from("characters").select("id, data").eq("id", id).maybeSingle(),
    supabase.auth.getClaims(),
  ]);
  const parsed = characterSchema.safeParse(data?.data);
  if (!parsed.success) return null;
  const { data: memberships } = await supabase
    .from("campaign_members")
    .select("campaign_id")
    .eq("character_id", id)
    .eq("user_id", claims?.claims?.sub ?? "");
  return {
    id: data!.id as string,
    character: parsed.data,
    campaignIds: (memberships ?? []).map((m) => m.campaign_id as string),
  };
});

export async function generateMetadata({ params }: PageProps<"/characters/[id]">): Promise<Metadata> {
  const row = await load((await params).id);
  return { title: row?.character.name ?? (await getTranslations("characters"))("title") };
}

export default async function CharacterPage({ params }: PageProps<"/characters/[id]">) {
  const row = await load((await params).id);
  if (!row) notFound();
  return (
    <>
      <AppHeader band={false} />
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <CharacterSheet id={row.id} initial={row.character} content={getCoreContent()} campaignIds={row.campaignIds} />
      </main>
    </>
  );
}
