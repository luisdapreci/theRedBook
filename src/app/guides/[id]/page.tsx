import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { GuideContent } from "@/components/guides/guide-content";
import { getGuides } from "@/content";
import { getContentRole, visibleContent } from "@/lib/content-access";
import { localName, localText } from "@/lib/localize";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("guides"))("title") };
}

export default async function GuidePage({ params }: PageProps<"/guides/[id]">) {
  const role = await getContentRole();
  const [{ id }, locale, t] = await Promise.all([params, getLocale(), getTranslations("guides")]);
  const guides = visibleContent(getGuides(), role);
  const guide = guides.find((guide) => guide.id === id);
  if (!guide) notFound();
  const related = guides.filter((entry) => guide.related.includes(entry.id));
  return <>
    <AppHeader />
    <main className="mx-auto w-full max-w-4xl flex-1 p-4 [overflow-wrap:anywhere] lg:max-w-[100rem] lg:px-8 lg:py-6">
      <nav aria-label={t("navigation")} className="mb-5"><Link href="/guides" className="text-sm underline underline-offset-2">{t("back")}</Link></nav>
      <article>
        <p className="text-xs text-ink/70">{t(`modes.${guide.mode}`)} · {guide.audience.map((audience) => t(`audiences.${audience}`)).join(" / ")}</p>
        <h1 className="mt-1 font-display text-2xl text-blood">{localName(guide, locale)}</h1>
        <p className="mt-2 max-w-prose text-sm leading-relaxed text-ink/80">{localText(guide, locale)}</p>
        <GuideContent guide={guide} locale={locale} labels={{ quickReference: t("quickReference"), sources: t("sources"), sourceEdition: t("sourceEdition") }} />
        {related.length > 0 && <nav aria-label={t("related")} className="mt-5">
          <h2 className="font-display text-lg">{t("related")}</h2>
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-blood">
            {related.map((entry) => <li key={entry.id}><Link href={`/guides/${entry.id}`} className="underline underline-offset-2">{localName(entry, locale)}</Link></li>)}
          </ul>
        </nav>}
      </article>
    </main>
  </>;
}