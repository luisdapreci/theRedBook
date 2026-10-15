"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmForm } from "@/components/ui/confirmation";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent, RollTable, Saruman } from "@/content/schemas";
import { createClient } from "@/lib/supabase/client";
import { campaignStateSchema, SEASONS, type CampaignRole, type CampaignState } from "@/lib/campaign";
import type { RollLogRow } from "@/lib/roll-log";
import { localName } from "@/lib/localize";
import { useServerState } from "@/lib/use-server-state";
import { characterSchema, deriveStats, resolveArmour, type Character } from "@/rules/character";
import { deleteCampaign, leaveCampaign, setMyCharacter, updateCampaignState } from "@/app/campaigns/actions";
import { encounterSchema, type Encounter } from "@/rules/combat";
import { activityDataSchema, ACTIVITY_KINDS, type ActivityData, type ActivityKind } from "@/rules/activities";
import { RollFeed } from "./roll-feed";
import { CombatTracker } from "./combat-tracker";
import { ActivitiesPanel } from "./activities-panel";
import { FellowshipPanel } from "./fellowship-panel";
import { CompanyPanel } from "./company-panel";
import { EyePanel } from "./eye-panel";
import { SarumanPanel } from "./saruman-panel";

export type HubMember = {
  userId: string;
  role: CampaignRole;
  displayName: string;
  characterId: string | null;
  character: Character | null;
};

type Props = {
  campaign: { id: string; name: string; joinCode: string; isOwner: boolean; state: CampaignState };
  me: { userId: string; displayName: string; role: CampaignRole; characterId: string | null };
  members: HubMember[];
  initialRolls: RollLogRow[];
  myCharacters: { id: string; name: string }[];
  content: CoreContent;
  /** Revelation and chamber tables from the books (Loremaster only). */
  rollTables?: RollTable[];
  /** Saruman's Shadow track (Loremaster only). */
  saruman?: Saruman | null;
  initialEncounter?: Encounter | null;
  initialActivities?: Partial<ActivityData>;
};

const EMPTY_ACTIVITIES: Partial<ActivityData> = {};

export function CampaignHub({ campaign, me, members, initialRolls, myCharacters, content, rollTables = [], saruman = null, initialEncounter = null, initialActivities = EMPTY_ACTIVITIES }: Props) {
  const t = useTranslations("campaigns");
  const tc = useTranslations("characters");
  const locale = useLocale();
  const router = useRouter();
  const isLm = me.role === "loremaster";

  const [state, setState] = useServerState(campaign.state);
  const initialCharacters = useMemo(() => new Map(members.flatMap((m) => (m.character && m.characterId ? [[m.characterId, m.character] as const] : []))), [members]);
  const [characters, setCharacters] = useServerState(initialCharacters);
  const [rolls, setRolls] = useServerState(initialRolls);
  const [encounter, setEncounter] = useServerState<Encounter | null>(initialEncounter);
  const [activities, setActivities] = useServerState<Partial<ActivityData>>(initialActivities);
  const [saveError, setSaveError] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [, startTransition] = useTransition();
  const stateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingState = useRef<Partial<CampaignState>>({});

  const characterIdKey = members.flatMap((m) => m.characterId ? [m.characterId] : []).sort().join(",");

  useEffect(() => {
    const characterIds = new Set(characterIdKey.split(","));
    const supabase = createClient();
    const channel = supabase.channel(`campaign:${campaign.id}`, { config: { presence: { key: me.userId } } });
    channel
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "roll_log", filter: `campaign_id=eq.${campaign.id}` }, (payload) =>
        setRolls((r) => [payload.new as RollLogRow, ...r].slice(0, 50)),
      )
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "roll_log" }, () => router.refresh())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "campaigns", filter: `id=eq.${campaign.id}` }, (payload) =>
        setState(campaignStateSchema.parse((payload.new as { state: unknown }).state ?? {})),
      )
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "characters" }, (payload) => {
        const row = payload.new as { id: string; data: unknown };
        if (!characterIds.has(row.id)) return;
        const parsed = characterSchema.safeParse(row.data);
        if (parsed.success) setCharacters((m) => new Map(m).set(row.id, parsed.data));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_members", filter: `campaign_id=eq.${campaign.id}` }, () =>
        router.refresh(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "encounters" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const old = payload.old as { campaign_id?: string };
          if (!old.campaign_id || old.campaign_id === campaign.id) setEncounter(null);
          return;
        }
        const row = payload.new as { campaign_id: string; data: unknown };
        if (row.campaign_id !== campaign.id) return;
        const parsed = encounterSchema.safeParse(row.data);
        if (parsed.success) setEncounter(parsed.data);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "activities" }, (payload) => {
        if (payload.eventType === "DELETE") {
          const old = payload.old as { campaign_id?: string; kind?: ActivityKind };
          if (old.kind && (!old.campaign_id || old.campaign_id === campaign.id))
            setActivities((a) => {
              const next = { ...a };
              delete next[old.kind!];
              return next;
            });
          return;
        }
        const row = payload.new as { campaign_id: string; kind: string; data: unknown };
        if (row.campaign_id !== campaign.id || !(ACTIVITY_KINDS as readonly string[]).includes(row.kind)) return;
        const kind = row.kind as ActivityKind;
        const parsed = activityDataSchema[kind].safeParse(row.data);
        if (parsed.success) setActivities((a) => ({ ...a, [kind]: parsed.data }));
      })
      .on("presence", { event: "sync" }, () => setOnline(new Set(Object.keys(channel.presenceState()))))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setSyncError(false);
          void channel.track({ name: me.displayName });
          router.refresh();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          setSyncError(true);
        }
      });
    const refresh = () => router.refresh();
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("pageshow", refresh);
    window.addEventListener("popstate", refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("popstate", refresh);
      document.removeEventListener("visibilitychange", visible);
      void supabase.removeChannel(channel);
    };
  }, [campaign.id, characterIdKey, me.displayName, me.userId, router, setActivities, setCharacters, setEncounter, setRolls, setState]);

  const savePending = () => {
    const toSave = pendingState.current;
    pendingState.current = {};
    startTransition(async () => {
      try {
        const result = await updateCampaignState(campaign.id, toSave);
        if (!result.ok) pendingState.current = { ...toSave, ...pendingState.current };
        setSaveError(!result.ok);
      } catch (error) {
        console.error("Campaign state save failed:", error);
        pendingState.current = { ...toSave, ...pendingState.current };
        setSaveError(true);
      }
    });
  };

  const patchState = (patch: Partial<CampaignState>) => {
    setState((s) => ({ ...s, ...patch }));
    pendingState.current = { ...pendingState.current, ...patch };
    if (stateTimer.current) clearTimeout(stateTimer.current);
    stateTimer.current = setTimeout(savePending, 500);
  };

  const nameFor = (row: RollLogRow) => {
    const character = row.character_id ? characters.get(row.character_id) : undefined;
    return character?.name ?? members.find((m) => m.userId === row.user_id)?.displayName ?? "?";
  };

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl text-blood">{campaign.name}</h1>
          <p className="text-sm text-ink/70">{t(`roles.${me.role}`)}</p>
        </div>
        {isLm && (
          <p className="rounded-md border border-gold/50 bg-parchment-light px-3 py-1 text-sm">
            {t("joinCode")}: <strong className="font-mono tracking-widest">{campaign.joinCode}</strong>
          </p>
        )}
      </header>
      {(saveError || syncError) && <p role="alert" className="text-sm text-blood">
        {t(syncError ? "syncFailed" : "saveFailed")}{" "}
        <button type="button" className="underline" onClick={saveError ? savePending : () => router.refresh()}>{tc("retrySave")}</button>
      </p>}

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Counter
          label={t("fellowship")}
          value={state.fellowship}
          suffix={`/ ${state.fellowshipMax}`}
          editable={isLm}
          max={state.fellowshipMax}
          onChange={(v) => patchState({ fellowship: Math.max(0, Math.min(v, state.fellowshipMax)) })}
        />
        {isLm && <Counter label={t("fellowshipMax")} value={state.fellowshipMax} editable onChange={(v) => patchState({ fellowshipMax: Math.max(0, v) })} />}
        {isLm && <Counter label={t("eyeAwareness")} value={state.eyeAwareness} editable onChange={(v) => patchState({ eyeAwareness: Math.max(0, v) })} />}
        <div className="rounded-lg border border-gold/50 bg-parchment-light p-2 text-center">
          <div className="text-xs uppercase tracking-wide text-ink/60">{t("when")}</div>
          {isLm ? (
            <div className="mt-1 flex justify-center gap-1">
              <SearchableSelect
                aria-label={t("season")}
                value={state.season}
                onChange={(e) => patchState({ season: e.target.value as CampaignState["season"] })}
                className="rounded border border-ink/30 bg-transparent px-1"
              >
                {SEASONS.map((s) => (
                  <option key={s} value={s}>
                    {t(`seasons.${s}`)}
                  </option>
                ))}
              </SearchableSelect>
              <input
                aria-label={t("year")}
                inputMode="numeric"
                value={state.year}
                onChange={(e) => {
                  const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
                  if (Number.isFinite(n)) patchState({ year: Math.min(n, 9999) });
                }}
                className="w-16 rounded border border-ink/30 bg-transparent px-1 text-center"
              />
            </div>
          ) : (
            <div className="font-display text-lg">
              {t(`seasons.${state.season}`)} {state.year}
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <FellowshipPanel
          campaignId={campaign.id}
          isLm={isLm}
          state={state}
          patchState={patchState}
          onState={setState}
          party={members.flatMap((m) => {
            const character = m.characterId ? characters.get(m.characterId) : undefined;
            return character && m.characterId ? [{ id: m.characterId, name: character.name, character }] : [];
          })}
          content={content}
        />

        {isLm && (
          <EyePanel
            state={state}
            patchState={patchState}
            party={members.flatMap((m) => {
              const character = m.characterId ? characters.get(m.characterId) : undefined;
              return character && m.characterId ? [{ id: m.characterId, name: character.name, character }] : [];
            })}
            content={content}
            revelationTables={rollTables.filter((r) => r.use === "revelation")}
          />
        )}

        {isLm && saruman && <SarumanPanel state={state} patchState={patchState} saruman={saruman} />}
      </div>

      <ActivitiesPanel
        campaignId={campaign.id}
        isLm={isLm}
        activities={activities}
        onChange={(kind, data) =>
          setActivities((a) => {
            const next = { ...a };
            if (data) Object.assign(next, { [kind]: data });
            else delete next[kind];
            return next;
          })
        }
        party={members.flatMap((m) => {
          const character = m.characterId ? characters.get(m.characterId) : undefined;
          return character && m.characterId
            ? [{ id: m.characterId, name: character.name, character, armourType: resolveArmour(content, character, "armour")?.def.type ?? null }]
            : [];
        })}
        season={state.season}
        pondered={Number(state.pondered) + Number(state.counselled)}
        onEye={isLm ? (n) => patchState({ eyeAwareness: Math.min(99, state.eyeAwareness + n) }) : undefined}
        chambers={rollTables.filter((r) => r.use === "chamber")}
        voice={
          isLm && content.patrons.some((p) => p.advantage === "voiceOfWisdom" && state.patrons.includes(p.id))
            ? { pool: state.fellowship, spend: () => patchState({ fellowship: Math.max(0, state.fellowship - 1) }) }
            : undefined
        }
      />

      <CombatTracker
        state={state}
        campaignId={campaign.id}
        isLm={isLm}
        encounter={encounter}
        onEncounter={setEncounter}
        party={members.flatMap((m) => {
          const character = m.characterId ? characters.get(m.characterId) : undefined;
          return character && m.characterId ? [{ id: m.characterId, name: character.name, character }] : [];
        })}
        content={content}
        oaths={
          isLm && content.patrons.some((p) => p.advantage === "illFavouredProtection" && state.patrons.includes(p.id))
            ? { pool: state.fellowship, spend: () => patchState({ fellowship: Math.max(0, state.fellowship - 1) }) }
            : undefined
        }
      />

      <section>
        <h2 className="mb-2 font-display text-xl">{t("company")}</h2>
        {isLm && (
          <div className="mb-3">
            <CompanyPanel
              campaignId={campaign.id}
              party={members.flatMap((m) => {
                const character = m.characterId ? characters.get(m.characterId) : undefined;
                return character && m.characterId ? [{ id: m.characterId, name: character.name, character }] : [];
              })}
              content={content}
            />
          </div>
        )}
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {members.map((m) => {
            const character = m.characterId ? characters.get(m.characterId) : undefined;
            const d = character ? deriveStats(content, character) : null;
            const culture = character ? content.cultures.find((c) => c.id === character.cultureId) : undefined;
            return (
              <li key={m.userId} className="rounded-lg border border-gold/50 bg-parchment-light p-3 shadow-sm">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex items-center gap-1.5">
                    <span
                      className={`inline-block h-2.5 w-2.5 rounded-full ${online.has(m.userId) ? "bg-green-600" : "bg-ink/20"}`}
                      title={online.has(m.userId) ? t("online") : t("offline")}
                    />
                    {m.displayName}
                  </span>
                  <span className="text-xs text-ink/60">{t(`roles.${m.role}`)}</span>
                </div>
                {character && d ? (
                  <Link href={`/characters/${m.characterId}`} className="mt-1 block hover:text-blood">
                    <div className="font-display text-lg text-blood">{character.name}</div>
                    <div className="text-xs text-ink/60">{culture && localName(culture, locale)}</div>
                    <div className="mt-2 grid grid-cols-3 gap-1 text-center text-sm">
                      <Mini label={tc("endurance")} value={`${character.state.endurance}/${d.maxEndurance}`} />
                      <Mini label={tc("hope")} value={`${character.state.hope}/${d.maxHope}`} />
                      <Mini label={tc("shadow")} value={`${character.state.shadow + character.state.shadowScars}`} />
                      <Mini label={tc("parry")} value={`${d.parry}${d.shieldParry ? `+${d.shieldParry}` : ""}`} />
                      <Mini label={tc("load")} value={`${d.load + character.state.fatigue}`} />
                      <Mini label={tc("protection")} value={`${d.protection}d`} />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1 text-xs">
                      {character.state.stance && <Badge>{tc(`stance.${character.state.stance}`)}</Badge>}
                      {d.weary && <Badge>{tc("weary")}</Badge>}
                      {d.miserable && <Badge>{tc("miserable")}</Badge>}
                      {character.state.wounded && <Badge>{tc("wounded")}</Badge>}
                      {character.state.dying && <Badge>{tc("dying")}</Badge>}
                      {character.state.pending.length > 0 && <Badge>{tc("pendingTests", { count: character.state.pending.length })}</Badge>}
                    </div>
                  </Link>
                ) : (
                  <p className="mt-1 text-sm italic text-ink/60">{t("noCharacter")}</p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm">
          {t("myCharacter")}
          <SearchableSelect
            className="h-10 rounded-md border border-ink/30 bg-white/70 px-2"
            defaultValue={me.characterId ?? ""}
            onChange={(e) =>
              startTransition(async () => {
                await setMyCharacter(campaign.id, e.target.value || null);
                router.refresh();
              })
            }
          >
            <option value="">{t("none")}</option>
            {myCharacters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </SearchableSelect>
        </label>
        {myCharacters.length === 0 && (
          <Link href="/characters/new" className="text-sm underline">
            {tc("new")}
          </Link>
        )}
      </section>

      <section>
        <h2 className="mb-2 font-display text-xl">{t("rollLog")}</h2>
        <RollFeed rolls={rolls} nameFor={nameFor} />
      </section>

      <ConfirmForm
        action={() => (campaign.isOwner ? deleteCampaign(campaign.id) : leaveCampaign(campaign.id))}
        message={campaign.isOwner ? t("confirmDelete", { name: campaign.name }) : t("confirmLeave", { name: campaign.name })}
        className="border-t border-ink/10 pt-4"
      >
        <button type="submit" className="text-sm text-blood underline">
          {campaign.isOwner ? t("delete") : t("leave")}
        </button>
      </ConfirmForm>
    </div>
  );
}

function Counter({
  label,
  value,
  suffix,
  editable,
  max = 99,
  onChange,
}: {
  label: string;
  value: number;
  suffix?: string;
  editable: boolean;
  max?: number;
  onChange: (v: number) => void;
}) {
  const btn = "h-9 w-9 rounded-md border border-ink/30 text-lg disabled:opacity-25";
  return (
    <div className="rounded-lg border border-gold/50 bg-parchment-light p-2 text-center">
      <div className="text-xs uppercase tracking-wide text-ink/60">{label}</div>
      <div className="font-display text-2xl">
        {value}
        {suffix && <span className="text-sm text-ink/50"> {suffix}</span>}
      </div>
      {editable && (
        <div className="mt-1 flex justify-center gap-2">
          <button type="button" className={btn} disabled={value <= 0} onClick={() => onChange(value - 1)} aria-label={`− ${label}`}>
            −
          </button>
          <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`+ ${label}`}>
            +
          </button>
        </div>
      )}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide text-ink/50">{label}</div>
      <div className="font-display">{value}</div>
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-blood px-2 py-0.5 font-semibold text-parchment">{children}</span>;
}
