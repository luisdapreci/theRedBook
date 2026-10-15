"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import type { Character } from "@/rules/character";
import { mapCharacterExport, type ExportCompany } from "@/lib/character-export/data";
import { CharacterExportError, exportFilename, type ExportErrorCode } from "@/lib/character-export/templates";

export function ExportCharacterButton({ character, content, company, busy }: {
  character: Character;
  content: CoreContent;
  company?: ExportCompany;
  busy: boolean;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [state, setState] = useState<"idle" | "exporting" | "downloaded">("idle");
  const [error, setError] = useState<ExportErrorCode | null>(null);
  const running = useRef(false);
  const enabled = process.env.NEXT_PUBLIC_CHARACTER_PDF_EXPORT_ENABLED === "true";

  const download = async () => {
    if (!enabled || busy || running.current) return;
    running.current = true;
    setState("exporting");
    setError(null);
    try {
      // Map synchronously: pending tracker changes are included, later edits cannot change this export.
      const data = mapCharacterExport(character, content, locale, t, company);
      const { generateCharacterPdf } = await import("@/lib/character-export/pdf");
      const bytes = await generateCharacterPdf(data);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const link = document.createElement("a");
      try {
        link.href = url;
        link.download = exportFilename(data.name);
        document.body.append(link);
        link.click();
      } finally {
        link.remove();
        // Let the browser consume the download before releasing its bytes.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      setState("downloaded");
    } catch (cause) {
      const code = cause instanceof CharacterExportError ? cause.code : "generate";
      setError(code);
      setState("idle");
    } finally {
      running.current = false;
    }
  };

  return (
    <div className="text-sm">
      <button type="button" disabled={!enabled || busy || state === "exporting"} onClick={() => void download()}
        className="min-h-11 rounded-md border border-ink/30 px-3 py-1.5 font-display hover:border-blood disabled:opacity-40">
        {t(state === "exporting" ? "characterExport.exporting" : error ? "characterExport.retry" : "characterExport.export")}
      </button>
      <p className="mt-1 text-xs text-ink/60">{t(enabled ? "characterExport.help" : "characterExport.unavailable")}</p>
      {(error || state !== "idle") && (
        <p role="status" aria-live="polite" className={`mt-1 text-xs ${error ? "text-blood" : "text-ink/70"}`}>
          {error ? t(`characterExport.errors.${error}`) : state === "downloaded" ? t("characterExport.downloaded") : t("characterExport.exporting")}
        </p>
      )}
    </div>
  );
}
