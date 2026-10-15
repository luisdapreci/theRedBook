"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { setLocale } from "@/i18n/actions";
import { locales } from "@/i18n/config";

const LABELS = { en: "English", es: "Español" } as const;

export function LocaleSwitcher() {
  const t = useTranslations("nav");
  const current = useLocale();
  const [pending, startTransition] = useTransition();

  return (
    <label className="flex items-center justify-center gap-2 text-sm">
      <span className="sr-only">{t("language")}</span>
      <SearchableSelect
        value={current}
        disabled={pending}
        onChange={(e) => startTransition(() => setLocale(e.target.value))}
        className="rounded border border-ink/30 bg-transparent px-2 py-1"
      >
        {locales.map((l) => (
          <option key={l} value={l}>
            {LABELS[l]}
          </option>
        ))}
      </SearchableSelect>
    </label>
  );
}
