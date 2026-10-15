"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { SONG_KINDS, type CampaignState, type Song } from "@/lib/campaign";
import { localName, localText } from "@/lib/localize";
import type { Character } from "@/rules/character";
import { freeUndertakings, fellowshipRating, UNDERTAKING_IDS, UNDERTAKINGS, validatePlan, type PhasePlan, type UndertakingId } from "@/rules/fellowship";
import { newUid } from "@/rules/treasure";
import { distributeHope, endFellowshipPhase, runFellowshipPhase } from "@/app/campaigns/fellowship-actions";
import { Chip } from "@/components/ui/choice";
import { ConfirmButton } from "@/components/ui/confirmation";
import { createActionRequest } from "@/lib/action-request";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";

type Hero = { id: string; name: string; character: Character };
type UPick = PhasePlan["picks"][number];

type Props = {
  campaignId: string;
  isLm: boolean;
  state: CampaignState;
  patchState: (patch: Partial<CampaignState>) => void;
  onState: (state: CampaignState) => void;
  party: Hero[];
  content: CoreContent;
};

/** Fellowship rating and pool, Patrons, songs and the Fellowship Phase (p. 52-55, 118-123). */
export function FellowshipPanel({ campaignId, isLm, state, patchState, onState, party, content }: Props) {
  const t = useTranslations("fellowship");
  const tc = useTranslations("campaigns");
  const tr = useTranslations("characters");
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const request = useRef(createActionRequest());
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const patrons = state.patrons.flatMap((id) => content.patrons.filter((p) => p.id === id));
  const rating = fellowshipRating(
    party.map((h) => h.character),
    patrons[0],
    state.fellowshipBonus,
  );
  const unfinished = party.filter((hero) => !hero.character.retired && !hero.character.succumbed && hero.character.fellowship?.open);

  const call = (intent: unknown, fn: (requestId: string) => Promise<{ ok: boolean; error?: string; state?: CampaignState; errors?: Record<string, string> }>, onSuccess: () => void): void =>
    startTransition(async () => {
      const res = await request.current.run({ campaignId, intent }, fn);
      if (res.state) onState(res.state);
      const failed = Object.entries(res.errors ?? {}).map(([id, e]) => `${party.find((h) => h.id === id)?.name ?? "?"}: ${t(`errors.${e}` as never)}`);
      setMessage([res.ok ? t("done") : t(`errors.${res.error ?? "failed"}` as never), ...failed].join(" "));
      if (res.ok) { setRetry(null); onSuccess(); }
      else setRetry(() => () => call(intent, fn, onSuccess));
    });

  return (
    <section className={panel} aria-label={t("title")}>
      <h2 className="font-display text-xl">{t("title")}</h2>
      {message && (
        <p role="status" className="mt-1 text-sm text-blood">
          {message}
          {retry && <button type="button" className={`${btn} ml-2`} disabled={pending} onClick={retry}>{tr("retrySave")}</button>}
        </p>
      )}

      <p className="mt-1 text-sm">
        {t("rating", { total: rating.total })}{" "}
        <span className="text-ink/60">
          ({t("parts", rating.parts)})
        </span>
      </p>
      <p className="mt-1 text-xs text-ink/60">{t("ratingHelp")}</p>
      {isLm && (
        <div className="mt-1 flex flex-wrap gap-2">
          <button type="button" className={btn} onClick={() => patchState({ fellowship: rating.total, fellowshipMax: rating.total })}>
            {t("refresh")}
          </button>
        </div>
      )}

      <Patrons isLm={isLm} state={state} patchState={patchState} content={content} />
      {isLm && <HopeDistribution pending={pending} party={party} pool={state.fellowship} onSpend={(alloc, done) => call({ type: "hope", alloc }, (requestId) => distributeHope(campaignId, alloc, requestId), done)} />}
      <Songs isLm={isLm} songs={state.songs} onSongs={(songs) => patchState({ songs })} />
      <p className="mt-3 text-sm font-semibold">{t(state.fellowshipPhase?.open ? "phaseOpen" : "phaseClosed")}</p>
      {!state.fellowshipPhase?.open && unfinished.length > 0 && <div role="alert" className="mt-2 text-sm text-blood">
        <p>{t("unfinishedPhases")}</p>
        <ul>{unfinished.map((hero) => <li key={hero.id}><Link className="underline" href={`/characters/${hero.id}#fellowship-recovery`}>{hero.name}</Link></li>)}</ul>
      </div>}
      {isLm && (state.fellowshipPhase?.open
        ? <button type="button" className={`${primary} mt-2`} disabled={pending} onClick={() => {
          const phaseId = state.fellowshipPhase!.id;
          call({ type: "endPhase", phaseId }, (requestId) => endFellowshipPhase(campaignId, phaseId, requestId), () => {});
        }}>{t("endPhase")}</button>
        : <PhaseWizard pending={pending || unfinished.length > 0} party={party.filter((hero) => !hero.character.retired && !hero.character.succumbed)} content={content} onRun={(plan, done) => call({ type: "phase", plan }, (requestId) => runFellowshipPhase(campaignId, plan, requestId), done)} />)}
      {state.pondered && <p className="mt-2 text-sm text-ink/70">{t("ponderedNote")}</p>}
      {state.counselled && <p className="mt-2 text-sm text-ink/70">{t("counselledNote")}</p>}

      {state.phases.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-ink/70">{t("history")}</summary>
          <ul className="mt-1">
            {[...state.phases].reverse().map((p, i) => (
              <li key={i}>
                {t(p.yule ? "historyYule" : "historyEntry", { season: tc(`seasons.${p.season}`), year: p.year })}:{" "}
                {p.undertakings.map((u) => `${t(`undertakings.${u.id}.name` as never)}${u.by ? ` (${party.find((h) => h.id === u.by)?.name ?? "?"})` : ""}`).join(", ") || "—"}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Patrons({ isLm, state, patchState, content }: { isLm: boolean; state: CampaignState; patchState: Props["patchState"]; content: CoreContent }) {
  const t = useTranslations("fellowship");
  const locale = useLocale();
  const [adding, setAdding] = useState("");
  const available = content.patrons.filter((p) => !state.patrons.includes(p.id));
  return (
    <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
      <h3 className="font-display text-lg">{t("patrons")}</h3>
      {state.patrons.length === 0 && <p className="text-ink/60">{t("noPatron")}</p>}
      <ul className="flex flex-col gap-1">
        {state.patrons.map((id, i) => {
          const p = content.patrons.find((x) => x.id === id);
          if (!p) return null;
          return (
            <li key={id}>
              <strong>{localName(p, locale)}</strong>
              {i === 0 && ` · ${t("companyPatron", { bonus: p.fellowship })}`}
              <span className="block text-ink/70">{localText(p, locale)}</span>
              {isLm && (
                <span className="flex gap-1">
                  {p.advantage === "intervention" && (
                    <ConfirmButton type="button" className={btn} disabled={state.fellowship === 0} message={t("confirmIntervention")} onConfirm={() => patchState({ fellowship: 0 })}>
                      {t("intervention")}
                    </ConfirmButton>
                  )}
                  {i > 0 && (
                    <button type="button" className={btn} onClick={() => patchState({ patrons: [id, ...state.patrons.filter((x) => x !== id)] })}>
                      {t("makeMain")}
                    </button>
                  )}
                  <button type="button" className={btn} onClick={() => patchState({ patrons: state.patrons.filter((x) => x !== id) })}>
                    {t("remove")}
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {isLm && available.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-2">
          <SearchableSelect className={input} aria-label={t("addPatron")} value={adding} onChange={(e) => setAdding(e.target.value)}>
            <option value="">—</option>
            {available.map((p) => (
              <option key={p.id} value={p.id}>
                {localName(p, locale)} (+{p.fellowship})
              </option>
            ))}
          </SearchableSelect>
          <button
            type="button"
            className={btn}
            disabled={!adding}
            onClick={() => {
              patchState({ patrons: [...state.patrons, adding] });
              setAdding("");
            }}
          >
            {t("addPatron")}
          </button>
        </div>
      )}
    </div>
  );
}

function HopeDistribution({ pending, party, pool, onSpend }: { pending: boolean; party: Hero[]; pool: number; onSpend: (alloc: Record<string, number>, done: () => void) => void }) {
  const t = useTranslations("fellowship");
  const [alloc, setAlloc] = useState<Record<string, number>>({});
  const total = Object.values(alloc).reduce((a, b) => a + b, 0);
  if (!party.length) return null;
  return (
    <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
      <h3 className="font-display text-lg">{t("hopeTitle")}</h3>
      <p className="text-xs text-ink/60">{t("hopeHelp")}</p>
      <ul className="mt-1 flex flex-wrap gap-3">
        {party.map((h) => (
          <li key={h.id} className="flex items-center gap-1">
            {h.name}
            <button type="button" className={btn} aria-label={t("less", { name: h.name })} disabled={!alloc[h.id]} onClick={() => setAlloc({ ...alloc, [h.id]: (alloc[h.id] ?? 0) - 1 })}>
              −
            </button>
            <span className="w-5 text-center">{alloc[h.id] ?? 0}</span>
            <button type="button" className={btn} aria-label={t("more", { name: h.name })} disabled={total >= pool} onClick={() => setAlloc({ ...alloc, [h.id]: (alloc[h.id] ?? 0) + 1 })}>
              +
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className={`${primary} mt-2`}
        disabled={pending || total === 0 || total > pool}
        onClick={() => {
          onSpend(Object.fromEntries(Object.entries(alloc).filter(([, v]) => v > 0)), () => setAlloc({}));
        }}
      >
        {t("spendHope", { points: total })}
      </button>
    </div>
  );
}

function Songs({ isLm, songs, onSongs }: { isLm: boolean; songs: Song[]; onSongs: (songs: Song[]) => void }) {
  const t = useTranslations("fellowship");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Song["kind"]>("walking");
  return (
    <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
      <h3 className="font-display text-lg">{t("songs")}</h3>
      <p className="text-xs text-ink/60">{t("songsHelp")}</p>
      {songs.length === 0 && <p className="text-ink/60">{t("noSongs")}</p>}
      <ul className="mt-1 flex flex-col gap-1">
        {songs.map((s) => (
          <li key={s.uid} className="flex flex-wrap items-center gap-2">
            <span className={s.used ? "text-ink/40 line-through" : ""}>
              {s.title} · {t(`songKinds.${s.kind}`)}
            </span>
            {isLm && (
              <>
                <button type="button" className={btn} onClick={() => onSongs(songs.map((x) => (x.uid === s.uid ? { ...x, used: !x.used } : x)))}>
                  {s.used ? t("unmark") : t("sung")}
                </button>
                <button type="button" className={btn} onClick={() => onSongs(songs.filter((x) => x.uid !== s.uid))}>
                  {t("remove")}
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {isLm && (
        <div className="mt-1 flex flex-wrap gap-2">
          <input className={input} aria-label={t("songTitle")} placeholder={t("songTitle")} maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} />
          <SongKindSelect value={kind} onChange={setKind} />
          <button
            type="button"
            className={btn}
            disabled={!title.trim() || songs.length >= 40}
            onClick={() => {
              onSongs([...songs, { uid: newUid(), title: title.trim(), kind, used: false }]);
              setTitle("");
            }}
          >
            {t("addSong")}
          </button>
        </div>
      )}
    </div>
  );
}

function SongKindSelect({ value, onChange }: { value: Song["kind"]; onChange: (k: Song["kind"]) => void }) {
  const t = useTranslations("fellowship");
  return (
    <SearchableSelect className={input} aria-label={t("songKind")} value={value} onChange={(e) => onChange(e.target.value as Song["kind"])}>
      {SONG_KINDS.map((k) => (
        <option key={k} value={k}>
          {t(`songKinds.${k}`)}
        </option>
      ))}
    </SearchableSelect>
  );
}

function PickEditor({ pick, options, content, onChange, label }: { pick: UPick | null; options: UndertakingId[]; content: CoreContent; onChange: (p: UPick | null) => void; label: string }) {
  const t = useTranslations("fellowship");
  const locale = useLocale();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>{label}</span>
      <SearchableSelect className={input} aria-label={label} value={pick?.id ?? ""} onChange={(e) => onChange(e.target.value ? { ...(pick ?? { by: "", free: false }), id: e.target.value as UndertakingId } : null)}>
        <option value="">—</option>
        {options.map((id) => (
          <option key={id} value={id}>
            {t(`undertakings.${id}.name`)}
          </option>
        ))}
      </SearchableSelect>
      {pick?.id === "meet-patron" && (
        <SearchableSelect className={input} aria-label={t("patron")} value={pick.patron ?? ""} onChange={(e) => onChange({ ...pick, patron: e.target.value || undefined })}>
          <option value="">{t("anyPatron")}</option>
          {content.patrons.map((p) => (
            <option key={p.id} value={p.id}>
              {localName(p, locale)}
            </option>
          ))}
        </SearchableSelect>
      )}
      {pick?.id === "write-song" && (
        <>
          <input
            className={input}
            aria-label={t("songTitle")}
            placeholder={t("songTitle")}
            maxLength={80}
            value={pick.song?.title ?? ""}
            onChange={(e) => onChange({ ...pick, song: e.target.value ? { title: e.target.value, kind: pick.song?.kind ?? "walking" } : undefined })}
          />
          <SongKindSelect value={pick.song?.kind ?? "walking"} onChange={(kind) => onChange({ ...pick, song: { title: pick.song?.title ?? "", kind } })} />
        </>
      )}
      {pick && <span className="w-full text-xs text-ink/60">{t(`undertakings.${pick.id}.text`)}</span>}
    </div>
  );
}

function PhaseWizard({ pending, party, content, onRun }: { pending: boolean; party: Hero[]; content: CoreContent; onRun: (plan: PhasePlan, done: () => void) => void }) {
  const t = useTranslations("fellowship");
  const [yule, setYule] = useState(false);
  const [shadowRemoved, setShadowRemoved] = useState(0);
  const [elfLand, setElfLand] = useState<NonNullable<PhasePlan["elfLand"]>>("");
  const [perHero, setPerHero] = useState<Record<string, UPick | null>>({});
  const [company, setCompany] = useState<UPick | null>(null);
  const [free, setFree] = useState<UPick | null>(null);
  const freeOptions = freeUndertakings(party.map((h) => h.character));
  const ordinary = UNDERTAKING_IDS.filter((id) => !UNDERTAKINGS[id].yule);

  const picks: UPick[] = [
    ...(yule ? party.flatMap((h) => (perHero[h.id] ? [{ ...perHero[h.id]!, by: h.id, free: false }] : [])) : company ? [{ ...company, by: "", free: false }] : []),
    ...(free ? [{ ...free, by: "", free: true }] : []),
  ];
  const plan: PhasePlan = { yule, shadowRemoved, elfLand, picks };
  const invalid = validatePlan(plan, party);

  return (
    <div className="mt-3 border-t border-ink/10 pt-2 text-sm">
      <h3 className="font-display text-lg">{t("phaseTitle")}</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Chip selected={yule} onClick={() => setYule(!yule)}>
          {t("yule")}
        </Chip>
        <span>{t("shadowRemoved")}</span>
        {[0, 1, 2, 3].map((n) => (
          <Chip key={n} selected={shadowRemoved === n} onClick={() => setShadowRemoved(n)}>
            {n}
          </Chip>
        ))}
        <label className="flex items-center gap-1">
          {t("elfLand")}
          <SearchableSelect className="h-8 rounded-md border border-ink/30 bg-white/70 px-1" value={elfLand} onChange={(e) => setElfLand(e.target.value as typeof elfLand)}>
            {(["", "lindon", "rivendell", "lorien"] as const).map((x) => (
              <option key={x} value={x}>
                {t(`elfLands.${x || "none"}`)}
              </option>
            ))}
          </SearchableSelect>
        </label>
      </div>
      {elfLand && <p className="mt-1 text-xs text-ink/60">{t(elfLand === "lorien" ? "elfLandLorienHelp" : "elfLandHelp")}</p>}
      <p className="mt-1 text-xs text-ink/60">{t(yule ? "yuleHelp" : "ordinaryHelp")}</p>
      <div className="mt-2 flex flex-col gap-2">
        {yule ? (
          party.map((h) => (
            <PickEditor
              key={h.id}
              label={h.name}
              pick={perHero[h.id] ?? null}
              options={UNDERTAKING_IDS}
              content={content}
              onChange={(p) => setPerHero({ ...perHero, [h.id]: p })}
            />
          ))
        ) : (
          <PickEditor label={t("companyPick")} pick={company} options={ordinary} content={content} onChange={setCompany} />
        )}
        <PickEditor
          label={t("freePick")}
          pick={free}
          options={freeOptions}
          content={content}
          onChange={setFree}
        />
        {freeOptions.length === 0 && <p className="text-xs text-ink/60">{t("noFree")}</p>}
      </div>
      {invalid && picks.length > 0 && <p className="mt-1 text-blood">{t(`errors.${invalid}` as never)}</p>}
      <p className="mt-1 text-xs text-ink/60">{t("phaseHelp")}</p>
      <ConfirmButton
        type="button"
        className={`${primary} mt-2`}
        disabled={pending || Boolean(invalid) || party.length === 0}
        message={t("confirmPhase")}
        onConfirm={() => {
          onRun(plan, () => {
            setCompany(null);
            setPerHero({});
            setFree(null);
          });
        }}
      >
        {t("runPhase")}
      </ConfirmButton>
    </div>
  );
}
