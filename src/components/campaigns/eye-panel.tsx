"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent, RollTable } from "@/content/schemas";
import type { CampaignState } from "@/lib/campaign";
import { localName, localText } from "@/lib/localize";
import type { Character } from "@/rules/character";
import { HUNT_MODIFIERS, HUNT_REGIONS, huntThreshold, isRevealed, rollRevelation, sarumanWard, startingEye, type HuntModifier, type HuntRegion } from "@/rules/eye";
import { enterTable, rollTable } from "@/rules/tools";
import { useRollInput } from "@/components/dice/roll-input";
import { runCharacterOperation } from "@/app/characters/actions";
import { Chip } from "@/components/ui/choice";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";

type Hero = { id: string; name: string; character: Character };

/** The Eye of Mordor for the Loremaster: Eye Awareness, Hunt threshold and Revelation episodes (p. 169-173). */
export function EyePanel({
  state,
  patchState,
  party,
  content,
  revelationTables = [],
}: {
  state: CampaignState;
  patchState: (p: Partial<CampaignState>) => void;
  party: Hero[];
  content: CoreContent;
  revelationTables?: RollTable[];
}) {
  const t = useTranslations("eye");
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [episode, setEpisode] = useState<number | null>(null);
  const [heroId, setHeroId] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [bookTable, setBookTable] = useState(revelationTables[0]?.id ?? "");
  const [bookMode, setBookMode] = useState<"normal" | "favoured" | "ill-favoured">("normal");
  const [bookEpisode, setBookEpisode] = useState<{ table: string; name: string; text: string } | null>(null);
  const diceInput = useRollInput({ bookTable, bookMode });
  const start = startingEye(party.map((h) => h.character));
  const threshold = huntThreshold(state.huntRegion, state.huntModifiers, state.sarumanWard ? state.sarumanShadow : undefined);
  const revealed = isRevealed(state.eyeAwareness, threshold);
  const revelation = episode === null ? null : content.revelations[episode];
  const target = party.find((h) => h.id === heroId) ?? party[0];

  const toggleModifier = (m: HuntModifier) =>
    patchState({ huntModifiers: state.huntModifiers.includes(m) ? state.huntModifiers.filter((x) => x !== m) : [...state.huntModifiers, m] });

  return (
    <section className={panel} aria-label={t("title")}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl">{t("title")}</h2>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={state.eyeTracking} onChange={(e) => patchState({ eyeTracking: e.target.checked })} />
          {t("tracking")}
        </label>
      </div>
      <p className="text-xs text-ink/60">{t("trackingHelp")}</p>

      <p className={`mt-2 font-display text-lg ${revealed ? "text-blood" : ""}`}>
        {t(revealed ? "revealed" : "hidden", { eye: state.eyeAwareness, threshold })}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
        <span>
          {t("starting", { total: start.total })} <span className="text-ink/60">({t("startingParts", start.parts)})</span>
        </span>
        <button type="button" className={btn} onClick={() => patchState({ eyeAwareness: start.total })}>
          {t("reset")}
        </button>
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" className={btn} onClick={() => patchState({ eyeAwareness: Math.min(99, state.eyeAwareness + n) })}>
            +{n}
          </button>
        ))}
      </div>
      <p className="text-xs text-ink/60">{t("raiseHelp")}</p>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-1">
          {t("region")}
          <SearchableSelect className={input} value={state.huntRegion} onChange={(e) => patchState({ huntRegion: e.target.value as HuntRegion })}>
            {(Object.keys(HUNT_REGIONS) as HuntRegion[]).map((r) => (
              <option key={r} value={r}>
                {t(`regions.${r}`, { value: HUNT_REGIONS[r] })}
              </option>
            ))}
          </SearchableSelect>
        </label>
        {(Object.keys(HUNT_MODIFIERS) as HuntModifier[]).map((m) => (
          <Chip key={m} selected={state.huntModifiers.includes(m)} onClick={() => toggleModifier(m)}>
            {t(`modifiers.${m}`, { value: HUNT_MODIFIERS[m] > 0 ? `+${HUNT_MODIFIERS[m]}` : String(HUNT_MODIFIERS[m]) })}
          </Chip>
        ))}
        {(state.sarumanPace > 0 || state.sarumanWard) && (
          <Chip selected={state.sarumanWard} onClick={() => patchState({ sarumanWard: !state.sarumanWard })}>
            {t("modifiers.saruman", { value: `+${sarumanWard(state.sarumanShadow)}` })}
          </Chip>
        )}
      </div>

      <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} onClick={() => setEpisode(rollRevelation())}>
            {t("rollRevelation")}
          </button>
          <SearchableSelect className={input} aria-label={t("episode")} value={episode ?? ""} onChange={(e) => setEpisode(e.target.value === "" ? null : Number(e.target.value))}>
            <option value="">—</option>
            {content.revelations.map((r, i) => (
              <option key={r.id} value={i}>
                {i + 1}. {localName(r, locale)}
              </option>
            ))}
          </SearchableSelect>
        </div>
        {revelation && (
          <div className="mt-2 rounded-md border border-blood/40 bg-blood/5 p-2">
            <p className="font-semibold">
              {(episode ?? 0) + 1}. {localName(revelation, locale)}
            </p>
            <p>{localText(revelation, locale)}</p>
            {revelation.effect === "shadow" && party.length > 0 && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <SearchableSelect className={input} aria-label={t("hero")} value={target?.id ?? ""} onChange={(e) => setHeroId(e.target.value)}>
                  {party.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name}
                    </option>
                  ))}
                </SearchableSelect>
                <button
                  type="button"
                  className={btn}
                  disabled={pending || !target}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await runCharacterOperation(target!.id, { type: "queueTest", test: { kind: "shadow", source: "greed", points: 3, onFail: "", from: localName(revelation, locale) } });
                      setMessage(res.ok ? t("shadowQueued", { name: target!.name }) : t("failed"));
                    })
                  }
                >
                  {t("applyShadow")}
                </button>
              </div>
            )}
            <button
              type="button"
              className={`${btn} mt-2`}
              onClick={() => {
                patchState({ eyeAwareness: start.total });
                setEpisode(null);
              }}
            >
              {t("played")}
            </button>
          </div>
        )}
        {message && (
          <p role="status" className="mt-1 text-blood">
            {message}
          </p>
        )}
      </div>

      {revelationTables.length > 0 && (
        <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
          {diceInput.controls}{diceInput.dialog}
          <div className="flex flex-wrap items-center gap-2">
            <SearchableSelect className={input} aria-label={t("bookTable")} value={bookTable} onChange={(e) => setBookTable(e.target.value)}>
              {revelationTables.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} (p. {x.source.page})
                </option>
              ))}
            </SearchableSelect>
            {(["favoured", "ill-favoured"] as const).map((m) => (
              <Chip key={m} selected={bookMode === m} onClick={() => setBookMode(bookMode === m ? "normal" : m)}>
                {t(`modes.${m}`)}
              </Chip>
            ))}
            <button
              type="button"
              className={btn}
              onClick={() => {
                const table = revelationTables.find((x) => x.id === bookTable) ?? revelationTables[0];
                diceInput.run(() => rollTable(table, bookMode), (ask) => enterTable(table, bookMode, ask),
                  ({ row }) => setBookEpisode({ table: table.name, name: row?.name ?? "?", text: row?.text ?? "" }));
              }}
            >
              {t("rollBookTable")}
            </button>
          </div>
          {bookEpisode && (
            <div className="mt-2 rounded-md border border-blood/40 bg-blood/5 p-2" role="status">
              <p className="font-semibold">
                {bookEpisode.table}: {bookEpisode.name}
              </p>
              <p>{bookEpisode.text}</p>
              <button
                type="button"
                className={`${btn} mt-2`}
                onClick={() => {
                  patchState({ eyeAwareness: start.total });
                  setBookEpisode(null);
                }}
              >
                {t("played")}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
