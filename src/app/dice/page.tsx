import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { DiceRoller } from "@/components/dice/dice-roller";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dice"))("title") };
}

export default async function DicePage() {
  const t = await getTranslations("dice");
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-xl flex-1 p-4">
        <h1 className="mb-4 font-display text-2xl">{t("title")}</h1>
        <DiceRoller />
      </main>
    </>
  );
}
