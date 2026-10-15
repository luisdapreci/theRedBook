"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { featDiceCount, successDiceCount, type RollOptions, type RollResult } from "@/rules/dice";
import { useRollInput } from "./roll-input";
import { createClient } from "@/lib/supabase/client";
import { postRoll } from "@/lib/roll-log";
import { FeatDie, SuccessDie } from "./die-face";

export type RollEntry = { id: number; options: RollOptions; result: RollResult };
type Entry = RollEntry;

const TOGGLES = [
  "favoured",
  "illFavoured",
  "spendHope",
  "inspired",
  "supported",
  "weary",
  "miserable",
  "magical",
] as const;

export function DiceRoller({ campaigns = [] }: { campaigns?: { id: string; name: string }[] }) {
  const t = useTranslations("dice");
  const [options, setOptions] = useState<RollOptions>({ rating: 2 });
  const [tnText, setTnText] = useState("14");
  const [history, setHistory] = useState<Entry[]>([]);
  const [shareTo, setShareTo] = useState(campaigns[0]?.id ?? "");
  const [shareFailed, setShareFailed] = useState(false);
  const input = useRollInput({ options, tnText, shareTo });

  const set = <K extends keyof RollOptions>(key: K, value: RollOptions[K]) =>
    setOptions((o) => ({ ...o, [key]: value }));

  const doRoll = () => {
    const tn = Number.parseInt(tnText, 10);
    const opts = { ...options, tn: Number.isFinite(tn) ? tn : undefined };
    input.test(opts, (result) => {
      setShareFailed(false);
      setHistory((h) => [{ id: Date.now(), options: opts, result }, ...h].slice(0, 20));
      if (shareTo) {
        void postRoll(createClient(), { campaignId: shareTo, label: t("title"), options: opts, result }).then((ok) => setShareFailed(!ok)).catch((error: unknown) => {
          console.error("Roll sharing failed", error);
          setShareFailed(true);
        });
      }
    });
  };

  const [latest, ...older] = history;

  return (
    <div className="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
      <section className="grid min-w-0 grid-cols-2 gap-3 rounded-lg border border-gold/50 bg-parchment-light p-4">
        <div className="col-span-2">{input.controls}{input.dialog}</div>
        {shareFailed && <p role="alert" className="col-span-2 text-sm text-blood">{t("input.shareFailed")}</p>}
        <Stepper label={t("rating")} value={options.rating} min={0} max={10} onChange={(v) => set("rating", v)} t={t} />
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("tn")}
          <input
            inputMode="numeric"
            value={tnText}
            placeholder={t("tnPlaceholder")}
            onChange={(e) => setTnText(e.target.value.replace(/\D/g, "").slice(0, 2))}
            className="h-11 rounded-md border border-ink/30 bg-white/70 px-3 text-lg"
          />
        </label>
        <Stepper label={t("bonusDice")} value={options.bonusDice ?? 0} min={0} max={6} onChange={(v) => set("bonusDice", v)} t={t} />
        <Stepper label={t("penaltyDice")} value={options.penaltyDice ?? 0} min={0} max={6} onChange={(v) => set("penaltyDice", v)} t={t} />

        <fieldset className="col-span-2 flex flex-wrap gap-2">
          <legend className="mb-1 text-sm font-semibold">{t("options")}</legend>
          {TOGGLES.map((key) => (
            <Toggle key={key} label={t(key)} checked={Boolean(options[key])} onChange={(v) => set(key, v)} />
          ))}
          <Toggle
            label={t("shadow")}
            checked={options.side === "shadow"}
            onChange={(v) => set("side", v ? "shadow" : "hero")}
          />
        </fieldset>

        {campaigns.length > 0 && (
          <label className="col-span-2 flex items-center gap-2 text-sm">
            {t("shareTo")}
            <SearchableSelect value={shareTo} onChange={(e) => setShareTo(e.target.value)} className="h-9 flex-1 rounded-md border border-ink/30 bg-white/70 px-2">
              <option value="">{t("dontShare")}</option>
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </SearchableSelect>
          </label>
        )}

        <button
          type="button"
          onClick={doRoll}
          className="col-span-2 h-12 rounded-md bg-blood font-display text-lg text-parchment shadow hover:bg-blood-dark active:scale-[0.99]"
        >
          {t("roll")} · {featDiceCount(options)}d12 +{" "}
          {successDiceCount(options)}d6
        </button>
      </section>

      {latest && (
        <div className="flex min-w-0 flex-col gap-4">
          <ResultCard entry={latest} t={t} large />
          {older.length > 0 && (
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-lg">{t("history")}</h2>
                <button type="button" onClick={() => setHistory([])} className="text-sm underline">
                  {t("clear")}
                </button>
              </div>
              <ul className="grid grid-cols-1 gap-2 2xl:grid-cols-2">
                {older.map((e) => (
                  <li key={e.id} className="min-w-0">
                    <ResultCard entry={e} t={t} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

export type DiceT = ReturnType<typeof useTranslations<"dice">>;
type T = DiceT;

export function ResultCard({ entry, t, large = false }: { entry: RollEntry; t: T; large?: boolean }) {
  const { result: r } = entry;
  const keptIndex = r.featKept === null ? -1 : r.featDice.indexOf(r.featKept);
  const verdict =
    r.automatic === "failure"
      ? t("autoFailure")
      : r.passed === undefined
        ? null
        : r.passed
          ? `${r.automatic === "success" ? t("autoSuccess") : t("passed")}${r.degree && r.degree !== "success" ? ` · ${t(`degree.${r.degree}`)}` : ""}`
          : t("failed");

  return (
    <article
      className={`rounded-lg border bg-parchment-light p-3 ${large ? "border-blood shadow-md" : "border-gold/40"}`}
      aria-live={large ? "polite" : undefined}
    >
      <div className="flex flex-wrap items-baseline gap-x-3 text-sm">
        {verdict && (
          <span className={`font-display ${large ? "text-2xl" : "text-base"} ${r.passed ? "text-green-800" : "text-blood"}`}>{verdict}</span>
        )}
        <span className={large && !verdict ? "font-display text-2xl" : "font-semibold"}>
          {t("total")}: {r.total}
          {r.tn !== undefined && <span className="text-ink/60"> / {r.tn}</span>}
        </span>
        <span className="text-ink/70">{t("icons", { count: r.icons })}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {r.featDice.map((f, i) => (
          <FeatDie key={`f${i}`} face={f} kept={i === keptIndex} />
        ))}
        {r.successDice.map((d, i) => (
          <SuccessDie key={`s${i}`} face={d} dimmed={r.successValues[i] === 0} />
        ))}
      </div>
    </article>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  t,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  t: T;
}) {
  const btn = "h-11 w-11 rounded-md border border-ink/30 text-xl disabled:opacity-30";
  return (
    <div className="flex flex-col gap-1 text-sm font-semibold">
      <span>{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" className={btn} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`${t("decrease")} ${label}`}>
          −
        </button>
        <output className="w-8 text-center font-display text-xl">{value}</output>
        <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${t("increase")} ${label}`}>
          +
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`min-h-9 rounded-full border px-3 text-sm transition ${
        checked ? "border-blood bg-blood text-parchment" : "border-ink/30 bg-transparent"
      }`}
    >
      {label}
    </button>
  );
}
