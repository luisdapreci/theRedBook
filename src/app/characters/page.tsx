import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { getCoreContent } from "@/content";
import { createClient } from "@/lib/supabase/server";
import { localName } from "@/lib/localize";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("characters"))("title") };
}

export default async function CharactersPage() {
  const [t, locale, supabase] = await Promise.all([getTranslations("characters"), getLocale(), createClient()]);
  const { data: rows } = await supabase
    .from("characters")
    .select("id, name, data->>cultureId, data->>callingId, updated_at")
    .order("updated_at", { ascending: false });
  const content = getCoreContent();

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h1 className="font-display text-2xl">{t("title")}</h1>
          <Link href="/characters/new" className="rounded-md bg-blood px-4 py-2 font-display text-parchment hover:bg-blood-dark">
            {t("new")}
          </Link>
        </div>
        {!rows?.length ? (
          <p className="italic text-ink/70">{t("empty")}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5 2xl:grid-cols-4">
            {rows.map((r) => {
              const culture = content.cultures.find((c) => c.id === r.cultureId);
              const calling = content.callings.find((c) => c.id === r.callingId);
              return (
                <li key={r.id}>
                  <Link
                    href={`/characters/${r.id}`}
                    className="block h-full rounded-lg border border-gold/50 bg-parchment-light p-4 shadow-sm hover:border-blood"
                  >
                    <div className="font-display text-lg text-blood">{r.name}</div>
                    <div className="text-sm text-ink/70">
                      {culture && localName(culture, locale)}
                      {calling && ` · ${localName(calling, locale)}`}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </>
  );
}
