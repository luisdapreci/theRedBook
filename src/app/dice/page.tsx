import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { DiceRoller } from "@/components/dice/dice-roller";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dice"))("title") };
}

export default async function DicePage() {
  const [t, user, supabase] = await Promise.all([getTranslations("dice"), getCurrentUser(), createClient()]);
  const { data: rows } = await supabase.from("campaign_members").select("campaigns(id, name)").eq("user_id", user.id);
  const campaigns = (rows ?? []).flatMap((r) => {
    const c = r.campaigns as unknown as { id: string; name: string } | null;
    return c ? [c] : [];
  });
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <h1 className="mb-4 font-display text-2xl">{t("title")}</h1>
        <DiceRoller campaigns={campaigns} />
      </main>
    </>
  );
}
