import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { Soundboard } from "@/components/soundboard/soundboard";
import { getSoundboardCatalog } from "@/content/soundboard";
import { getContentRole } from "@/lib/content-access";
import { getCurrentUser } from "@/lib/auth";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("soundboard"))("title") };
}

export default async function SoundboardPage() {
  if (await getContentRole() !== "loremaster") notFound();
  const [user, t] = await Promise.all([getCurrentUser(), getTranslations("soundboard")]);
  return <>
    <AppHeader />
    <main className="mx-auto w-full max-w-4xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
      <h1 className="mb-4 font-display text-2xl text-blood">{t("title")}</h1>
      <Soundboard catalog={getSoundboardCatalog()} userId={user.id} />
    </main>
  </>;
}
