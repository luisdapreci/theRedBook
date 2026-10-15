import { SearchableSelect } from "@/components/ui/searchable-select";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { GuideCitations } from "@/components/guides/guide-content";
import { GuideFilterForm, GuideFilterReset } from "@/components/guides/guide-filter-form";
import { getGuides } from "@/content";
import { GUIDE_AUDIENCES, GUIDE_MODES, GUIDE_TOPICS } from "@/content/schemas";
import { parseGuideFilters, searchGuides } from "@/content/search";
import { getContentRole, visibleContent } from "@/lib/content-access";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("guides"))("title") };
}

export default async function GuidesPage({ searchParams }: PageProps<"/guides">) {
  const role = await getContentRole();
  const [t, locale, params] = await Promise.all([getTranslations("guides"), getLocale(), searchParams]);
  const filters = parseGuideFilters(params);
  const guides = visibleContent(getGuides(), role);
  const { total, results } = searchGuides(guides, locale, filters);
  const input = "h-10 min-w-0 rounded-md border border-ink/30 bg-white/70 px-3";
  return <>
    <AppHeader />
    <main className="mx-auto w-full max-w-4xl flex-1 p-4 [overflow-wrap:anywhere] lg:max-w-[100rem] lg:px-8 lg:py-6">
      <h1 className="mb-5 font-display text-2xl text-blood">{t("title")}</h1>
      <GuideFilterForm key={JSON.stringify(filters)}>
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-sm">{t("search")}<input name="q" type="search" maxLength={80} defaultValue={filters.q} className={input} /></label>
          <label className="flex min-w-0 flex-col gap-1 text-sm">{t("topic")}
            <SearchableSelect name="topic" defaultValue={filters.topic ?? ""} className={`${input} max-w-full`}>
              <option value="">{t("allTopics")}</option>
              {GUIDE_TOPICS.map((topic) => <option key={topic} value={topic}>{t(`topics.${topic}`)}</option>)}
            </SearchableSelect>
          </label>
          <button type="submit" className="h-10 rounded-md bg-blood px-4 font-display text-parchment">{t("search")}</button>
        </div>
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          {([
            { name: "audience", choices: [{ value: "", label: t("audiences.all") }, ...GUIDE_AUDIENCES.map((value) => ({ value, label: t(`audiences.${value}`) }))] },
            { name: "mode", choices: [{ value: "", label: t("modes.all") }, ...GUIDE_MODES.map((value) => ({ value, label: t(`modes.${value}`) }))] },
          ] as const).map(({ name, choices }) => <fieldset key={name} className="min-w-0">
            <legend className="mb-1 text-sm">{t(name)}</legend>
            <div className="flex flex-wrap gap-1">
              {choices.map(({ value, label }) => <label key={value} className="cursor-pointer">
                <input type="radio" name={name} value={value} defaultChecked={(filters[name] ?? "") === value} className="peer sr-only" />
                <span className="block rounded-sm border border-gold/50 px-3 py-2 text-sm peer-checked:border-blood peer-checked:bg-blood peer-checked:text-parchment peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2">{label}</span>
              </label>)}
            </div>
          </fieldset>)}
          <GuideFilterReset>{t("reset")}</GuideFilterReset>
        </div>
      </GuideFilterForm>
      <p className="my-3 text-sm text-ink/70" role="status">{t("results", { count: total })}</p>
      <ul className="grid grid-cols-1 lg:grid-cols-2 lg:gap-x-8 xl:grid-cols-3">
        {results.map((entry) => {
          const guide = guides.find((guide) => `guide:${guide.id}` === entry.key)!;
          return <li key={entry.key} className="min-w-0 border-b border-gold/40 py-4 first:pt-1 lg:first:pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="min-w-0 font-display text-lg text-blood"><Link href={entry.href!} className="underline decoration-transparent underline-offset-4 hover:decoration-blood">{entry.title}</Link></h2>
              <span className="text-xs text-ink/70">{t(`modes.${guide.mode}`)} · {guide.audience.map((audience) => t(`audiences.${audience}`)).join(" / ")}</span>
            </div>
            <p className="mt-1 text-sm leading-relaxed">{entry.text}</p>
            <GuideCitations citations={guide.citations.slice(0, 1)} />
          </li>;
        })}
      </ul>
    </main>
  </>;
}