"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useRollInput } from "@/components/dice/roll-input";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { localName } from "@/lib/localize";
import type { Character } from "@/rules/character";
import type { Operation } from "@/rules/operations";
import { EYE, GANDALF, type FeatFace } from "@/rules/dice";
import {
  CHANCES,
  STRIDER_FELLOWSHIP,
  featTableEntry,
  loreEntry,
  patronQuestEntry,
  oracleEyeDelta,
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
  onOperation,
  onAward,
}: {
  character: Character;
  content: CoreContent;
  busy: boolean;
  onOperation: (operation: Operation) => void;
  onAward: (skill: number, adventure: number) => void;
}) {
  const t = useTranslations("sheet.strider");
  const locale = useLocale();
  const tables = content.strider;
  const [patronId, setPatronId] = useState(tables.patronQuests.some((table) => table.patronId === character.patron) ? character.patron : tables.patronQuests[0].patronId);
  const [questDie, setQuestDie] = useState(1);
  const [chance, setChance] = useState<Chance>("middling");
  const [result, setResult] = useState<string | null>(null);
  const [region, setRegion] = useState<Region>("wild");
  const [modifier, setModifier] = useState(0);
  const diceInput = useRollInput({ character, chance, patronId });
  const eye = character.state.eyeAwareness;
  const threshold = tables.huntThresholds[region] + modifier;
  const start = striderStartingEye(character);

  const ask = () => diceInput.run(() => rollFeatDie(), async (entry) => (await entry({ feat: 1 })).featDice[0], (f) => {
    const a = tellingAnswer(tables, chance, f);
    setResult(t(a.extreme ? (a.yes ? "telling.yesExtreme" : "telling.noExtreme") : a.yes ? "telling.yes" : "telling.no", { die: face(f) }));
  });
  const lore = () => diceInput.run(() => ({ featDice: [rollFeatDie()], successDice: [rollSuccessDie()] }), (entry) => entry({ feat: 1, success: 1 }), ({ featDice: [f], successDice: [s] }) => {
    const [action, aspect, focus] = loreEntry(tables, f, s);
    setResult(t("lore.result", { die: `${face(f)}/${s}`, action, aspect, focus }));
  });
  const table = (name: "fortune" | "illFortune" | "revelation") => diceInput.run(() => rollFeatDie(), async (entry) => (await entry({ feat: 1, label: t(`tables.${name}`) })).featDice[0], (f) => {
    setResult(`${t(`tables.${name}`)} (${face(f)}): ${featTableEntry(tables[name], f)}`);
    // Strider p. 8: an Eye on the Ill-fortune table raises Eye Awareness by 2.
    const delta = oracleEyeDelta(name, f);
    if (delta) onOperation({ type: "striderEye", delta, source: "oracle" });
    // p. 14: a Revelation Episode resets Eye Awareness to its starting value.
    if (name === "revelation") onOperation({ type: "striderRevelation" });
  });

  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("title")}</h2>
      {diceInput.controls}{diceInput.dialog}
      <p className="text-xs text-ink/60">{t("summary", { fellowship: STRIDER_FELLOWSHIP })}</p>
      <p className="mt-2 text-sm">{t("phase")}: {t(character.fellowship?.open ? "phases.fellowship" : "phases.adventure")}</p>
      <a href="#fellowship-recovery" className="text-sm text-blood underline">{t("managePhase")}</a>
      <p className="text-xs text-ink/60">{t("phaseHelp")}</p>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">{t("eye.label")}</span>
        <button type="button" className={btn} aria-label={t("eye.less")} disabled={busy || eye === 0} onClick={() => onOperation({ type: "striderEye", delta: -1, source: "manual" })}>
          −
        </button>
        <strong className="w-8 text-center font-display text-lg">{eye}</strong>
        <button type="button" className={btn} aria-label={t("eye.more")} disabled={busy} onClick={() => onOperation({ type: "striderEye", delta: 1, source: "manual" })}>
          +
        </button>
        <span className="text-xs text-ink/60">{t("eye.start", { value: start })}</span>
        <SearchableSelect className={input} value={region} onChange={(e) => setRegion(e.target.value as Region)} aria-label={t("eye.region")}>
          {(["border", "wild", "dark"] as const).map((r) => (
            <option key={r} value={r}>
              {t(`eye.regions.${r}`, { value: tables.huntThresholds[r] })}
            </option>
          ))}
        </SearchableSelect>
        <SearchableSelect className={input} value={modifier} onChange={(e) => setModifier(Number(e.target.value))} aria-label={t("eye.modifier")}>
          {MODIFIERS.map((m) => (
            <option key={m} value={m}>
              {m > 0 ? `+${m}` : m}
            </option>
          ))}
        </SearchableSelect>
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
        <SearchableSelect className={input} value={chance} onChange={(e) => setChance(e.target.value as Chance)} aria-label={t("telling.chance")}>
          {CHANCES.map((c) => (
            <option key={c} value={c}>
              {t(`telling.chances.${c}`, { value: tables.telling.thresholds[c] })}
            </option>
          ))}
        </SearchableSelect>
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

      <div className="mt-3 border-t border-ink/10 pt-3 text-sm" role="group" aria-label={t("quests.title")}>
        <h3 className="font-semibold">{t("quests.title")}</h3>
        <div className="mt-1 flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-col">{t("quests.patron")}
            <SearchableSelect className={`${input} max-w-full`} value={patronId} onChange={(event) => { setPatronId(event.target.value); setQuestDie(1); }}>
              {tables.patronQuests.map((table) => {
                const patron = content.patrons.find((entry) => entry.id === table.patronId);
                return <option key={table.patronId} value={table.patronId}>{patron ? localName(patron, locale) : table.patronId}</option>;
              })}
            </SearchableSelect>
          </label>
          <label className="flex flex-col">{t("quests.number")}
            <SearchableSelect className={input} value={questDie} onChange={(event) => setQuestDie(Number(event.target.value))}>
              {[1, 2, 3, 4, 5, 6].map((die) => <option key={die} value={die}>{die}</option>)}
            </SearchableSelect>
          </label>
          <button type="button" className={btn} onClick={() => diceInput.run(() => rollSuccessDie(), async (entry) => (await entry({ success: 1 })).successDice[0], setQuestDie)}>{t("quests.roll")}</button>
        </div>
        <p className="mt-2" aria-live="polite">{patronQuestEntry(tables, patronId, questDie)}</p>
      </div>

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
