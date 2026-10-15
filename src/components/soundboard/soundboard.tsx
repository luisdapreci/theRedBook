"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CATEGORIES, filterTracks, type Catalog, type Category } from "@/lib/soundboard/catalog";
import { useSoundboard } from "./soundboard-provider";
import { LocalLibraryPicker } from "./local-library-picker";

export function Soundboard({ catalog, userId }: { catalog: Catalog; userId: string }) {
  const { register, library, playback, play, enqueue, assign } = useSoundboard();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Partial<Record<Category, number>>>({});
  const t = useTranslations("soundboard");
  useEffect(() => register(userId, catalog), [register, userId, catalog]);
  const tracks = filterTracks(catalog, search, filters);
  const input = "h-10 min-w-0 rounded border border-ink/30 bg-white/70 px-3";
  return <>
    <LocalLibraryPicker />
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <label className="flex min-w-0 flex-1 basis-48 flex-col text-sm">{t("search")}
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className={input} />
      </label>
      {CATEGORIES.map((category) => <label key={category} className="flex min-w-0 flex-1 basis-40 flex-col text-sm">
        {t(`categories.${category}`)}
        <SearchableSelect value={filters[category] ?? ""} onChange={(event) => {
          const next = { ...filters };
          if (event.target.value) next[category] = Number(event.target.value);
          else delete next[category];
          setFilters(next);
        }} className={input}>
          <option value="">{t("all")}</option>
          {catalog.tags.filter((tag) => tag.tag_category === category).map((tag) =>
            <option key={tag.tag_id} value={tag.tag_id}>{t(`tags.${tag.tag_id}`)}</option>,
          )}
        </SearchableSelect>
      </label>)}
      <button type="button" onClick={() => { setSearch(""); setFilters({}); }} className="h-10 text-sm text-blood underline">{t("reset")}</button>
    </div>
    <p role="status" className="mb-3 text-sm">{t("results", { count: tracks.length })}</p>
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tracks.map((track) => {
        const file = library?.matches[track.track_id];
        const current = playback.track?.track_id === track.track_id;
        return <li key={track.track_id} className={`min-w-0 rounded-lg border bg-parchment-light p-4 ${current ? "border-blood" : "border-gold/50"}`}>
          <h2 className="break-words font-display text-base text-blood">{track.track_name}</h2>
          <p className="mt-1 break-words text-xs text-ink/70">{track.film_name ?? track.path.split("/").slice(0, -1).join(" / ")}</p>
          <p className="my-2 break-words text-sm">{file ? t("ready", { name: file.name }) : t("missingFile")}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!file} onClick={() => play(track)} aria-label={t("playTrack", { name: track.track_name })} className="rounded bg-blood px-4 py-2 text-sm text-parchment disabled:opacity-40">{t("play")}</button>
            <button type="button" disabled={!file} onClick={() => enqueue(track)} aria-label={t("queueTrack", { name: track.track_name })} className="rounded border border-ink/30 px-3 py-2 text-sm disabled:opacity-40">{t("addToQueue")}</button>
          </div>
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-blood">{t(file ? "replace" : "assign")}</summary>
            <p className="my-2 break-words text-xs text-ink/70">{t("expected", { path: track.path })}</p>
            <label className="block">{t("assignTrack", { name: track.track_name })}
              <input type="file" accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.webm" className="mt-1 block w-full min-w-0 text-xs" onChange={(event) => {
                const selected = event.target.files?.[0];
                if (selected) assign(track, selected);
                event.target.value = "";
              }} />
            </label>
          </details>
        </li>;
      })}
    </ul>
  </>;
}
