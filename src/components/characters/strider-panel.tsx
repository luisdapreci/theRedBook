"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import type { Character } from "@/rules/character";
import { EYE, GANDALF, type FeatFace } from "@/rules/dice";
import {
  CHANCES,
  STRIDER_FELLOWSHIP,
  featTableEntry,
  loreEntry,
  rollFeatDie,
  rollSuccessDie,
  striderStartingEye,
  tellingAnswer,
  type Chance,
} from "@/rules/strider";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-3 py-1.5 text-sm hover:border-blood disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";

const face = (f: FeatFace) => (f === EYE ? "👁" : f === GANDALF ? "ᚠ" : String(f));
type Region = "border" | "wild" | "dark";
const MODIFIERS = [4, 2, 0, -2, -4] as const;

/** Strider Mode solo tools: Telling and Lore tables, Fortune, Eye Awareness, Revelation and Milestones (Strider p. 7-14). */
export function StriderPanel({
  character,
  content,
  busy,
  onEye,
  onAward,
}: {
  character: Character;
  content: CoreContent;
  busy: boolean;
  onEye: (value: number) => void;
  onAward: (skill: number, adventure: number) => void;
}) {
  const t = useTranslations("sheet.strider");
  const tables = content.strider;
  const [chance, setChance] = useState<Chance>("middling");
  const [result, setResult] = useState<string | null>(null);
  const [region, setRegion] = useState<Region>("wild");
  const [modifier, setModifier] = useState(0);
  const eye = character.state.eyeAwareness;
  const threshold = tables.huntThresholds[region] + modifier;
  const start = striderStartingEye(character);

  const ask = () => {
    const f = rollFeatDie();
    const a = tellingAnswer(tables, chance, f);
    setResult(t(a.extreme ? (a.yes ? "telling.yesExtreme" : "telling.noExtreme") : a.yes ? "telling.yes" : "telling.no", { die: face(f) }));
  };
  const lore = () => {
    const f = rollFeatDie();
    const s = rollSuccessDie();
    const [action, aspect, focus] = loreEntry(tables, f, s);
    setResult(t("lore.result", { die: `${face(f)}/${s}`, action, aspect, focus }));
  };
  const table = (name: "fortune" | "illFortune" | "revelation") => {
    const f = rollFeatDie();
    setResult(`${t(`tables.${name}`)} (${face(f)}): ${featTableEntry(tables[name], f)}`);
    // Strider p. 8: an Eye on the Ill-fortune table raises Eye Awareness by 2.
    if (name === "illFortune" && f === EYE) onEye(eye + 2);
    // p. 14: a Revelation Episode resets Eye Awareness to its starting value.
    if (name === "revelation") onEye(start);
  };

  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("title")}</h2>
      <p className="text-xs text-ink/60">{t("summary", { fellowship: STRIDER_FELLOWSHIP })}</p>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{t("eye.label")}</span>
        <button type="button" className={btn} aria-label={t("eye.less")} disabled={eye === 0} onClick={() => onEye(eye - 1)}>
          −
        </button>
        <strong className="w-8 text-center font-display text-lg">{eye}</strong>
        <button type="button" className={btn} aria-label={t("eye.more")} onClick={() => onEye(eye + 1)}>
          +
        </button>
        <span className="text-xs text-ink/60">{t("eye.start", { value: start })}</span>
        <select className={input} value={region} onChange={(e) => setRegion(e.target.value as Region)} aria-label={t("eye.region")}>
          {(["border", "wild", "dark"] as const).map((r) => (
            <option key={r} value={r}>
              {t(`eye.regions.${r}`, { value: tables.huntThresholds[r] })}
            </option>
          ))}
        </select>
        <select className={input} value={modifier} onChange={(e) => setModifier(Number(e.target.value))} aria-label={t("eye.modifier")}>
          {MODIFIERS.map((m) => (
            <option key={m} value={m}>
              {m > 0 ? `+${m}` : m}
            </option>
          ))}
        </select>
        <span>{t("eye.threshold", { value: threshold })}</span>
      </div>
      {eye >= threshold && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-blood" role="alert">
          {t("eye.revelation")}
          <button type="button" className={btn} onClick={() => table("revelation")}>
            {t("tables.revelation")}
          </button>
        </p>
      )}
      <p className="mt-1 text-xs text-ink/60">{t("eye.help")}</p>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3 text-sm">
        <select className={input} value={chance} onChange={(e) => setChance(e.target.value as Chance)} aria-label={t("telling.chance")}>
          {CHANCES.map((c) => (
            <option key={c} value={c}>
              {t(`telling.chances.${c}`, { value: tables.telling.thresholds[c] })}
            </option>
          ))}
        </select>
        <button type="button" className={btn} onClick={ask}>
          {t("telling.ask")}
        </button>
        <button type="button" className={btn} onClick={lore}>
          {t("lore.roll")}
        </button>
        <button type="button" className={btn} onClick={() => table("fortune")}>
          {t("tables.fortune")}
        </button>
        <button type="button" className={btn} onClick={() => table("illFortune")}>
          {t("tables.illFortune")}
        </button>
      </div>
      {result && (
        <p className="mt-2 rounded-md border border-gold/60 bg-parchment p-2 text-sm" role="status" aria-live="polite">
          {result}
        </p>
      )}

      <details className="mt-3 border-t border-ink/10 pt-2 text-sm">
        <summary className="cursor-pointer font-semibold">{t("milestones.title")}</summary>
        <ul className="mt-1 flex flex-col gap-1">
          {tables.milestones.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2">
              <span>{t(`milestones.items.${m.id}` as never)}</span>
              <button type="button" className={btn} disabled={busy} onClick={() => onAward(m.skill, m.adventure)}>
                {[m.skill && `+${m.skill} SP`, m.adventure && `+${m.adventure} AP`].filter(Boolean).join(" ")}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-1 text-xs text-ink/60">{t("milestones.help")}</p>
      </details>
    </section>
  );
}
