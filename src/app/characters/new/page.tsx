import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { z } from "zod";
import { AppHeader } from "@/components/app-header";
import { CreationWizard, PregenPicker } from "@/components/characters/creation-wizard";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { characterSchema } from "@/rules/character";
import { getPregens } from "@/content/pregens";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("characters"))("new") };
}

/** `?heir=<id>` creates the heir of a retiring hero (p. 57). */
async function loadParent(id: string | string[] | undefined) {
  if (typeof id !== "string" || !z.uuid().safeParse(id).success) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("characters").select("id, data").eq("id", id).maybeSingle();
  const parsed = characterSchema.safeParse(data?.data);
  return parsed.success ? { id, character: parsed.data } : null;
}

export default async function NewCharacterPage({ searchParams }: PageProps<"/characters/new">) {
  const t = await getTranslations("characters");
  const parent = await loadParent((await searchParams).heir);
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 p-4">
        <h1 className="mb-4 font-display text-2xl">{parent ? t("heirOf", { name: parent.character.name }) : t("new")}</h1>
        {!parent && <PregenPicker templates={getPregens().map((template) => ({ id: template.id, name: template.name, document: template.document, page: template.source.page, tnBase: template.tnBase ?? 20, notes: template.notes }))} />}
        <CreationWizard content={getCoreContent()} parent={parent ?? undefined} />
      </main>
    </>
  );
}
