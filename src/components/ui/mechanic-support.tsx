"use client";

import { useTranslations } from "next-intl";
import type { MechanicSupport } from "@/rules/fell-abilities";

export function MechanicSupportLabel({ level }: { level: MechanicSupport }) {
  const t = useTranslations("mechanics");
  return <span data-support={level} title={t(`help.${level}`)} className={`text-xs font-semibold ${level === "calculated" ? "text-green-800" : level === "assisted" ? "text-ink/70" : "text-blood"}`}>{t(`levels.${level}`)}</span>;
}