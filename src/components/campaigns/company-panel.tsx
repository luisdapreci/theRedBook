"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { deriveStats, type Character } from "@/rules/character";
import { runCompanyAction } from "@/app/campaigns/company-actions";
import { createActionRequest } from "@/lib/action-request";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const input = "h-9 w-16 rounded-md border border-ink/30 bg-white/70 px-2 text-center text-sm";

type Hero = { id: string; name: string; character: Character };

/** Loremaster tools for the whole Company: rests, awarding points and a status report. */
export function CompanyPanel({ campaignId, party, content }: { campaignId: string; party: Hero[]; content: CoreContent }) {
  const t = useTranslations("company");
  const tc = useTranslations("characters");
  const [pending, startTransition] = useTransition();
  const [safe, setSafe] = useState(false);
  const [points, setPoints] = useState({ skill: 0, adventure: 0 });
  const [message, setMessage] = useState<string | null>(null);
  const request = useRef(createActionRequest());
  const [retry, setRetry] = useState<(() => void) | null>(null);

  const run = (input: Parameters<typeof runCompanyAction>[1], done: string, onSuccess?: () => void): void =>
    startTransition(async () => {
      const res = await request.current.run({ campaignId, input }, (requestId) => runCompanyAction(campaignId, input, requestId));
      const failed = Object.entries(res.errors ?? {}).map(([id, e]) => `${party.find((h) => h.id === id)?.name ?? "?"}: ${t(`errors.${e}` as never)}`);
      setMessage([res.ok ? done : t(`errors.${res.error ?? "failed"}` as never), ...failed].join(" "));
      if (res.ok) { setRetry(null); onSuccess?.(); }
      else setRetry(() => () => run(input, done, onSuccess));
    });

  if (!party.length) return null;
  return (
    <section className={panel} aria-label={t("title")}>
      <h2 className="font-display text-xl">{t("title")}</h2>
      {message && (
        <p role="status" className="mt-1 text-sm text-blood">
          {message}
          {retry && <button type="button" className={`${btn} ml-2`} disabled={pending} onClick={retry}>{tc("retrySave")}</button>}
        </p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className={btn} disabled={pending} onClick={() => run({ type: "rest", rest: "short", safe: false }, t("rested"))}>
          {t("shortRest")}
        </button>
        <button type="button" className={btn} disabled={pending} onClick={() => run({ type: "rest", rest: "prolonged", safe }, t("rested"))}>
          {t("prolongedRest")}
        </button>
        <label className="flex items-center gap-1">
          <input type="checkbox" className="h-4 w-4" checked={safe} onChange={(e) => setSafe(e.target.checked)} />
          {t("safe")}
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span>{t("award")}</span>
        {(["skill", "adventure"] as const).map((k) => (
          <label key={k} className="flex items-center gap-1">
            {t(k)}
            <input
              className={input}
              inputMode="numeric"
              value={points[k]}
              onChange={(e) => setPoints({ ...points, [k]: Math.min(50, Number.parseInt(e.target.value.replace(/\D/g, ""), 10) || 0) })}
            />
          </label>
        ))}
        <button
          type="button"
          className={btn}
          disabled={pending || (!points.skill && !points.adventure)}
          onClick={() => {
            run({ type: "award", ...points }, t("awarded", points), () => setPoints({ skill: 0, adventure: 0 }));
          }}
        >
          {t("awardButton")}
        </button>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-ink/70">{t("report")}</summary>
        <div className="mt-1 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-ink/20">
                <th className="py-1 pr-2">{t("hero")}</th>
                <th className="pr-2">{tc("endurance")}</th>
                <th className="pr-2">{tc("hope")}</th>
                <th className="pr-2">{tc("shadow")}</th>
                <th className="pr-2">{tc("fatigue")}</th>
                <th className="pr-2">{t("state")}</th>
                <th className="pr-2">{t("points")}</th>
                <th className="pr-2">{t("treasure")}</th>
              </tr>
            </thead>
            <tbody>
              {party.map((h) => {
                const c = h.character;
                const d = deriveStats(content, c);
                const flags = [
                  d.weary && tc("weary"),
                  d.miserable && tc("miserable"),
                  c.state.wounded && (c.state.injuryDays ? `${tc("wounded")} (${c.state.injuryDays}d)` : tc("wounded")),
                  c.state.dying && tc("dying"),
                  c.state.poison && t("poisoned"),
                ].filter(Boolean);
                return (
                  <tr key={h.id} className="border-b border-ink/10">
                    <td className="py-1 pr-2 font-semibold">{h.name}</td>
                    <td className="pr-2">
                      {c.state.endurance}/{d.maxEndurance}
                    </td>
                    <td className="pr-2">
                      {c.state.hope}/{d.maxHope}
                    </td>
                    <td className="pr-2">
                      {c.state.shadow}
                      {c.state.shadowScars > 0 && ` + ${c.state.shadowScars}`}
                    </td>
                    <td className="pr-2">{c.state.fatigue}</td>
                    <td className="pr-2">{flags.join(", ") || "—"}</td>
                    <td className="pr-2">
                      {c.skillPoints} / {c.adventurePoints}
                    </td>
                    <td className="pr-2">{c.treasure}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
