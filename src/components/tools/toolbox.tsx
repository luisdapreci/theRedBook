"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Culture, DistinctiveFeature, RollTable, Tables } from "@/content/schemas";
import { BOOKS } from "@/content/books";
import { localName } from "@/lib/localize";
import type { FeatFace } from "@/rules/dice";
import { enterNamelessThing, enterTable, featEntry, generateNamelessThing, randomName, rollFeat, rollOdds, rollTable, type NamelessThing } from "@/rules/tools";
import { useRollInput } from "@/components/dice/roll-input";
import { Chip } from "@/components/ui/choice";
import { FeatDie, SuccessDie } from "@/components/dice/die-face";
import { useStoredState } from "@/lib/use-stored-state";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";
const pct = (p: number) => `${Math.round(p * 1000) / 10}%`;

type Props = { cultures: Culture[]; features: DistinctiveFeature[]; tables: Tables };

export function Toolbox({ cultures, features, tables }: Props) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <OddsCalculator />
      <NameGenerator cultures={cultures} features={features} />
      <EncounterTables tables={tables} />
      <NamelessThingGenerator tables={tables} />
      {tables.rolls.length > 0 && <BookTables tables={tables.rolls} />}
    </div>
  );
}

function BookTables({ tables }: { tables: RollTable[] }) {
  const t = useTranslations("tools");
  const [tableId, setTableId] = useStoredState("tools.bookTable", tables[0].id);
  const [mode, setMode] = useState<"normal" | "favoured" | "ill-favoured">("normal");
  const [count, setCount] = useState(1);
  const [results, setResults] = useState<{ value: number; name: string; text: string }[]>([]);
  const diceInput = useRollInput({ tableId, mode, count });
  const table = tables.find((x) => x.id === tableId) ?? tables[0];
  const books = [...new Set(tables.map((x) => x.source.book))];
  const roll = () => diceInput.run(() =>
      Array.from({ length: table.die === "success" ? count : 1 }, () => {
        const r = rollTable(table, mode);
        return { value: r.value, name: r.row?.name ?? "?", text: r.row?.text ?? "" };
      }), async (ask) => {
        const rows = [];
        for (let i = 0; i < (table.die === "success" ? count : 1); i++) {
          const r = await enterTable(table, mode, ask);
          rows.push({ value: r.value, name: r.row.name, text: r.row.text });
        }
        return rows;
      }, setResults);
  return (
    <section className={`${panel} lg:col-span-2`} aria-label={t("books.title")}>
      <h2 className="font-display text-xl">{t("books.title")}</h2>
      {diceInput.controls}{diceInput.dialog}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <SearchableSelect
          className={input}
          aria-label={t("books.table")}
          value={table.id}
          onChange={(e) => {
            setTableId(e.target.value);
            setResults([]);
          }}
        >
          {books.map((b) => (
            <optgroup key={b} label={BOOKS[b]}>
              {tables
                .filter((x) => x.source.book === b)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name} (p. {x.source.page})
                  </option>
                ))}
            </optgroup>
          ))}
        </SearchableSelect>
        {table.die === "feat" ? (
          (["favoured", "ill-favoured"] as const).map((m) => (
            <Chip key={m} selected={mode === m} onClick={() => setMode(mode === m ? "normal" : m)}>
              {t(`books.${m}`)}
            </Chip>
          ))
        ) : (
          <label className="flex items-center gap-1">
            {t("books.dice")}
            <input className={`${input} w-16`} type="number" min={1} max={8} value={count} onChange={(e) => setCount(Math.max(1, Math.min(8, Number(e.target.value) || 1)))} />
          </label>
        )}
        <button type="button" className={primary} onClick={roll}>
          {t("books.roll")}
        </button>
      </div>
      {results.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-sm" role="status">
          {results.map((r, i) => (
            <li key={i} className="rounded-md border border-blood/40 bg-blood/5 p-2">
              <p className="flex items-center gap-2 font-semibold">
                {table.die === "feat" ? <FeatDie face={r.value as FeatFace} compact className="h-8 w-8" /> : <SuccessDie face={r.value} compact className="h-8 w-8" />}
                {r.name}
              </p>
              {r.text && <p>{r.text}</p>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function OddsCalculator() {
  const t = useTranslations("tools");
  const [o, setO] = useState({ dice: 2, tn: 14, favoured: false, illFavoured: false, weary: false, miserable: false });
  const odds = useMemo(() => rollOdds(o), [o]);
  const row = useMemo(() => Array.from({ length: 7 }, (_, dice) => rollOdds({ ...o, dice }).success), [o]);
  return (
    <section className={panel} aria-label={t("odds.title")}>
      <h2 className="font-display text-xl">{t("odds.title")}</h2>
      <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col">
          {t("odds.dice")}
          <input className={`${input} w-16`} type="number" min={0} max={10} value={o.dice} onChange={(e) => setO({ ...o, dice: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
        </label>
        <label className="flex flex-col">
          {t("odds.tn")}
          <input className={`${input} w-16`} type="number" min={1} max={40} value={o.tn} onChange={(e) => setO({ ...o, tn: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })} />
        </label>
        {(["favoured", "illFavoured", "weary", "miserable"] as const).map((k) => (
          <Chip key={k} selected={o[k]} onClick={() => setO({ ...o, [k]: !o[k] })}>
            {t(`odds.${k}`)}
          </Chip>
        ))}
      </div>
      <p className="mt-2 text-sm" role="status">
        {t("odds.result", { success: pct(odds.success), great: pct(odds.great), extraordinary: pct(odds.extraordinary) })}
      </p>
      <table className="mt-2 w-full text-center text-xs">
        <thead>
          <tr>
            <th className="text-left">{t("odds.dice")}</th>
            {row.map((_, d) => (
              <th key={d}>{d}d</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="text-left">{t("odds.success")}</td>
            {row.map((p, d) => (
              <td key={d}>{pct(p)}</td>
            ))}
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function NameGenerator({ cultures, features }: { cultures: Culture[]; features: DistinctiveFeature[] }) {
  const t = useTranslations("tools");
  const locale = useLocale();
  const [cultureId, setCultureId] = useState(cultures[0]?.id ?? "");
  const [results, setResults] = useState<string[]>([]);
  const culture = cultures.find((c) => c.id === cultureId) ?? cultures[0];
  const roll = (gender: "male" | "female") => {
    if (!culture) return;
    const pool = culture.distinctiveFeatures.flatMap((id) => features.filter((f) => f.id === id));
    const a = pool[Math.floor(Math.random() * pool.length)];
    const rest = pool.filter((f) => f !== a);
    const b = rest[Math.floor(Math.random() * rest.length)];
    const traits = [a, b].filter(Boolean).map((f) => localName(f, locale)).join(", ");
    setResults((r) => [`${randomName(culture, gender)} — ${traits}`, ...r].slice(0, 8));
  };
  return (
    <section className={panel} aria-label={t("names.title")}>
      <h2 className="font-display text-xl">{t("names.title")}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <SearchableSelect className={input} aria-label={t("names.culture")} value={culture?.id} onChange={(e) => setCultureId(e.target.value)}>
          {cultures.map((c) => (
            <option key={c.id} value={c.id}>
              {localName(c, locale)}
            </option>
          ))}
        </SearchableSelect>
        <button type="button" className={btn} onClick={() => roll("male")}>
          {t("names.male")}
        </button>
        <button type="button" className={btn} onClick={() => roll("female")}>
          {t("names.female")}
        </button>
      </div>
      <ul className="mt-2 text-sm" aria-live="polite">
        {results.map((r, i) => (
          <li key={i} className={i === 0 ? "font-semibold" : "text-ink/60"}>
            {r}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs text-ink/60">{t("names.help")}</p>
    </section>
  );
}

function EncounterTables({ tables }: { tables: Tables }) {
  const t = useTranslations("tools");
  const [tableId, setTableId] = useStoredState("tools.encounterTable", tables.encounters[0]?.id ?? "");
  const [face, setFace] = useState<FeatFace | null>(null);
  const diceInput = useRollInput(tableId);
  const table = tables.encounters.find((x) => x.id === tableId) ?? tables.encounters[0];
  const entry = table && face ? featEntry(table, face) : null;
  return (
    <section className={panel} aria-label={t("encounters.title")}>
      <h2 className="font-display text-xl">{t("encounters.title")}</h2>
      {diceInput.controls}{diceInput.dialog}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <SearchableSelect
          className={input}
          aria-label={t("encounters.table")}
          value={table?.id}
          onChange={(e) => {
            setTableId(e.target.value);
            setFace(null);
          }}
        >
          {tables.encounters.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name} (p. {x.source.page})
            </option>
          ))}
        </SearchableSelect>
        <button type="button" className={primary} onClick={() => diceInput.run(() => rollFeat(), async (ask) => (await ask({ feat: 1 })).featDice[0], setFace)}>
          {t("encounters.roll")}
        </button>
      </div>
      {entry && face && (
        <div className="mt-2 rounded-md border border-blood/40 bg-blood/5 p-2 text-sm" role="status">
          <p className="flex items-center gap-2 font-semibold">
            <FeatDie face={face} compact className="h-8 w-8" />
            {entry.name}
          </p>
          <p>{entry.text}</p>
        </div>
      )}
    </section>
  );
}

function NamelessThingGenerator({ tables }: { tables: Tables }) {
  const t = useTranslations("tools");
  const [thing, setThing] = useState<NamelessThing | null>(null);
  const diceInput = useRollInput();
  return (
    <section className={panel} aria-label={t("thing.title")}>
      <h2 className="font-display text-xl">{t("thing.title")}</h2>
      {diceInput.controls}{diceInput.dialog}
      <button type="button" className={`${primary} mt-2`} onClick={() => diceInput.run(() => generateNamelessThing(tables.namelessThing), (ask) => enterNamelessThing(tables.namelessThing, ask), setThing)}>
        {t("thing.generate")}
      </button>
      {thing && (
        <div className="mt-2 text-sm" role="status">
          <p className="font-display text-lg text-blood">{thing.name}</p>
          <p>{thing.description}</p>
          <p className="mt-1">{t("thing.before", { before: thing.before, first: thing.first })}</p>
          <p className="mt-1">
            {t("thing.stats", {
              level: thing.stats.level,
              endurance: thing.stats.endurance,
              might: thing.stats.might,
              armour: thing.stats.armour,
            })}
          </p>
          <ul className="mt-1">
            {thing.attacks.map((a, i) => (
              <li key={i}>
                {a.name} {a.rating} ({a.damage}/{a.injury}, {a.special})
              </li>
            ))}
          </ul>
          <p className="mt-1">
            <strong>{t("thing.abilities")}:</strong> {thing.abilities.join(", ")}
          </p>
          <p className="mt-1 text-xs text-ink/60">{t("thing.help", { page: tables.namelessThing.source.page })}</p>
        </div>
      )}
    </section>
  );
}
