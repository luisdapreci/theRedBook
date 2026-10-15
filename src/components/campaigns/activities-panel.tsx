"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useRollInput } from "@/components/dice/roll-input";
import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  councilSchema,
  EVENT_FATIGUE,
  endeavourSchema,
  endeavourTimeLimit,
  ENDEAVOUR_TIMES,
  coversRole,
  type EndeavourTime,
  type EventRole,
  eventConsequences,
  journeyDays,
  finalJourneyFatigue,
  hobbitEvent,
  hobbitEventCount,
  journeyMiles,
  journeyMode,
  journeySkill,
  JOURNEY_MODES,
  journeySchema,
  journeyWound,
  REGIONS,
  rollEvent,
  enterEvent,
  type ActivityAction,
  type ActivityData,
  type ActivityKind,
  type Council,
  type Endeavour,
  type Journey,
  type PartyHero,
  type Region,
} from "@/rules/activities";
import type { CampaignState } from "@/lib/campaign";
import type { RollTable } from "@/content/schemas";
import { enterTable, rollTable } from "@/rules/tools";
import { completeJourneyEvent, endActivity, runActivityAction, startActivity } from "@/app/campaigns/activity-actions";
import { Chip } from "@/components/ui/choice";
import { createActionRequest } from "@/lib/action-request";
import { rollSuccessDie } from "@/rules/strider";
import { collectConsequences, type PhysicalDice } from "@/rules/physical-consequences";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";
const RESISTANCES = [3, 6, 9] as const;

type Props = {
  campaignId: string;
  isLm: boolean;
  activities: Partial<ActivityData>;
  onChange: <K extends ActivityKind>(kind: K, data: ActivityData[K] | null) => void;
  party: PartyHero[];
  season: CampaignState["season"];
  /** Bonus to journey event Feat rolls (pondered maps, Elrond's counsel). */
  pondered?: number;
  /** Raise the Company's Eye Awareness (Loremaster only). */
  onEye?: (points: number) => void;
  /** Random Chamber Generator tables (Moria p. 44-48). */
  chambers?: RollTable[];
  /** Saruman's Voice of Wisdom: Fellowship spent for council successes (Hands of the White Wizard p. 10). */
  voice?: { pool: number; spend: () => void };
};

/** Journeys (p. 108-118), councils (p. 104-108) and skill endeavours (p. 131-133), run by the Loremaster. */
export function ActivitiesPanel({ campaignId, isLm, activities, onChange, party, season, pondered = 0, onEye, chambers = [], voice }: Props) {
  const t = useTranslations("activities");
  const tr = useTranslations("characters");
  const [pending, startTransition] = useTransition();
  const [messages, setMessages] = useState<string[]>([]);
  const request = useRef(createActionRequest());
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const { journey, council, endeavour } = activities;
  if (!isLm && !journey && !council && !endeavour) return null;

  const say = (events: string[] = [], error?: string) =>
    setMessages(error ? [t(`errors.${error}` as never)] : events.map((e) => t(`events.${e}` as never)));

  const act = <K extends ActivityKind>(kind: K, action: ActivityAction) =>
    startTransition(async () => {
      const res = await runActivityAction(campaignId, kind, action);
      if (res.data) onChange(kind, res.data as ActivityData[K]);
      say(res.events, res.error);
    });

  const start = <K extends ActivityKind>(kind: K, data: unknown) =>
    startTransition(async () => {
      const res = await startActivity(campaignId, kind, data);
      if (res.ok && res.data) onChange(kind, res.data as ActivityData[K]);
      else say([], "failed");
    });

  const end = (kind: ActivityKind, applyFatigue = false): void =>
    startTransition(async () => {
      const instanceId = activities[kind]?.instanceId;
      const res = await request.current.run({ campaignId, kind, applyFatigue, instanceId }, (requestId) => endActivity(campaignId, kind, applyFatigue, requestId, instanceId));
      if (res.ok) { setRetry(null); onChange(kind, null); }
      else { say([], res.error ?? "failed"); setRetry(() => () => end(kind, applyFatigue)); }
    });

  const complete = (snapshot: Journey, physical?: PhysicalDice): void => startTransition(async () => {
    const expected = { instanceId: snapshot.instanceId, position: snapshot.position, event: snapshot.event, physical };
    const res = await request.current.run({ campaignId, type: "completeJourneyEvent", expected }, (requestId) => completeJourneyEvent(campaignId, expected, requestId));
    if (res.ok) {
      setRetry(null);
      const next = journeySchema.safeParse(res.activity);
      if (next.success) onChange("journey", next.data);
    } else { say([], res.error ?? "failed"); setRetry(() => () => complete(snapshot, physical)); }
  });
  const nameOf = (id: string) => party.find((h) => h.id === id)?.name ?? "";
  const ctx = { t, pending, isLm, act, start, end, complete, party, nameOf, season, pondered, setMessages, onEye, chambers, voice };

  return (
    <section className={panel} aria-label={t("title")}>
      <h2 className="font-display text-xl">{t("title")}</h2>
      {messages.length > 0 && (
        <div role="status" aria-live="polite" className="mt-1 text-sm text-blood">
          {messages.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
          {retry && <button type="button" className={btn} disabled={pending} onClick={retry}>{tr("retrySave")}</button>}
        </div>
      )}
      <div className="mt-2 flex flex-col gap-3 divide-y divide-ink/10">
        {(journey || isLm) && <JourneyCard ctx={ctx} journey={journey} />}
        {(council || isLm) && <CouncilCard ctx={ctx} council={council} />}
        {(endeavour || isLm) && <EndeavourCard ctx={ctx} endeavour={endeavour} />}
      </div>
    </section>
  );
}

type Ctx = {
  t: ReturnType<typeof useTranslations<"activities">>;
  pending: boolean;
  isLm: boolean;
  act: <K extends ActivityKind>(kind: K, action: ActivityAction) => void;
  start: <K extends ActivityKind>(kind: K, data: unknown) => void;
  end: (kind: ActivityKind, applyFatigue?: boolean) => void;
  complete: (journey: Journey, physical?: PhysicalDice) => void;
  party: PartyHero[];
  nameOf: (id: string) => string;
  season: CampaignState["season"];
  pondered: number;
  setMessages: (m: string[]) => void;
  onEye?: (points: number) => void;
  chambers: RollTable[];
  voice?: Props["voice"];
};

function JourneyCard({ ctx, journey }: { ctx: Ctx; journey?: Journey }) {
  const { t, pending, isLm, act, start, end, nameOf } = ctx;
  const party = ctx.party.filter((hero) => journey?.travellers.length ? journey.travellers.includes(hero.id) : !hero.character.retired && !hero.character.succumbed);
  const [form, setForm] = useState({ from: "", to: "", hexes: 6, hardHexes: 0, miles: 30, mode: "core" as NonNullable<Journey["mode"]>, region: "wild" as Region, forced: false, mounted: false, moria: "" as Journey["moria"], mounts: {} as Record<string, number> });
  const [manualHero, setManualHero] = useState("");
  const [terrain, setTerrain] = useState<"normal" | "road" | "hard">("normal");
  const [peril, setPeril] = useState(1);
  const [chamber, setChamber] = useState<string[]>([]);
  const diceInput = useRollInput({ journey, terrain, party, pondered: ctx.pondered });

  if (!journey) {
    return (
      <div className="pt-2 text-sm first:pt-0">
        <h3 className="font-display text-lg">{t("journey.title")}</h3>
        <div className="mt-1 flex flex-wrap items-end gap-2">
          <label className="flex flex-col">{t("journey.mode")}
            <SearchableSelect className={input} value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value as typeof form.mode, mounted: false })}>
              {JOURNEY_MODES.map((mode) => <option key={mode} value={mode}>{t(`journey.modes.${mode}`)}</option>)}
            </SearchableSelect>
          </label>
          <label className="flex flex-col">
            {t("journey.from")}
            <input className={input} value={form.from} maxLength={80} onChange={(e) => setForm({ ...form, from: e.target.value })} />
          </label>
          <label className="flex flex-col">
            {t("journey.to")}
            <input className={input} value={form.to} maxLength={80} onChange={(e) => setForm({ ...form, to: e.target.value })} />
          </label>
          <label className="flex flex-col">
            {t(form.mode === "hobbit" ? "journey.miles" : "journey.hexes")}
            <input
              className={`${input} w-20`}
              type="number"
              min={1}
              max={form.mode === "hobbit" ? 1980 : 99}
              value={form.mode === "hobbit" ? form.miles : form.hexes}
              onChange={(e) => setForm(form.mode === "hobbit" ? { ...form, miles: Math.max(1, Math.min(1980, Number(e.target.value) || 1)), hexes: Math.ceil(Math.max(1, Math.min(1980, Number(e.target.value) || 1)) / 20) }
                : { ...form, hexes: Math.max(1, Math.min(99, Number(e.target.value) || 1)), hardHexes: Math.min(form.hardHexes, Math.max(1, Number(e.target.value) || 1)) })}
            />
          </label>
          {form.mode !== "hobbit" && <>
          {form.mode !== "moria" && <label className="flex flex-col">{t("journey.hardHexes")}<input type="number" className={`${input} w-20`} min={0} max={form.hexes} value={form.hardHexes} onChange={(event) => setForm({ ...form, hardHexes: Math.max(0, Math.min(form.hexes, Number(event.target.value) || 0)) })} /></label>}
          <RegionSelect t={t} value={form.region} onChange={(region) => setForm({ ...form, region })} />
          <Chip selected={form.mounted} disabled={form.mode === "moria" || party.some((hero) => !form.mounts[hero.id])} onClick={() => setForm({ ...form, mounted: !form.mounted })}>
            {t("journey.mounted")}
          </Chip>
          <Chip selected={form.forced} onClick={() => setForm({ ...form, forced: !form.forced })}>
            {t("journey.forced")}
          </Chip>
          {party.map((hero) => <label key={hero.id} className="flex flex-col">{t("journey.mountFor", { name: hero.name })}
            <SearchableSelect className={input} value={form.mounts[hero.id] ?? 0} onChange={(event) => setForm({ ...form, mounted: false, mounts: { ...form.mounts, [hero.id]: Number(event.target.value) } })}>
              <option value={0}>{t("journey.noMount")}</option>{[1, 2, 3, 4].map((vigour) => <option key={vigour} value={vigour}>{t("journey.vigour", { vigour })}</option>)}
            </SearchableSelect>
          </label>)}
          </>}
          {form.mode === "moria" && <MoriaSelect t={t} value={form.moria || "upper"} onChange={(moria) => setForm({ ...form, moria: moria || "upper", region: "dark", mounted: false })} />}
          <button type="button" className={primary} disabled={pending || !party.length || (form.mode === "strider" && party.length !== 1) || (form.mode === "hobbit" && party.some((hero) => hero.character.cultureId !== "hobbits"))} onClick={() => start("journey", journeySchema.parse({ ...form, mounts: Object.fromEntries(party.map((hero) => [hero.id, form.mounts[hero.id] ?? 0])), season: ctx.season }))}>
            {t("start")}
          </button>
        </div>
      </div>
    );
  }

  const mode = journeyMode(journey);
  const hobbit = mode === "hobbit";
  const solo = mode === "strider";
  const guide = solo ? party.find((hero) => hero.id === journey.travellers[0]) : party.find((h) => h.character.journeyRole === "guide");
  const event = journey.event;
  const selectedTarget = event?.targetId || event?.result?.by;
  const target = selectedTarget && party.some((hero) => hero.id === selectedTarget) ? selectedTarget : null;
  const preview = event?.result ? eventConsequences(journey, party, target) : null;
  const memory = (role: EventRole) =>
    party.some((h) => (solo || coversRole(h.character, role)) && h.character.virtues.some((v) => v.id === "memory-of-ancient-days"));

  const underground = mode === "moria";
  const roleName = (role: EventRole) => t(`journey.roles.${underground && role === "hunter" ? "delver" : role}`);

  const rollTheEvent = () => diceInput.run(() => ({
    r: rollEvent(hobbit ? "wild" : journey.region, hobbit ? undefined : memory, undefined, hobbit ? 0 : ctx.pondered, underground, solo || hobbit),
    detail: solo ? rollSuccessDie() : undefined,
  }), async (ask) => ({
    r: await enterEvent(hobbit ? "wild" : journey.region, hobbit ? () => false : memory, ask, hobbit ? 0 : ctx.pondered, underground, solo || hobbit),
    detail: solo ? (await ask({ success: 1 })).successDice[0] : undefined,
  }), ({ r, detail }) => {
    ctx.setMessages([solo || hobbit ? t(`journey.events.${hobbit ? hobbitEvent(r.face) : r.event}`) : t("journey.eventRolled", { die: r.targetDie, role: roleName(r.role), event: t(`journey.events.${r.event}`) })]);
    setChamber([]);
    act("journey", { type: "setEvent", role: r.role, face: r.face, terrain: hobbit ? "normal" : terrain, detail });
  });

  const rollChamber = () => diceInput.run(() => ctx.chambers.map((table) => `${table.name}: ${rollTable(table).row?.name ?? "?"}`),
    async (ask) => {
      const rows = [];
      for (const table of ctx.chambers) rows.push(`${table.name}: ${(await enterTable(table, "normal", ask)).row.name}`);
      return rows;
    }, setChamber);

  const applyConsequences = () => {
    if (!event?.result || (!target && !hobbit)) return;
    diceInput.run<PhysicalDice | undefined>(() => undefined,
      (ask) => collectConsequences(ask, (physical) => journeyWound(journey, party.find((hero) => hero.id === target)?.character, physical)),
      (physical) => ctx.complete(journey, physical));
  };

  const reporter = hobbit ? (manualHero && !event?.rolls?.[manualHero] ? manualHero : journey.travellers.find((id) => !event?.rolls?.[id]) || "") : target;
  const record = (type: "march" | "eventRoll", passed: boolean, icons = 0) => act("journey", { type, passed, icons, by: type === "eventRoll" ? reporter ?? "" : guide?.id ?? "" });

  return (
    <div className="pt-2 text-sm first:pt-0">
      {diceInput.controls}{diceInput.dialog}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg">
          {t("journey.title")}: {journey.from || "?"} → {journey.to || "?"}
        </h3>
        {isLm && (
          <button type="button" className={btn} disabled={pending} onClick={() => end("journey")}>
            {t("cancel")}
          </button>
        )}
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded bg-ink/10" aria-hidden>
        <div className="h-full bg-gold" style={{ width: `${100 * (hobbit ? journey.log.length / hobbitEventCount(journey) : journey.position / journey.hexes)}%` }} />
      </div>
      <p className="mt-1">
        {hobbit ? t("journey.walkProgress", { done: journey.log.length, total: hobbitEventCount(journey), miles: journeyMiles(journey) }) : t("journey.progress", { position: journey.position, hexes: journey.hexes })} · {t(`journey.modes.${mode}`)}
        {underground && ` · ${t(`journey.moria.${journey.moria || "none"}`)}`}
        {journey.mounted && ` · ${t("journey.mounted")}`}
        {journey.forced && ` · ${t("journey.forced")}`}
        {journey.peril > 0 && ` · ${t("journey.perilLeft", { n: journey.peril })}`}
      </p>
      {!hobbit && <p className="text-ink/70">{guide ? t("journey.guide", { name: guide.name }) : t("journey.noGuide")}</p>}

      {isLm && !hobbit && journey.phase !== "arrived" && (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <RegionSelect t={t} value={journey.region} onChange={(region) => act("journey", { type: "journeySettings", patch: { region } })} />
          {underground && <MoriaSelect t={t} value={journey.moria} onChange={(moria) => act("journey", { type: "journeySettings", patch: { moria } })} />}
        </div>
      )}

      {journey.phase === "march" && (
        <div className="mt-2">
          <p>{t("journey.waitingGuide")}</p>
          {isLm && (
            <div className="mt-1 flex flex-wrap items-center gap-1">
              <span className="text-ink/70">{t("journey.recordMarch")}</span>
              <button type="button" className={btn} disabled={pending} onClick={() => record("march", false)}>
                {t("failed")}
              </button>
              {[0, 1, 2].map((icons) => (
                <button key={icons} type="button" className={btn} disabled={pending} onClick={() => record("march", true, icons)}>
                  {t("passed")}
                  {icons > 0 && ` +${icons}`}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {journey.phase === "event" && !event && isLm && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          {!hobbit && <label className="flex flex-col">
            {t("journey.terrain")}
            <SearchableSelect className={input} value={terrain} onChange={(e) => setTerrain(e.target.value as typeof terrain)}>
              {(["normal", "road", "hard"] as const).map((x) => (
                <option key={x} value={x}>
                  {t(`journey.terrains.${x}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>}
          <button type="button" className={primary} disabled={pending} onClick={rollTheEvent}>
            {t("journey.rollEvent")}
          </button>
          {!hobbit && journey.peril === 0 && (
            <>
              <SearchableSelect className={input} aria-label={t("journey.perilEvents")} value={peril} onChange={(e) => setPeril(Number(e.target.value))}>
                {[1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </SearchableSelect>
              <button type="button" className={btn} disabled={pending} onClick={() => act("journey", { type: "enterPeril", events: peril })}>
                {t("journey.perilous")}
              </button>
            </>
          )}
        </div>
      )}
      {journey.phase === "event" && !event && !isLm && <p className="mt-2">{t("journey.eventComing")}</p>}

      {event && (
        <div className="mt-2 rounded-md border border-ink/15 p-2">
          <p className="font-semibold">
            {t(`journey.events.${event.kind}`)}{!solo && !hobbit && ` · ${roleName(event.role)}`} ({journeySkill(journey) ? t(`journey.skills.${journeySkill(journey)!}`) : t("journey.noteworthy")})
            {event.terrain !== "normal" && ` · ${t(`journey.terrains.${event.terrain}`)}`}
          </p>
          <p>{solo && event.kind === "despair" ? t("journey.soloDespair") : t(`journey.eventText.${event.kind}`)}</p>
          {event.prompt && <p>{event.prompt}</p>}
          {isLm && !hobbit && !solo && (!event.result || !target) && (
            <label className="mt-1 flex flex-wrap items-center gap-2">
              {t("journey.target")}
              <SearchableSelect className={input} value={target ?? ""} disabled={pending} onChange={(change) => act("journey", { type: "eventTarget", targetId: change.target.value })}>
                <option value="" disabled>{t("journey.chooseTarget")}</option>
                {party.map((hero) => <option key={hero.id} value={hero.id}>{hero.name}</option>)}
              </SearchableSelect>
            </label>
          )}
          {event.kind === "branchingPaths" && isLm && ctx.chambers.length > 0 && (
            <div className="mt-1">
              <button type="button" className={btn} onClick={rollChamber}>
                {t("journey.rollChamber")}
              </button>
              {chamber.length > 0 && (
                <ul className="mt-1 text-ink/80" role="status">
                  {chamber.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <p className="text-ink/70">{t("journey.eventFatigue", { n: EVENT_FATIGUE[event.kind] + (hobbit && (journey.season === "autumn" || journey.season === "winter") ? 1 : 0) })}</p>
          <p className="text-ink/70">
            {t("journey.targets", {
              names: party.filter((h) => hobbit || solo || coversRole(h.character, event.role)).map((h) => h.name).join(", ") || "—",
            })}
          </p>
          {event.result ? (
            <p className={event.result.passed ? "text-green-800" : "text-blood"}>
              {t(event.result.passed ? "passed" : "failed")}
              {event.result.by && ` (${nameOf(event.result.by)})`}
            </p>
          ) : (
            isLm && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <span className="text-ink/70">{t("journey.recordEvent")}</span>
                {hobbit && <SearchableSelect className={input} value={reporter ?? ""} onChange={(change) => setManualHero(change.target.value)} aria-label={t("journey.target")}>
                  {party.filter((hero) => journey.travellers.includes(hero.id)).map((hero) => <option key={hero.id} value={hero.id} disabled={Boolean(event.rolls?.[hero.id])}>{hero.name}</option>)}
                </SearchableSelect>}
                <button type="button" className={btn} disabled={pending || !reporter || Boolean(event.rolls?.[reporter])} onClick={() => record("eventRoll", false)}>
                  {t("failed")}
                </button>
                {(hobbit ? [0, 1, 2] : [0]).map((icons) => <button key={icons} type="button" className={btn} disabled={pending || !reporter || Boolean(event.rolls?.[reporter])} onClick={() => record("eventRoll", true, icons)}>
                  {t("passed")}{icons ? ` +${icons}` : ""}
                </button>)}
              </div>
            )
          )}
          {isLm && preview && (
            <div className="mt-2">
              <p className="text-ink/70">
                {t("journey.fatigueSummary", {
                  list: party.map((h) => `${h.name} +${preview.fatigue[h.id] ?? 0}`).join(", ") || "—",
                })}
                {preview.days !== 0 && ` · ${t("journey.daysChange", { days: preview.days })}`}
                {preview.eye > 0 && ` · ${t("journey.eyeChange", { n: preview.eye })}`}
              </p>
              <button type="button" className={`${primary} mt-1`} disabled={pending || (!target && !hobbit)} onClick={applyConsequences}>
                {t("journey.applyConsequences")}
              </button>
            </div>
          )}
        </div>
      )}

      {journey.phase === "arrived" && (
        <div className="mt-2">
          <p className="font-semibold">{t("journey.arrivedDays", { days: journeyDays(journey) })}</p>
          <p className="text-ink/70">
            {t("journey.fatigueSummary", {
              list: party.map((h) => `${h.name} +${Math.max(0, finalJourneyFatigue(journey, h) - (journey.mounts[h.id] ?? 0))}`).join(", ") || "—",
            })}
          </p>
          <p className="text-xs text-ink/60">{t(hobbit ? "journey.walkArrived" : "journey.arrivalHelp")}</p>
          {isLm && (
            <button type="button" className={`${primary} mt-1`} disabled={pending} onClick={() => end("journey", true)}>
              {t("journey.endJourney")}
            </button>
          )}
        </div>
      )}

      {journey.log.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-ink/70">{t("journey.log")}</summary>
          <ul className="mt-1">
            {journey.log.map((l, i) => (
              <li key={i}>
                {t("journey.hex", { n: l.position })}: {t(`journey.events.${l.kind}`)}
                {l.passed !== null && ` · ${t(l.passed ? "passed" : "failed")}`}
                {l.by && ` (${nameOf(l.by)})`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function MoriaSelect({ t, value, onChange }: { t: Ctx["t"]; value: Journey["moria"]; onChange: (v: Journey["moria"]) => void }) {
  return (
    <label className="flex flex-col">
      {t("journey.underground")}
      <SearchableSelect className={input} value={value} onChange={(e) => onChange(e.target.value as Journey["moria"])}>
        {(["", "upper", "deep"] as const).map((m) => (
          <option key={m} value={m}>
            {t(`journey.moria.${m || "none"}`)}
          </option>
        ))}
      </SearchableSelect>
    </label>
  );
}

function RegionSelect({ t, value, onChange }: { t: Ctx["t"]; value: Region; onChange: (r: Region) => void }) {
  return (
    <label className="flex flex-col">
      {t("journey.region")}
      <SearchableSelect className={input} value={value} onChange={(e) => onChange(e.target.value as Region)}>
        {REGIONS.map((r) => (
          <option key={r} value={r}>
            {t(`journey.regions.${r}`)}
          </option>
        ))}
      </SearchableSelect>
    </label>
  );
}

function Adjust({ ctx, kind }: { ctx: Ctx; kind: "council" | "endeavour" }) {
  const { t, pending, act } = ctx;
  const adj = (successes: number, attempts: number) => act(kind, { type: "adjust", successes, attempts });
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1">
      <span className="text-ink/70">{t("adjust")}</span>
      <button type="button" className={btn} disabled={pending} onClick={() => adj(1, 0)}>
        {t("successPlus")}
      </button>
      <button type="button" className={btn} disabled={pending} onClick={() => adj(-1, 0)}>
        {t("successMinus")}
      </button>
      <button type="button" className={btn} disabled={pending} onClick={() => adj(0, 1)}>
        {t("attemptPlus")}
      </button>
      <button type="button" className={btn} disabled={pending} onClick={() => adj(0, -1)}>
        {t("attemptMinus")}
      </button>
    </div>
  );
}

function CouncilCard({ ctx, council }: { ctx: Ctx; council?: Council }) {
  const { t, pending, isLm, act, start, end, party, nameOf } = ctx;
  const [form, setForm] = useState({ goal: "", resistance: 3 as 3 | 6 | 9, attitude: "open" as Council["attitude"], dwarves: false, stars: false });

  if (!council) {
    // Friendly and Familiar: each such hero raises the number of rolls by 1 (p. 88).
    const familiar = party.filter((h) => h.character.virtues.some((v) => v.id === "friendly-and-familiar")).length;
    // Beauty of the Stars (Rivendell p. 12): a spokesperson with it raises the time limit by 1.
    const starsHero = party.some((h) => h.character.virtues.some((v) => v.id === "beauty-of-the-stars"));
    const { stars, ...settings } = form;
    const extraTime = familiar + (starsHero && stars ? 1 : 0);
    return (
      <div className="pt-2 text-sm first:pt-0">
        <h3 className="font-display text-lg">{t("council.title")}</h3>
        <div className="mt-1 flex flex-wrap items-end gap-2">
          <label className="flex flex-col">
            {t("goal")}
            <input className={input} value={form.goal} maxLength={80} onChange={(e) => setForm({ ...form, goal: e.target.value })} />
          </label>
          <label className="flex flex-col">
            {t("resistance")}
            <SearchableSelect className={input} value={form.resistance} onChange={(e) => setForm({ ...form, resistance: Number(e.target.value) as 3 | 6 | 9 })}>
              {RESISTANCES.map((r) => (
                <option key={r} value={r}>
                  {t(`council.requests.${r}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <label className="flex flex-col">
            {t("council.attitude")}
            <SearchableSelect className={input} value={form.attitude} onChange={(e) => setForm({ ...form, attitude: e.target.value as Council["attitude"] })}>
              {(["reluctant", "open", "friendly"] as const).map((a) => (
                <option key={a} value={a}>
                  {t(`council.attitudes.${a}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <Chip selected={form.dwarves} onClick={() => setForm({ ...form, dwarves: !form.dwarves })}>
            {t("council.dwarves")}
          </Chip>
          {starsHero && (
            <Chip selected={stars} onClick={() => setForm({ ...form, stars: !stars })}>
              {t("council.beautyOfTheStars")}
            </Chip>
          )}
          <button type="button" className={primary} disabled={pending} onClick={() => start("council", councilSchema.parse({ ...settings, extraTime }))}>
            {t("start")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-2 text-sm first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg">
          {t("council.title")}
          {council.goal && `: ${council.goal}`}
        </h3>
        {isLm && (
          <button type="button" className={btn} disabled={pending} onClick={() => end("council")}>
            {t("end")}
          </button>
        )}
      </div>
      <p>
        {t(`council.requests.${council.resistance}`)} · {t(`council.attitudes.${council.attitude}`)}
        {council.extraTime > 0 && ` · ${t("council.extraTime", { n: council.extraTime })}`}
      </p>
      {council.introduction ? (
        <>
          <p>
            {t("council.introduction")}: {t(council.introduction.passed ? "passed" : "failed")}
            {council.introduction.by && ` (${nameOf(council.introduction.by)})`}
          </p>
          <p className="font-semibold">
            {t("council.progress", { successes: council.successes, resistance: council.resistance, attempts: council.attempts, limit: council.timeLimit })}
          </p>
        </>
      ) : (
        <p>{t("council.needsIntroduction")}</p>
      )}
      {council.outcome && <p className="font-semibold text-blood">{t(`council.outcomes.${council.outcome}`)}</p>}
      {isLm && (
        <>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <SearchableSelect
              className={input}
              aria-label={t("council.attitude")}
              value={council.attitude}
              onChange={(e) => act("council", { type: "councilSettings", patch: { attitude: e.target.value as Council["attitude"] } })}
            >
              {(["reluctant", "open", "friendly"] as const).map((a) => (
                <option key={a} value={a}>
                  {t(`council.attitudes.${a}`)}
                </option>
              ))}
            </SearchableSelect>
            <Chip selected={council.dwarves} onClick={() => act("council", { type: "councilSettings", patch: { dwarves: !council.dwarves } })}>
              {t("council.dwarves")}
            </Chip>
          </div>
          {council.introduction && <Adjust ctx={ctx} kind="council" />}
          {council.introduction && ctx.voice && (
            <button
              type="button"
              className={`${btn} mt-1`}
              disabled={pending || ctx.voice.pool < 1}
              onClick={() => {
                ctx.voice!.spend();
                act("council", { type: "adjust", successes: 1, attempts: 0 });
              }}
            >
              {t("council.voiceOfWisdom", { pool: ctx.voice.pool })}
            </button>
          )}
        </>
      )}
    </div>
  );
}

function EndeavourCard({ ctx, endeavour }: { ctx: Ctx; endeavour?: Endeavour }) {
  const { t, pending, isLm, start, end } = ctx;
  const [form, setForm] = useState({
    goal: "",
    resistance: 3 as 3 | 6 | 9,
    time: "none" as EndeavourTime,
    risk: "standard" as Endeavour["risk"],
  });

  if (!endeavour) {
    return (
      <div className="pt-2 text-sm first:pt-0">
        <h3 className="font-display text-lg">{t("endeavour.title")}</h3>
        <div className="mt-1 flex flex-wrap items-end gap-2">
          <label className="flex flex-col">
            {t("goal")}
            <input className={input} value={form.goal} maxLength={80} onChange={(e) => setForm({ ...form, goal: e.target.value })} />
          </label>
          <label className="flex flex-col">
            {t("resistance")}
            <SearchableSelect className={input} value={form.resistance} onChange={(e) => setForm({ ...form, resistance: Number(e.target.value) as 3 | 6 | 9 })}>
              {RESISTANCES.map((r) => (
                <option key={r} value={r}>
                  {t(`endeavour.resistances.${r}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <label className="flex flex-col">
            {t("endeavour.time")}
            <SearchableSelect className={input} value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value as typeof form.time })}>
              {ENDEAVOUR_TIMES.map((x) => (
                <option key={x} value={x}>
                  {t(`endeavour.times.${x}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <label className="flex flex-col">
            {t("endeavour.risk")}
            <SearchableSelect className={input} value={form.risk} onChange={(e) => setForm({ ...form, risk: e.target.value as Endeavour["risk"] })}>
              {(["standard", "hazardous", "foolish"] as const).map((x) => (
                <option key={x} value={x}>
                  {t(`endeavour.risks.${x}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <button
            type="button"
            className={primary}
            disabled={pending}
            onClick={() =>
              start(
                "endeavour",
                endeavourSchema.parse({ goal: form.goal, resistance: form.resistance, risk: form.risk, timeLimit: endeavourTimeLimit(form.time) }),
              )
            }
          >
            {t("start")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-2 text-sm first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-display text-lg">
          {t("endeavour.title")}
          {endeavour.goal && `: ${endeavour.goal}`}
        </h3>
        {isLm && (
          <button type="button" className={btn} disabled={pending} onClick={() => end("endeavour")}>
            {t("end")}
          </button>
        )}
      </div>
      <p>
        {t(`endeavour.resistances.${endeavour.resistance}`)} · {t(`endeavour.risks.${endeavour.risk}`)}
      </p>
      <p className="text-xs text-ink/60">{t(`endeavour.riskText.${endeavour.risk}`)}</p>
      <p className="font-semibold">
        {t("endeavour.progress", { successes: endeavour.successes, resistance: endeavour.resistance, attempts: endeavour.attempts })}
        {endeavour.timeLimit !== null && ` / ${endeavour.timeLimit}`}
      </p>
      {endeavour.outcome && <p className="font-semibold text-blood">{t(`endeavour.outcomes.${endeavour.outcome}`)}</p>}
      {isLm && <Adjust ctx={ctx} kind="endeavour" />}
    </div>
  );
}
