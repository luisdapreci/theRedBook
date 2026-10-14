"use client";

import { useTranslations } from "next-intl";

export default function Loading() {
  const t = useTranslations("app");
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 p-4 lg:max-w-[100rem] lg:px-8 lg:py-6">
      <p role="status" className="mb-4 font-display text-lg text-blood">{t("loading")}</p>
      <div aria-hidden="true" className="motion-safe:animate-pulse">
        <div className="mb-6 h-8 w-48 rounded bg-ink/10" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5 2xl:grid-cols-4">
          {[0, 1, 2, 3].map((key) => (
            <div key={key} className="rounded-lg border border-gold/50 bg-parchment-light p-4">
              <div className="mb-3 h-5 w-2/3 rounded bg-ink/10" />
              <div className="h-4 w-full rounded bg-ink/10" />
              <div className="mt-2 h-4 w-4/5 rounded bg-ink/10" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
