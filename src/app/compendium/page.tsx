import { SearchableSelect } from "@/components/ui/searchable-select";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { GuideCitations } from "@/components/guides/guide-content";
import { getCoreContent, getGuides, getLore, getTables } from "@/content";
import { BOOK_IDS, BOOKS, type BookId } from "@/content/books";
import { compendiumEntries, guideEntries, ENTRY_KINDS, searchCompendium, type EntryKind } from "@/content/search";
import { getContentRole, visibleContent } from "@/lib/content-access";
import { MechanicSupportLabel } from "@/components/ui/mechanic-support";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("compendium"))("title") };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const PAGE_SIZE = 60;

export default async function CompendiumPage({ searchParams }: PageProps<"/compendium">) {
  const role = await getContentRole();
  const [t, params] = await Promise.all([getTranslations("compendium"), searchParams]);
  const q = one(params.q).slice(0, 80);
  const kind = (ENTRY_KINDS as readonly string[]).includes(one(params.kind)) ? (one(params.kind) as EntryKind) : undefined;
  const book = (BOOK_IDS as readonly string[]).includes(one(params.book)) ? (one(params.book) as BookId) : undefined;
  const entries = [...compendiumEntries(getCoreContent(), getTables(), visibleContent(getLore(), role)), ...guideEntries(visibleContent(getGuides(), role), await getLocale())];
  const books = BOOK_IDS.filter((b) => entries.some((e) => e.source.book === b || e.relatedSources?.some((source) => source.book === b)));
  const matches = searchCompendium(entries, q, { kind, book }, entries.length);
  const total = matches.total;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = /^\d+$/.test(one(params.page)) ? Number(one(params.page)) : 1;
  const page = Math.max(1, Math.min(pages, Number.isSafeInteger(requested) ? requested : 1));
  const results = matches.results.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pageHref = (next: number) => `/compendium?${new URLSearchParams({ q, kind: kind ?? "", book: book ?? "", page: String(next) })}`;
  const input = "h-10 rounded-md border border-ink/30 bg-white/70 px-2";

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <h1 className="mb-4 font-display text-2xl">{t("title")}</h1>
        <p className="mb-3 text-sm text-ink/70">{t("sourceLanguage")}</p>
        <form method="get" className="flex flex-wrap items-end gap-2" role="search">
          <label className="flex flex-1 flex-col text-sm">
            {t("search")}
            <input name="q" defaultValue={q} placeholder={t("placeholder")} className={input} maxLength={80} />
          </label>
          <label className="flex flex-col text-sm">
            {t("kind")}
            <SearchableSelect name="kind" defaultValue={kind ?? ""} className={input}>
              <option value="">{t("kinds.all")}</option>
              {ENTRY_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`kinds.${k}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <label className="flex flex-col text-sm">
            {t("book")}
            <SearchableSelect name="book" defaultValue={book ?? ""} className={input}>
              <option value="">{t("allBooks")}</option>
              {books.map((b) => (
                <option key={b} value={b}>
                  {BOOKS[b]}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <button type="submit" className="h-10 rounded-md bg-blood px-4 font-display text-parchment">
            {t("go")}
          </button>
        </form>

        <p className="mt-3 text-sm text-ink/60">{t("results", { count: total })}</p>
        <ul className="mt-2 grid grid-cols-1 items-start gap-2 lg:grid-cols-2 lg:gap-5 2xl:grid-cols-3">
          {results.map((e) => (
            <li key={e.key} className="min-w-0 rounded-lg border border-gold/50 bg-parchment-light p-3 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-lg text-blood">{e.href ? <Link href={e.href} className="underline underline-offset-2">{e.title}</Link> : e.title}</h2>
                <span className="text-xs text-ink/60">
                  {t(`kinds.${e.kind}`)}
                  {e.detail && ` · ${e.detail}`}
                  {!e.citations && <> · {BOOKS[e.source.book]}{e.source.document && `: ${e.source.document}`}{e.source.pageKind === "pdf" && " PDF"} p. {e.source.page}
                    {e.relatedSources?.map((source) => <span key={`${source.documentId}:${source.page}`} className="block">{BOOKS[source.book]}{source.document && `: ${source.document}`}{source.pageKind === "pdf" && " PDF"} p. {source.page}</span>)}
                  </>}
                </span>
              </div>
              {e.text && <p className="mt-1 text-sm">{e.text}</p>}
              {e.citations && <GuideCitations citations={e.citations.filter((citation, index, all) => all.findIndex((other) => other.book === citation.book) === index)} />}
              {e.mechanics && <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">{e.mechanics.map((mechanic, index) => <li key={`${index}:${mechanic.name}`} className="text-xs">{mechanic.name}: <MechanicSupportLabel level={mechanic.support} /></li>)}</ul>}
            </li>
          ))}
        </ul>
        {pages > 1 && <nav aria-label={t("pagination")} className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          {page > 1 ? <Link href={pageHref(page - 1)} className="text-blood underline">{t("previousPage")}</Link> : <span />}
          <span>{t("pageOf", { page, pages })}</span>
          {page < pages ? <Link href={pageHref(page + 1)} className="text-blood underline">{t("nextPage")}</Link> : <span />}
        </nav>}
      </main>
    </>
  );
}
