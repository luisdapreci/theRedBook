import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { CampaignForms } from "@/components/campaigns/campaign-forms";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("campaigns"))("title") };
}

export default async function CampaignsPage() {
  const [t, user, supabase] = await Promise.all([getTranslations("campaigns"), getCurrentUser(), createClient()]);
  const { data: rows } = await supabase
    .from("campaign_members")
    .select("role, campaigns(id, name)")
    .eq("user_id", user.id)
    .order("joined_at", { ascending: false });

  const campaigns = (rows ?? []).flatMap((r) => {
    const c = r.campaigns as unknown as { id: string; name: string } | null;
    return c ? [{ ...c, role: r.role as string }] : [];
  });

  return (
    <>
      <AppHeader />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <h1 className="font-display text-2xl">{t("title")}</h1>
        {campaigns.length === 0 ? (
          <p className="italic text-ink/70">{t("empty")}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5 2xl:grid-cols-4">
            {campaigns.map((c) => (
              <li key={c.id}>
                <Link href={`/campaigns/${c.id}`} className="block h-full rounded-lg border border-gold/50 bg-parchment-light p-4 shadow-sm hover:border-blood">
                  <div className="font-display text-lg text-blood">{c.name}</div>
                  <div className="text-sm text-ink/70">{t(`roles.${c.role === "loremaster" ? "loremaster" : "player"}`)}</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="w-full max-w-3xl">
          <CampaignForms />
        </div>
      </main>
    </>
  );
}
