"use client";

import { useTranslations } from "next-intl";
import { parseNote, parseRoll, type RollLogRow } from "@/lib/roll-log";
import { FeatDie, SuccessDie } from "@/components/dice/die-face";

export function RollFeed({ rolls, nameFor }: { rolls: RollLogRow[]; nameFor: (row: RollLogRow) => string }) {
  const t = useTranslations("dice");
  if (rolls.length === 0) return <p className="text-sm italic text-ink/60">{t("noRolls")}</p>;

  return (
    <ul className="flex flex-col gap-1.5" aria-live="polite">
      {rolls.map((row) => {
        const note = parseNote(row.roll);
        if (note !== null)
          return (
            <li key={row.id} className="rounded-md border border-gold/30 bg-parchment-light px-3 py-2 text-sm">
              <strong>{nameFor(row)}</strong> · {row.label}: <em>{note}</em>
            </li>
          );
        const roll = parseRoll(row.roll);
        if (!roll) return null;
        const r = roll.result;
        const verdict =
          r.automatic === "failure" ? t("autoFailure") : r.passed === undefined ? null : r.passed ? (r.degree && r.degree !== "success" ? t(`degree.${r.degree}`) : t("passed")) : t("failed");
        return (
          <li key={row.id} className="rounded-md border border-gold/30 bg-parchment-light px-3 py-2 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <span>
                <strong>{nameFor(row)}</strong> · {row.label}
              </span>
              <time className="text-xs text-ink/50" dateTime={row.created_at}>
                {new Date(row.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </time>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-1">
              {r.featKept !== null && <FeatDie face={r.featKept} compact className="h-8 w-8" />}
              {r.successDice.map((d, i) => (
                <SuccessDie key={i} face={d} dimmed={r.successValues[i] === 0} compact className="h-8 w-8" />
              ))}
              <span className="font-semibold">
                = {r.total}
                {r.tn !== undefined && <span className="text-ink/50"> / {r.tn}</span>}
              </span>
              {verdict && <span className={r.passed ? "text-green-800" : "text-blood"}>{verdict}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
