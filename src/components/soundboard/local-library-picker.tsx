"use client";

import { useTranslations } from "next-intl";
import { useSoundboard } from "./soundboard-provider";

export function LocalLibraryPicker() {
  const { library, addFiles, clearLibrary, error, storageWarning, playback } = useSoundboard();
  const t = useTranslations("soundboard");
  const input = "block w-full min-w-0 rounded border border-ink/30 bg-white/70 p-2 text-sm file:mr-3 file:rounded file:border-0 file:bg-blood file:px-3 file:py-1 file:text-parchment";
  const select = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files?.length) addFiles(Array.from(event.target.files));
    event.target.value = "";
  };
  return <section aria-label={t("localLibrary")} className="mb-5 rounded-lg border border-gold/50 bg-parchment-light p-4">
    <h2 className="font-display text-lg text-blood">{t("localLibrary")}</h2>
    <p className="my-2 text-sm">{t("privacy")}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="min-w-0 text-sm">{t("chooseFolder")}
        <input type="file" multiple {...{ webkitdirectory: "" }} onChange={select} className={input} />
      </label>
      <label className="min-w-0 text-sm">{t("chooseFiles")}
        <input type="file" multiple accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.webm" onChange={select} className={input} />
      </label>
    </div>
    <p className="mt-2 text-xs text-ink/70">{t("folderHelp")}</p>
    <p className="mt-2 text-sm" role="status">{t("availability", { matched: Object.keys(library?.matches ?? {}).length, total: library?.catalog.tracks.length ?? 0 })}</p>
    {library?.report && <div role="status" className="mt-2 text-sm">
      <p>{t("report", library.report)}</p>
      {(library.report.ambiguous > 0 || library.report.unmatched > 0 || library.report.duplicate > 0) && <p>{t("matchHelp")}</p>}
      {library.report.unsupported > 0 && <p>{t("errors.unsupported")}</p>}
    </div>}
    {error && <p role="alert" className="mt-2 text-sm text-blood">{t(`errors.${error}`)}</p>}
    {storageWarning && !playback.track && <p role="alert" className="mt-2 text-sm text-blood">{t("errors.storage")}</p>}
    <button type="button" onClick={clearLibrary} className="mt-3 text-sm text-blood underline">{t("clearLibrary")}</button>
    <p className="mt-2 text-xs text-ink/70">{t("browserHelp")}</p>
  </section>;
}
