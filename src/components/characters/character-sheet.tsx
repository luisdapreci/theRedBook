"use client";

import { ConfirmForm } from "@/components/ui/confirmation";

import { SupportPanel } from "./support-panel";
import { commitSupportedSkill } from "@/app/campaigns/support-actions";

import { useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, SKILLS_BY_ATTRIBUTE, type SkillId } from "@/rules/constants";
import { deriveStats, type Character } from "@/rules/character";
import { EYE } from "@/rules/dice";
import { MORIA_FLAW_PREFIX, type Operation } from "@/rules/operations";
import { localName, localText } from "@/lib/localize";
import { awardPoints, deleteCharacter, runCharacterOperation, updateCharacterState, type OperationEvent } from "@/app/characters/actions";
import { createClient } from "@/lib/supabase/client";
import { postNote, postRoll } from "@/lib/roll-log";
import { AdvancementPanel } from "./advancement-panel";
import { RollDialog, type RollIntent } from "./roll-dialog";
import { DetailsPanel, RecoveryPanel, ShadowPanel, WoundsPanel } from "./sheet-panels";
import { CombatPanel } from "./combat-panel";
import { useCampaignEncounter } from "./use-encounter";
import { commitHeroAttack, commitHeroProtection, commitHeroTask, runEncounterAction } from "@/app/campaigns/encounter-actions";
import { runActivityAction } from "@/app/campaigns/activity-actions";
import { raiseEyeAwareness, spendFellowship } from "@/app/campaigns/fellowship-actions";
import { enterWound, rollWoundSeverity, type EncounterAction } from "@/rules/combat";
import { useRollInput } from "@/components/dice/roll-input";
import type { RollMode } from "@/lib/use-roll-mode";
import type { ActivityKind } from "@/rules/activities";
import { LIMITED_VIRTUES, virtueUsesLeft, type LimitedVirtue } from "@/rules/virtues";
import { ActivityPanel } from "./activity-panel";
import type { ActivityStep } from "./roll-dialog";
import { GearPanel } from "./gear-panel";
import { HeirPanel, TreasurePanel } from "./treasure-panel";
import { StriderPanel } from "./strider-panel";
import { useServerState } from "@/lib/use-server-state";
import { AttributeDiamond } from "./attribute-diamond";
import { FavouredMark } from "@/components/ui/favoured-mark";
import { SheetBanner, ThornRule } from "@/components/ornaments";
import { RankPips } from "@/components/ui/rank-pips";
import { ExportCharacterButton } from "./export-character-button";

type State = Character["state"];

// The stat printed in each attribute's lower diamond on the official sheet.
const SHEET_DERIVED = { strength: "maxEndurance", heart: "maxHope", wits: "parry" } as const;

export function CharacterSheet({
  id,
  initial,
  content,
  campaignIds = [],
}: {
  id: string;
  initial: Character;
  content: CoreContent;
  campaignIds?: string[];
}) {
  const t = useTranslations();
  const ts = useTranslations("sheet");
  const locale = useLocale();
  const [character, setCharacter] = useServerState(initial);
  const [intent, setIntent] = useState<RollIntent | null>(null);
  const [events, setEvents] = useState<OperationEvent[]>([]);
  const [saveError, setSaveError] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastChange, setLastChange] = useState<{ field: TrackerField; label: string; from: number } | null>(null);
  const [busy, startOperation] = useTransition();
  const [, startSaving] = useTransition();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<State>>({});

  const d = deriveStats(content, character);
  const { active, setActive, activities, setActivities, campaign, setCampaign, party, supportOffers, setSupportOffers } = useCampaignEncounter(campaignIds);
  const inCombat = Boolean(active && !active.encounter.escaped.includes(id));
  const patrons = campaign ? campaign.state.patrons.flatMap((p) => content.patrons.filter((x) => x.id === p)) : [];
  const spellSkills = new Set(character.virtues.filter((v) => v.id === "broken-spells").flatMap((v) => v.skills ?? []));
  const culture = content.cultures.find((c) => c.id === character.cultureId)!;
  const calling = content.callings.find((c) => c.id === character.callingId);
  const backstory = content.lifepaths.backstories.find((b) => b.id === character.backstory);
  const majorEvent = content.lifepaths.majorEvents.find((e) => e.id === character.majorEvent?.id);

  const flushPending = async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const toSave = pending.current;
    pending.current = {};
    if (Object.keys(toSave).length) await updateCharacterState(id, toSave);
  };

  const savePending = () => {
    const toSave = pending.current;
    pending.current = {};
    startSaving(async () => {
      const res = await updateCharacterState(id, toSave);
      // Keep the failed patch so Retry (or the next change) resends it.
      if (!res.ok) pending.current = { ...toSave, ...pending.current };
      setSaveError(!res.ok);
      setSaveState(res.ok ? "saved" : "error");
    });
  };

  const patchState = (patch: Partial<State>) => {
    setCharacter((c) => ({ ...c, state: { ...c.state, ...patch } }));
    pending.current = { ...pending.current, ...patch };
    setSaveState("saving");
    if (saveTimer.current) clearTimeout(saveTimer.current);
    // Debounced so rapid +/- taps become one write.
    saveTimer.current = setTimeout(savePending, 600);
  };

  const changeTracker = (field: TrackerField, label: string, value: number) => {
    // Consecutive taps on one tracker undo as a single change.
    setLastChange((l) => (l?.field === field ? l : { field, label, from: character.state[field] }));
    patchState({ [field]: value });
  };

  const undoTracker = () => {
    if (!lastChange) return;
    patchState({ [lastChange.field]: lastChange.from });
    setLastChange(null);
  };

  // p. 170: outside combat, an Eye on a roll or Shadow gained raises the Company's Eye Awareness.
  const raiseEye = (points: number) => {
    if (points <= 0 || inCombat || character.striderMode || !campaign?.state.eyeTracking) return;
    for (const campaignId of campaignIds) void raiseEyeAwareness(campaignId, Math.min(points, 10));
  };

  const run = (op: Operation) =>
    startOperation(async () => {
      await flushPending();
      const res = await runCharacterOperation(id, op);
      setSaveError(!res.ok && !res.error);
      if (res.character) {
        setCharacter(res.character);
        setLastChange(null);
      }
      setEvents(res.error ? [{ code: `error.${res.error}` }] : (res.events ?? []));
      raiseEye((res.events ?? []).reduce((n, e) => n + (e.code === "shadowGained" ? Number(e.params?.points ?? 0) : 0), 0));
    });

  const onEncounter = (action: EncounterAction) => {
    if (!active) return;
    const campaignId = active.campaignId;
    startOperation(async () => {
      const res = await runEncounterAction(campaignId, action);
      if (res.encounter) setActive({ campaignId, encounter: res.encounter });
      setEvents(res.error ? [{ code: `error.${res.error}` }] : (res.events ?? []).map((e) => ({ code: `encounter.${e.code}`, params: e.params })));
    });
  };

  const onActivity = (step: ActivityStep, r: { passed: boolean; icons: number }) => {
    if (!activities) return;
    const campaignId = activities.campaignId;
    const [kind, type]: [ActivityKind, "march" | "eventRoll" | "councilRoll" | "endeavourRoll"] =
      step === "march" ? ["journey", "march"] : step === "event" ? ["journey", "eventRoll"] : step === "council" ? ["council", "councilRoll"] : ["endeavour", "endeavourRoll"];
    startOperation(async () => {
      const res = await runActivityAction(campaignId, kind, { type, passed: r.passed, icons: r.icons, by: id });
      if (res.data) setActivities((a) => (a && a.campaignId === campaignId ? { campaignId, data: { ...a.data, [kind]: res.data } } : a));
      setEvents(res.error ? [{ code: `activity.${res.error}` }] : (res.events ?? []).map((code) => ({ code: `activity.${code}` })));
    });
  };

  const woundInput = useRollInput(character);
  const takeWound = (mode?: RollMode) => {
    // Tough as Old Tree-roots: roll two Feat dice for severity and keep the better (p. 86).
    const tough = character.virtues.some((v) => v.id === "tough-as-old-tree-roots");
    woundInput.run(() => rollWoundSeverity(tough), async (ask) => (await enterWound(ask, tough)).severity, (severity) => run({ type: "wound", severity }), mode);
  };

  const award = (skill: number, adventure: number) =>
    startOperation(async () => {
      await flushPending();
      const res = await awardPoints(id, { skill, adventure });
      setSaveError(!res.ok);
      if (res.character) {
        setCharacter(res.character);
        setLastChange(null);
      }
      setEvents([{ code: "pointsAwarded", params: { skill, adventure } }]);
    });

  const openSkill = (skill: SkillId) =>
    setIntent({ request: { kind: "skill", skill }, purpose: { kind: "plain" }, label: t(`terms.skills.${skill}`) });

  return (
    <div className="flex flex-col gap-4">
      {woundInput.dialog}
      <header className="flex flex-col gap-2">
        <SheetBanner cultureId={character.cultureId}>
          <h1
            className={`truncate font-display text-blood ${character.name.length > 20 ? "text-base sm:text-2xl" : "text-xl sm:text-3xl"}`}
            title={character.name}
          >
            {character.name}
          </h1>
        </SheetBanner>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-ink/70">
            {localName(culture, locale)}
            {calling && ` · ${localName(calling, locale)}`}
            {character.age && ` · ${t("characters.ageValue", { age: character.age })}`}
          </p>
          <div className="flex flex-wrap items-center gap-1 text-xs">
            <span aria-live="polite" className="mr-1 text-ink/60">
              {saveState === "saving" && t("characters.saving")}
              {saveState === "saved" && t("characters.saved")}
              {saveState === "error" && (
                <button type="button" onClick={savePending} className="rounded border border-blood px-2 py-1 font-semibold text-blood">
                  {t("characters.retrySave")}
                </button>
              )}
            </span>
            {d.weary && <Badge>{t("characters.weary")}</Badge>}
            {d.miserable && <Badge>{t("characters.miserable")}</Badge>}
            {d.illFavoured && <Badge>{ts("illFavoured")}</Badge>}
            {character.state.wounded && (
              <Badge>
                {t("characters.wounded")}
                {character.state.injuryDays > 0 && ` (${character.state.injuryDays}d)`}
              </Badge>
            )}
            {character.state.dying && <Badge>{ts("dying")}</Badge>}
            {!character.state.dying && (character.state.endurance === 0 || character.state.conditions.includes("unconscious")) && <Badge>{ts("conditions.unconscious")}</Badge>}
            {character.state.poison && <Badge>{ts("poisoned")}</Badge>}
            {character.state.stance && <Badge>{ts(`stances.${character.state.stance}`)}</Badge>}
            {character.succumbed && <Badge>{ts("succumbed")}</Badge>}
            {character.striderMode && <Badge>{ts("striderBadge")}</Badge>}
            {character.retired && <Badge>{ts("retired")}</Badge>}
          </div>
        </div>
      </header>

      {(saveError || events.length > 0) && (
        <div role="status" aria-live="polite" className="rounded-md border border-gold/60 bg-parchment-light p-3 text-sm">
          {saveError && <p className="text-blood">{t("characters.saveError")}</p>}
          {events.map((e, i) => (
            <p key={i}>{ts(`events.${e.code}` as never, (e.params ?? {}) as never)}</p>
          ))}
        </div>
      )}

      <section className="grid grid-cols-3 gap-2">
        {ATTRIBUTES.map((a) => (
          <AttributeDiamond
            key={a}
            name={t(`terms.attributes.${a}`)}
            tn={d.tn[a]}
            rating={character.attributes[a]}
            derived={{
              label: t(`characters.${SHEET_DERIVED[a]}`),
              value: a === "strength" ? d.maxEndurance : a === "heart" ? d.maxHope : d.parry,
            }}
            labels={{ tn: t("characters.tn"), targetNumber: t("dice.tn"), rating: t("characters.rating") }}
          />
        ))}
      </section>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Tracker label={t("characters.endurance")} value={character.state.endurance} max={d.maxEndurance} onChange={(v) => changeTracker("endurance", t("characters.endurance"), v)} />
        <Tracker label={t("characters.hope")} value={character.state.hope} max={d.maxHope} onChange={(v) => changeTracker("hope", t("characters.hope"), v)} />
        <Tracker label={t("characters.shadow")} value={character.state.shadow} max={Math.max(0, d.maxHope - character.state.shadowScars)} onChange={(v) => changeTracker("shadow", t("characters.shadow"), v)} />
        <Tracker label={t("characters.shadowScars")} value={character.state.shadowScars} max={Math.max(0, d.maxHope - character.state.shadow)} onChange={(v) => changeTracker("shadowScars", t("characters.shadowScars"), v)} />
        <Tracker label={t("characters.fatigue")} value={character.state.fatigue} max={30} onChange={(v) => changeTracker("fatigue", t("characters.fatigue"), v)} />
        {lastChange && (
          <button type="button" onClick={undoTracker} className="col-span-2 min-h-11 justify-self-start rounded-md px-2 text-sm text-rubric underline underline-offset-2 sm:col-span-5">
            {t("characters.undoTracker", { label: lastChange.label, value: lastChange.from })}
          </button>
        )}
      </section>

      <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-gold/40 bg-parchment-light p-3 text-sm">
        <span>
          {t("characters.parry")} <strong>{d.parry}{d.shieldParry ? ` (+${d.shieldParry})` : ""}</strong>
        </span>
        <span>
          {t("characters.protection")} <strong>{d.protection}d</strong>
        </span>
        <span>
          {t("characters.load")} <strong>{d.load}{character.state.fatigue ? ` + ${character.state.fatigue}` : ""}</strong>
        </span>
        <button
          type="button"
          className="rounded-md border border-ink/30 px-2 py-1 hover:border-blood"
          onClick={() => setIntent({ request: { kind: "valour" }, purpose: { kind: "plain" }, label: t("characters.valour") })}
        >
          {t("characters.valour")} <strong>{character.valour}</strong> ⚄
        </button>
        <button
          type="button"
          className="rounded-md border border-ink/30 px-2 py-1 hover:border-blood"
          onClick={() => setIntent({ request: { kind: "wisdom" }, purpose: { kind: "plain" }, label: t("characters.wisdom") })}
        >
          {t("characters.wisdom")} <strong>{character.wisdom}</strong> ⚄
        </button>
      </section>

      <section>
        <ThornRule className="mb-2" />
        <h2 className="mb-1 font-display text-xl">{t("characters.skills")}</h2>
        <p className="mb-2 text-xs text-ink/60">
          {t.rich("characters.tapToRoll", { box: () => <FavouredMark on className="text-rubric" /> })}
        </p>
        <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-3">
          {ATTRIBUTES.map((a) => (
            <ul key={a}>
              {SKILLS_BY_ATTRIBUTE[a].map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => openSkill(s)}
                    className="row-rule flex min-h-11 w-full items-center justify-between gap-2 px-1 py-2 text-left text-sm hover:bg-gold/10 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-rubric active:bg-gold/20"
                  >
                    <span>
                      <FavouredMark on={character.favouredSkills.includes(s)} className={`mr-2 ${character.favouredSkills.includes(s) ? "text-rubric" : "text-rubric/40"}`} />
                      {character.favouredSkills.includes(s) && <span className="sr-only">{t("dice.favoured")}: </span>}
                      {t(`terms.skills.${s}`)}
                      {spellSkills.has(s) && (
                        <span className="ml-1 text-gold" title={t("characters.brokenSpellsMark")}>
                          ᛝ
                        </span>
                      )}
                      {character.usefulItems.some((u) => u.skill === s) && (
                        <span className="ml-1 text-xs text-ink/50" title={ts("hasUsefulItem")}>
                          +1d
                        </span>
                      )}
                    </span>
                    <RankPips value={character.skills[s]} />
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <ActivityPanel characterId={id} character={character} activities={activities} openRoll={setIntent} />
        <CombatPanel
          characterId={id}
          character={character}
          derived={d}
          content={content}
          busy={busy}
          run={run}
          openRoll={setIntent}
          active={active}
          party={party}
          onEncounter={active ? onEncounter : undefined}
        />
        <ShadowPanel character={character} derived={d} content={content} busy={busy} run={run} openRoll={setIntent} />
        <WoundsPanel character={character} derived={d} content={content} busy={busy} run={run} openRoll={setIntent} onTakeWound={takeWound} />
        <RecoveryPanel character={character} derived={d} content={content} busy={busy} run={run} openRoll={setIntent} campaignManaged={campaignIds.length > 0} />
        {campaign && <SupportPanel campaignId={campaign.id} characterId={id} character={character} party={party} offers={supportOffers} onOffers={(offers) => setSupportOffers((current) => [...current.filter((offer) => offer.campaign_id !== campaign.id), ...offers])} />}
        {character.striderMode && (
          <StriderPanel character={character} content={content} busy={busy} onOperation={run} onAward={award} />
        )}
      </div>

      <ThornRule />
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <h2 className="mb-2 font-display text-xl">{t("characters.combatProficiencies")}</h2>
          <ul className="text-sm">
            {COMBAT_PROFICIENCIES.filter((p) => character.proficiencies[p] > 0).map((p) => (
              <li key={p} className="row-rule flex items-center justify-between py-1">
                {t(`terms.proficiencies.${p}`)} <RankPips value={character.proficiencies[p]} />
              </li>
            ))}
          </ul>
          <GearPanel character={character} derived={d} content={content} busy={busy} run={run} />
        </div>
        <div>
          <h2 className="mb-2 font-display text-xl">{t("characters.traits")}</h2>
          <dl className="flex flex-col gap-2 text-sm">
            <div>
              <dt className="font-semibold">{localName(culture.blessing, locale)}</dt>
              <dd>{localText(culture.blessing, locale)}</dd>
            </div>
            {culture.limitations.map((l) => (
              <div key={l.id}>
                <dt className="font-semibold">{localName(l, locale)}</dt>
                <dd>{localText(l, locale)}</dd>
              </div>
            ))}
            {character.virtues.map((v, i) => {
              const virtue = content.virtues.find((x) => x.id === v.id);
              return virtue ? (
                <div key={i}>
                  <dt className="font-semibold">{localName(virtue, locale)}</dt>
                  <dd>{localText(virtue, locale)}</dd>
                  {v.id in LIMITED_VIRTUES && (
                    <dd className="flex items-center gap-2 text-xs text-ink/70">
                      {ts("virtues.usesLeft", { left: virtueUsesLeft(character, v.id as LimitedVirtue), max: LIMITED_VIRTUES[v.id as LimitedVirtue].limit(character) })}
                      <button type="button" className="underline" disabled={busy} onClick={() => run({ type: "resetVirtue", id: v.id as LimitedVirtue })}>
                        {ts("virtues.reset")}
                      </button>
                    </dd>
                  )}
                </div>
              ) : null;
            })}
            <div>
              <dt className="font-semibold">{t("characters.distinctiveFeaturesLabel")}</dt>
              <dd>
                {[...character.distinctiveFeatures.map((f) => content.distinctiveFeatures.find((x) => x.id === f)), calling?.feature]
                  .filter((x) => x !== undefined)
                  .map((x) => localName(x, locale))
                  .join(", ")}
                {character.enemyLore && ` (${t(`terms.enemies.${character.enemyLore}` as never)})`}
              </dd>
            </div>
            {backstory && (
              <div>
                <dt className="font-semibold">{t("characters.backstoryLabel")}</dt>
                <dd>
                  <strong>{backstory.name}.</strong> {backstory.text}
                </dd>
              </div>
            )}
            {majorEvent && (
              <div>
                <dt className="font-semibold">{t("characters.majorEventLabel")}</dt>
                <dd>
                  <strong>{majorEvent.name}.</strong> {majorEvent.text}
                </dd>
              </div>
            )}
            {character.flaws.length > 0 && calling && (
              <div>
                <dt className="font-semibold text-blood">{ts("flaws")}</dt>
                <dd>
                  {character.flaws
                    .map((f) => {
                      if (f.startsWith(MORIA_FLAW_PREFIX)) return ts(`moriaMadness.${f.slice(MORIA_FLAW_PREFIX.length)}` as never);
                      const flaw = calling.flaws.find((x) => x.id === f);
                      return flaw ? localName(flaw, locale) : "";
                    })
                    .filter(Boolean)
                    .join(", ")}
                </dd>
              </div>
            )}
            {character.usefulItems.length > 0 && (
              <div>
                <dt className="font-semibold">{t("characters.usefulItemsLabel")}</dt>
                <dd>{character.usefulItems.map((u) => `${u.name} (${t(`terms.skills.${u.skill}`)})`).join(", ")}</dd>
              </div>
            )}
          </dl>
        </div>
      </section>

      <DetailsPanel
        key={JSON.stringify([character.name, character.notes, character.treasure, character.usefulItems, character.striderMode, character.patron])}
        character={character}
        derived={d}
        content={content}
        busy={busy}
        run={run}
        openRoll={setIntent}
        characterId={id}
        company={campaign ? { patrons: patrons.map((p) => localName(p, locale)), fellowship: campaign.state.fellowship } : undefined}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <TreasurePanel character={character} derived={d} content={content} busy={busy} run={run} onCarried={(v) => patchState({ carriedTreasure: Math.max(0, v) })} />
        <HeirPanel id={id} character={character} busy={busy} run={run} />
      </div>

      <AdvancementPanel id={id} character={character} content={content} onChange={setCharacter} />

      <ConfirmForm
        action={() => deleteCharacter(id)}
        message={t("characters.confirmDelete", { name: character.name })}
        className="mt-6 border-t border-ink/10 pt-4"
      >
        <button type="submit" className="text-sm text-blood underline">
          {t("characters.delete")}
        </button>
      </ConfirmForm>

      {intent && (
        <RollDialog
          intent={intent}
          character={character}
          content={content}
          onClose={() => setIntent(null)}
          onRolled={({ result, options, label, spend }) => {
            if (spend?.type === "spendRoll") {
              setCharacter((c) => ({
                ...c,
                state: { ...c.state, hope: Math.max(0, c.state.hope - spend.hope), shadow: c.state.shadow + spend.shadow },
              }));
              run(spend);
            }
            if (intent.request.kind === "attack") {
              // Prepared dice are spent; a readied Snake-like Speed is used up by the attack.
              if (character.state.attackBonus > 0) run({ type: "setCombat", attackBonus: 0 });
              if (intent.request.snakeLike && intent.target) onEncounter({ type: "consumeSnakeLike", uid: intent.target.uid });
            }
            if (character.striderMode && !inCombat && intent.request.kind !== "attack" && intent.request.kind !== "protection" && intent.purpose.kind !== "task" && result.featDice.includes(EYE)) {
              run({ type: "striderEye", delta: 1, source: "roll" });
            }
            if (campaignIds.length > 0) {
              if (result.featKept === EYE && intent.request.kind !== "attack" && intent.request.kind !== "protection") raiseEye(1);
              const supabase = createClient();
              for (const campaignId of campaignIds) void postRoll(supabase, { campaignId, characterId: id, label, options, result });
            }
          }}
          onOperation={run}
          support={campaign ? { campaignId: intent.purpose.kind === "activity" && activities ? activities.campaignId : active?.campaignId ?? campaign.id, characterId: id, offers: supportOffers,
            activity: intent.purpose.kind === "activity" && activities ? (() => {
              const step = intent.purpose.step;
              const kind = step === "march" || step === "event" ? "journey" : step;
              return { kind, step, expected: activities.data[kind] };
            })() : undefined } : undefined}
          onCommitSupportedSkill={async (campaignId, roll, requestId) => {
            await flushPending();
            const result = await commitSupportedSkill(campaignId, roll, requestId);
            if (result.ok) {
              if (result.heroes?.[id]) setCharacter(result.heroes[id]);
              if (result.state) setCampaign({ id: campaignId, state: result.state });
              setSupportOffers((offers) => offers.filter((offer) => offer.id !== roll.choices.supportId));
            }
            return result;
          }}
          onCommitTask={async (campaignId, task, requestId) => {
            await flushPending();
            const result = await commitHeroTask(campaignId, task, requestId);
            if (result.ok) {
              if (result.heroes?.[id]) setCharacter(result.heroes[id]);
              if (result.encounter) setActive({ campaignId, encounter: result.encounter });
              if (result.state) setCampaign({ id: campaignId, state: result.state });
            }
            return result;
          }}
          combat={active && inCombat ? { campaignId: active.campaignId, characterId: id, encounter: active.encounter, state: campaign?.state, companions: party.filter((hero) => !active.encounter.escaped.includes(hero.id)) } : undefined}
          onCommitAttack={async (campaignId, attack, requestId) => {
            await flushPending();
            const result = await commitHeroAttack(campaignId, attack, requestId);
            if (result.ok) {
              if (result.heroes?.[id]) setCharacter(result.heroes[id]);
              if (result.encounter) setActive({ campaignId, encounter: result.encounter });
              if (result.state) setCampaign({ id: campaignId, state: result.state });
            }
            return result;
          }}
          onCommitProtection={async (campaignId, protection, requestId) => {
            await flushPending();
            const result = await commitHeroProtection(campaignId, protection, requestId);
            if (result.ok) {
              if (result.heroes?.[id]) setCharacter(result.heroes[id]);
              if (result.encounter) setActive({ campaignId, encounter: result.encounter });
              if (result.state) setCampaign({ id: campaignId, state: result.state });
            }
            return result;
          }}
          onWound={takeWound}
          onEye={(delta) => run({ type: "striderEye", delta, source: "oracle" })}
          onEncounter={active ? onEncounter : undefined}
          onActivity={activities ? onActivity : undefined}
          onAnnounce={
            campaignIds.length > 0
              ? (label, note) => {
                  const supabase = createClient();
                  for (const campaignId of campaignIds) void postNote(supabase, { campaignId, characterId: id, label, note });
                }
              : undefined
          }
          patrons={
            campaign && patrons.length
              ? {
                  list: patrons,
                  pool: campaign.state.fellowship,
                  voiceSkills: campaign.state.voiceSkills,
                  spend: (points) =>
                    startOperation(async () => {
                      const res = await spendFellowship(campaign.id, points);
                      if (res.ok) setCampaign((c) => (c && c.id === campaign.id ? { ...c, state: { ...c.state, fellowship: res.left ?? 0 } } : c));
                      setEvents([res.ok ? { code: "fellowshipSpent", params: { points, left: res.left ?? 0 } } : { code: "error.notEnoughFellowship" }]);
                    }),
                }
              : undefined
          }
        />
      )}
      <ExportCharacterButton character={character} content={content} busy={busy}
        company={campaign ? { patrons: patrons.map((patron) => localName(patron, locale)), fellowship: campaign.state.fellowship } : undefined} />
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-blood px-2 py-0.5 font-semibold text-parchment">{children}</span>;
}

type TrackerField = "endurance" | "hope" | "shadow" | "shadowScars" | "fatigue";

function Tracker({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const t = useTranslations("dice");
  const btn = "h-10 w-10 rounded-md border border-ink/30 text-xl disabled:opacity-25";
  return (
    <div className="rounded-lg border border-gold/50 bg-parchment-light p-2 text-center">
      <div className="text-xs uppercase tracking-wide text-ink/60">{label}</div>
      <div className="font-display text-2xl">
        {value}
        <span className="text-sm text-ink/50"> / {max}</span>
      </div>
      <div className="mt-1 flex justify-center gap-2">
        <button type="button" className={btn} disabled={value <= 0} onClick={() => onChange(value - 1)} aria-label={`${t("decrease")} ${label}`}>
          −
        </button>
        <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`${t("increase")} ${label}`}>
          +
        </button>
      </div>
    </div>
  );
}
