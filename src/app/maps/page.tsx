import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AppHeader } from "@/components/app-header";
import { MapViewer } from "@/components/maps/map-viewer";
import { BOOKS } from "@/content/books";
import { getMaps } from "@/content/maps";
import { getContentRole, visibleContent } from "@/lib/content-access";
import { localName } from "@/lib/localize";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("maps"))("title") };
}

const SIGNED_FOR = 5 * 60;

export default async function MapsPage({ searchParams }: PageProps<"/maps">) {
  const role = await getContentRole();
  const [t, locale, params] = await Promise.all([getTranslations("maps"), getLocale(), searchParams]);
  const maps = visibleContent(getMaps(), role);
  const requested = Array.isArray(params.map) ? params.map[0] : params.map;
  const selected = requested ? maps.find((map) => map.id === requested) : maps[0];
  if (!selected) notFound();
  const supabase = await createClient();
  const paths = [...maps.map((m) => `${m.id}-preview.webp`), `${selected.id}.webp`];
  const { data } = await supabase.storage.from("maps").createSignedUrls(paths, SIGNED_FOR);
  const url = (path: string) => data?.find((d) => d.path === path)?.signedUrl ?? "";

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
        <h1 className="mb-3 font-display text-2xl">{t("title")}</h1>
        <div className="lg:grid lg:grid-cols-[12rem_minmax(0,1fr)] lg:items-start lg:gap-x-6">
          <nav aria-label={t("list")} className="mb-3 flex gap-2 overflow-x-auto pb-1 lg:mb-0 lg:max-h-[75vh] lg:flex-col lg:overflow-y-auto">
            {maps.map((m) => (
              <Link
                key={m.id}
                href={`/maps?map=${m.id}`}
                aria-current={m.id === selected.id ? "page" : undefined}
                className={`flex w-36 shrink-0 flex-col overflow-hidden rounded-md border text-sm lg:w-full ${m.id === selected.id ? "border-blood" : "border-gold/50"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- signed, private URLs */}
                <img src={url(`${m.id}-preview.webp`)} alt="" className="h-20 w-full object-cover" loading="lazy" />
                <span className="truncate px-2 pt-1">{localName(m, locale)}</span>
                <span className="truncate px-2 pb-1 text-xs text-ink/60">{m.book ? BOOKS[m.book] : t("otherSource")}</span>
              </Link>
            ))}
          </nav>
          {data ? (
            <MapViewer
              key={selected.id}
              name={localName(selected, locale)}
              width={selected.width}
              height={selected.height}
              previewUrl={url(`${selected.id}-preview.webp`)}
              fullUrl={url(`${selected.id}.webp`)}
            />
          ) : (
            <p role="alert">{t("unavailable")}</p>
          )}
          <p className="mt-2 text-xs text-ink/60 lg:col-start-2">
            {t("help")}
            {selected.book && ` · ${BOOKS[selected.book]}${selected.page ? ` p. ${selected.page}` : ""}`}
          </p>
        </div>
      </main>
    </>
  );
}
