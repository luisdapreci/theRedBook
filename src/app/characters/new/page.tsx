import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { CreationWizard } from "@/components/characters/creation-wizard";
import { getCoreContent } from "@/content";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("characters"))("new") };
}

export default async function NewCharacterPage() {
  const t = await getTranslations("characters");
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 p-4">
        <h1 className="mb-4 font-display text-2xl">{t("new")}</h1>
        <CreationWizard content={getCoreContent()} />
      </main>
    </>
  );
}
