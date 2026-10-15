"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useEffect, useRef, useState } from "react";
import { useLocale, useMessages, useTranslations } from "next-intl";
import type { CoreContent, Patron } from "@/content/schemas";
import { deriveStats, resolveAttackWeapon, type Character } from "@/rules/character";
import { enterTest, EYE, featDiceCount, rollTest, successDiceCount, type AskDice, type RollOptions, type RollResult } from "@/rules/dice";
import { useRollInput } from "@/components/dice/roll-input";
import type { CampaignState } from "@/lib/campaign";
import { collectConsequences } from "@/rules/physical-consequences";
import { analyzeAttack, buildRoll, firstAidDays, pierceIconCost, shadowReduction, type RollChoices, type RollRequest } from "@/rules/rolls";
import { featTableEntry, fortuneFor, oracleEyeDelta, rollFeatDie } from "@/rules/strider";
import { enterInjury, enterWound, injuryOperation, intimidateReach, rallyStances, rollWoundSeverity, taskDice, type CombatTask, type Encounter, type EncounterAction, type InjuryLevel, type PendingTest } from "@/rules/combat";
import { localName, localText } from "@/lib/localize";
import { ResultCard, type DiceT } from "@/components/dice/dice-roller";
import { Chip } from "@/components/ui/choice";
import { FavouredMark } from "@/components/ui/favoured-mark";
import type { Operation } from "@/rules/operations";
import { virtueUsesLeft } from "@/rules/virtues";
import { createActionRequest } from "@/lib/action-request";
import { resolveHeroAttack, resolveHeroProtection, type HeroAttack, type HeroProtection, type HeroTask, type SpecialDamage } from "@/rules/combat-actions";
import type { AvailableSupport } from "@/rules/support";
import type { SupportedSkillRoll } from "@/app/campaigns/support-actions";

export type RollPurpose =
  | { kind: "plain" }
  | { kind: "shadowTest"; points: number }
  | { kind: "firstAid" }
  | { kind: "saveDying" }
  | { kind: "arrival"; herbal?: boolean }
  | { kind: "pending"; index: number; test: PendingTest }
  | { kind: "task"; task: CombatTask; targetId?: string; foeUid?: string; royalty?: boolean; weaponId?: string }
  | { kind: "curePoison" }
  | { kind: "activity"; step: ActivityStep };

export type ActivityStep = "march" | "event" | "council" | "endeavour";

export type RollIntent = {
  request: RollRequest;
  purpose: RollPurpose;
  label: string;
  /** Pre-selected choices, e.g. the encounter's advantage or complication. */
  defaults?: RollChoices;
  /** Foe targeted by an attack in the live encounter. */
  /** Flame of Udûn (Moria p. 60): hitting this foe in close combat burns the attacker. */
  target?: { uid: string; name: string; flame?: InjuryLevel };
};

type Props = {
  intent: RollIntent;
  character: Character;
  content: CoreContent;
  onClose: () => void;
  /** Called once per roll with Hope/Shadow spent and the shareable label. */
  onRolled: (r: { result: RollResult; options: ReturnType<typeof buildRoll>["options"]; label: string; spend: Operation | null }) => void;
  onOperation: (op: Operation) => void;
  onWound: () => void;
  /** Strider Mode: adjust the hero's Eye Awareness. */
  onEye?: (delta: number) => void;
  /** Apply a result to the live encounter. */
  onEncounter?: (action: EncounterAction) => void;
  /** Record a Marching, journey event, council or endeavour roll. */
  onActivity?: (step: ActivityStep, r: { passed: boolean; icons: number }) => void;
  /** The Company's Patrons and Fellowship pool (p. 52); `voiceSkills` for Saruman's Voice of Wisdom. */
  patrons?: { list: Patron[]; pool: number; spend: (points: number) => void; voiceSkills?: string[] };
  /** Share a short note about this roll (e.g. Special Successes) with the Company. */
  onAnnounce?: (label: string, note: string) => void;
  combat?: { campaignId: string; characterId: string; encounter: Encounter; state?: CampaignState; companions?: { id: string; name: string }[] };
  onCommitAttack?: (campaignId: string, attack: HeroAttack, requestId: string) => Promise<{ ok: boolean; error?: string }>;
  onCommitProtection?: (campaignId: string, protection: HeroProtection, requestId: string) => Promise<{ ok: boolean; error?: string }>;
  onCommitTask?: (campaignId: string, task: HeroTask, requestId: string) => Promise<{ ok: boolean; error?: string }>;
  support?: { campaignId: string; characterId: string; offers: AvailableSupport[]; activity?: SupportedSkillRoll["activity"] };
  onCommitSupportedSkill?: (campaignId: string, roll: SupportedSkillRoll, requestId: string) => Promise<{ ok: boolean; error?: string }>;
};

type RollFollowup = { severity?: ReturnType<typeof rollWoundSeverity>; flame?: Operation };

export function RollDialog({ intent, character, content, onClose, onRolled, onOperation, onEye, onEncounter, onActivity, patrons, onAnnounce, combat: combatContext, onCommitAttack, onCommitProtection, onCommitTask, support: supportContext, onCommitSupportedSkill }: Props) {
  const t = useTranslations("sheet");
  const td = useTranslations("dice");
  const ts = useTranslations("support");
  const te = useTranslations("combat.errors");
  const saveErrors = useMessages().combat.errors;
  const isSaveErrorKey = (key: string): key is keyof typeof saveErrors => Object.hasOwn(saveErrors, key);
  const terms = useTranslations("terms");
  const locale = useLocale();
  const [choices, setChoices] = useState<RollChoices>(intent.defaults ?? {});
  const [rolled, setRolled] = useState<{ id: number; physical: boolean; followup?: RollFollowup; options: ReturnType<typeof buildRoll>["options"]; result: RollResult; choices: RollChoices; context?: Props["combat"]; support?: Omit<NonNullable<Props["support"]>, "offers">; rerolls: HeroAttack["rerolls"]; pending: Character["state"]["pending"] } | null>(null);
  const [supportSaved, setSupportSaved] = useState(false);
  const result = rolled?.result ?? null;
  const [applied, setApplied] = useState(false);
  const [fortune, setFortune] = useState<string | null>(null);
  const [magicEye, setMagicEye] = useState(0);
  const [magicNoted, setMagicNoted] = useState(false);
  const counter = useRef(0);
  const dialogRef = useRef<HTMLDivElement>(null);
  const request = useRef(createActionRequest());
  const submitted = useRef<HeroAttack | null>(null);
  const submittedProtection = useRef<HeroProtection | null>(null);
  const submittedTask = useRef<HeroTask | null>(null);
  const [battleEffect, setBattleEffect] = useState<"advantage" | "remove" | "defence">("advantage");
  const [battleCompanions, setBattleCompanions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const protectionTransaction = Boolean(combatContext && onCommitProtection && intent.request.kind === "protection" && intent.purpose.kind === "pending");
  const taskTransaction = Boolean(combatContext && onCommitTask && intent.purpose.kind === "task");
  const supportSkill = intent.request.kind === "skill" ? intent.request.skill : null;
  const offers = supportSkill && supportContext ? supportContext.offers.filter((offer) => offer.campaign_id === supportContext.campaignId && offer.recipient_id === supportContext.characterId && offer.recipient_skill === supportSkill && !offer.used_by && !offer.revoked && offer.encounter_id === (combatContext?.encounter.instanceId ?? null) && offer.round === (combatContext?.encounter.round ?? null)) : [];
  const selectedSupport = offers.find((offer) => offer.id === choices.supportId);
  const supportDice = selectedSupport?.dice ?? 0;
  const supportedTransaction = Boolean((choices.supportId || rolled?.support) && supportSkill && supportContext && onCommitSupportedSkill && !taskTransaction);
  const supportReady = !supportedTransaction || supportSaved;
  const transactional = supportedTransaction || taskTransaction || protectionTransaction || Boolean(combatContext && intent.target && intent.request.kind === "attack" && onCommitAttack);
  const effectiveChoices = { ...choices, supported: supportDice > 0, supportedByFocus: supportDice === 2 };

  const built = buildRoll(content, character, intent.request, effectiveChoices);
  const diceInput = useRollInput({ character, intent, choices: effectiveChoices, combatContext });
  const set = (patch: Partial<RollChoices>) => setChoices((c) => ({ ...c, ...patch }));
  const hopeLeft = character.state.hope;
  const canSpendHope = hopeLeft - (choices.magical ? 1 : 0) > 0 && !built.noHope;

  useEffect(() => {
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const enterRoll = async (options: RollOptions, ask: AskDice) => {
    const result = await enterTest(options, ask);
    const followup: RollFollowup = {};
    if (!transactional && !result.passed && ((intent.purpose.kind === "pending" && intent.purpose.test.kind === "protection") || (intent.purpose.kind === "plain" && intent.request.kind === "protection"))) {
      const deadly = intent.purpose.kind === "pending" && intent.purpose.test.kind === "protection" && intent.purpose.test.deadly;
      followup.severity = (await enterWound((request) => ask({ ...request, label: td("input.wound") }), character.virtues.some((v) => v.id === "tough-as-old-tree-roots"), Boolean(deadly))).severity;
    }
    if (!transactional && intent.request.kind === "attack" && intent.target?.flame && result.passed && !resolveAttackWeapon(content, character, intent.request.weaponId, intent.request.mode)?.def.ranged) {
      followup.flame = (await enterInjury(character, "fire", intent.target.flame, (request) => ask({ ...request, label: td("input.injury") }))).operation;
    }
    return { result, followup };
  };
  const roll = () => {
    if (built.hopeCost > hopeLeft || saving || (transactional && rolled)) return;
    diceInput.run<{ result: RollResult; followup?: RollFollowup }>(() => ({ result: rollTest(built.options) }), (ask) => enterRoll(built.options, ask), ({ result: r, followup }, mode) => {
    submitted.current = null;
    submittedProtection.current = null;
    submittedTask.current = null;
    setBattleCompanions([]);
    counter.current += 1;
    setRolled({ id: counter.current, physical: mode === "physical", followup, options: built.options, result: r, choices: effectiveChoices, context: transactional ? combatContext : undefined,
      support: supportedTransaction && supportContext ? { campaignId: supportContext.campaignId, characterId: supportContext.characterId, activity: supportContext.activity } : undefined,
      rerolls: [], pending: structuredClone(character.state.pending) });
    setSupportSaved(false);
    setApplied(false);
    setFortune(null);
    setMagicNoted(false);
    setSaveError(null);
    if (transactional) return;
    const spend: Operation | null = built.hopeCost || built.shadowCost ? { type: "spendRoll", hope: built.hopeCost, shadow: built.shadowCost } : null;
    onRolled({ result: r, options: built.options, label: intent.label, spend });
    if (choices.patron) patrons?.spend(1);
    if (choices.voiceOfWisdom && built.options.magical) patrons?.spend(1);
    if (choices.barukKhazad && built.options.favoured) onOperation({ type: "useVirtue", id: "baruk-khazad" });
    if (choices.inspiredBy && built.options.inspired) onOperation({ type: "useVirtue", id: choices.inspiredBy });
    if (built.options.forceFeat) onOperation({ type: "useMirror" });
    // Only the first roll counts towards a journey, council or endeavour.
    if (intent.purpose.kind === "activity" && counter.current === 1) onActivity?.(intent.purpose.step, { passed: Boolean(r.passed), icons: r.passed ? r.icons : 0 });
    });
  };

  const pool = (patrons?.pool ?? 0) - (rolled?.context || rolled?.support ? rolled.rerolls.filter((reroll) => reroll === "patron").length + (rolled.choices.patron ? 1 : 0) : 0);
  const kind = intent.request.kind;
  const favouredPatron = patrons?.list.find(
    (p) => (p.advantage === "favouredCombat" && (kind === "attack" || kind === "protection")) || (p.advantage === "favouredShadow" && kind === "shadow"),
  );
  const rerollPatron = patrons?.list.find((p) => p.advantage === "rerollAll");
  const voicePatron = patrons?.list.find((p) => p.advantage === "voiceOfWisdom");
  const voiceSkill = voicePatron && intent.request.kind === "skill" && patrons?.voiceSkills?.includes(intent.request.skill);
  const virtue = (id: string) => character.virtues.some((v) => v.id === id);
  const blessingId = content.cultures.find((x) => x.id === character.cultureId)?.blessing.id;
  const treePeople = blessingId === "tree-people" && intent.request.kind === "skill";
  const dusk = blessingId === "folk-of-the-dusk" && intent.request.kind === "skill";
  const foresightLeft = virtueUsesLeft(character, "foresight-of-their-kindred") - (rolled?.context || rolled?.support ? rolled.rerolls.filter((reroll) => reroll === "foresight").length : 0);
  // Círdan (p. 52), Foresight of their Kindred (p. 88) or a Mirror vision (Realms p. 51): roll all dice again.
  const reroll = (by: "patron" | "foresight" | "mirror") => {
    if (!rolled || saving || saveError || applied || supportSaved) return;
    diceInput.run<{ result: RollResult; followup?: RollFollowup }>(() => ({ result: rollTest(rolled.options) }), (ask) => enterRoll(rolled.options, ask), ({ result: r, followup }) => {
    counter.current += 1;
    setRolled({ ...rolled, id: counter.current, result: r, followup, rerolls: [...rolled.rerolls, by] });
    setApplied(false);
    setFortune(null);
    setMagicNoted(false);
    if (rolled.context || rolled.support) return;
    onRolled({ result: r, options: rolled.options, label: intent.label, spend: null });
    if (by === "patron") patrons?.spend(1);
    else if (by === "mirror") onOperation({ type: "useMirror" });
    else onOperation({ type: "useVirtue", id: "foresight-of-their-kindred" });
    }, rolled.physical ? "physical" : "automatic");
  };

  const attack = intent.request.kind === "attack" ? intent.request : null;
  const outcome = attack && result ? analyzeAttack(content, character, attack.weaponId, Boolean(attack.twoHanded), result, Boolean(attack.bane), attack.mode) : null;
  const usefulItems = built.usefulItems;
  const commitSupport = async () => {
    if (!rolled?.support || !supportSkill || !onCommitSupportedSkill || saving) return;
    const input: SupportedSkillRoll = { characterId: rolled.support.characterId, skill: supportSkill, choices: rolled.choices, label: intent.label.slice(0, 120), rerolls: rolled.rerolls,
      activity: rolled.support.activity, dice: { options: rolled.options, featDice: rolled.result.featDice, successDice: rolled.result.successDice } };
    setSaving(true);
    const response = await request.current.run({ campaignId: rolled.support.campaignId, supportedSkill: input }, (requestId) => onCommitSupportedSkill(rolled.support!.campaignId, input, requestId));
    setSaving(false);
    setSaveError(response.ok ? null : response.error ?? "failed");
    if (response.ok) setSupportSaved(true);
  };
  const commitTask = async () => {
    if (!rolled?.context || intent.purpose.kind !== "task" || !onCommitTask || saving) return;
    const context = rolled.context;
    const input: HeroTask = { characterId: context.characterId, instanceId: context.encounter.instanceId!, round: context.encounter.round,
      task: intent.purpose.task, targetId: intent.purpose.targetId, foeUid: intent.purpose.foeUid, royalty: Boolean(intent.purpose.royalty), weaponId: intent.purpose.weaponId,
      battle: intent.purpose.task === "battle" ? { effect: battleEffect, targets: [context.characterId, ...battleCompanions] } : undefined,
      choices: rolled.choices, rerolls: rolled.rerolls, label: intent.label.slice(0, 120),
      dice: { options: rolled.options, featDice: rolled.result.featDice, successDice: rolled.result.successDice } };
    setSaving(true);
    const submission = submittedTask.current ?? input;
    submittedTask.current = submission;
    const response = await request.current.run({ campaignId: context.campaignId, task: submission }, (requestId) => onCommitTask(context.campaignId, submission, requestId));
    setSaving(false);
    setSaveError(response.ok ? null : response.error ?? "failed");
    if (response.ok) setApplied(true);
  };
  const commitProtection = async () => {
    if (!rolled?.context || intent.purpose.kind !== "pending" || !onCommitProtection || saving) return;
    const context = rolled.context;
    const input: HeroProtection = { characterId: context.characterId, instanceId: context.encounter.instanceId!, round: context.encounter.round,
      index: intent.purpose.index, pending: rolled.pending, choices: rolled.choices, rerolls: rolled.rerolls, label: intent.label.slice(0, 120),
      dice: { options: rolled.options, featDice: rolled.result.featDice, successDice: rolled.result.successDice } };
    const submit = async (submission: HeroProtection) => {
      submittedProtection.current = submission;
      setSaving(true);
      const response = await request.current.run({ campaignId: context.campaignId, protection: submission }, (requestId) => onCommitProtection(context.campaignId, submission, requestId));
      setSaving(false);
      setSaveError(response.ok ? null : response.error ?? "failed");
      if (response.ok) setApplied(true);
    };
    if (submittedProtection.current) { await submit(submittedProtection.current); return; }
    diceInput.run(() => input, async (ask) => {
      if (!context.state) throw new Error("Missing campaign state");
      const physical = await collectConsequences(ask, (physical) => resolveHeroProtection(content, character, context.encounter, context.state!, { ...input, physical }));
      return { ...input, physical };
    }, (submission) => { void submit(submission); }, rolled.physical ? "physical" : "automatic");
  };
  const commitAttack = async (special: SpecialDamage) => {
    if (!rolled?.context || !attack || !intent.target || !onCommitAttack || saving) return;
    const context = rolled.context;
    const input: HeroAttack = {
      characterId: context.characterId, instanceId: context.encounter.instanceId!, round: context.encounter.round,
      targetUid: intent.target.uid, weaponId: attack.weaponId, twoHanded: attack.twoHanded, bane: attack.bane,
      mode: attack.mode,
      cleaving: attack.cleaving,
      escape: attack.escape,
      choices: rolled.choices, dice: { options: rolled.options, featDice: rolled.result.featDice, successDice: rolled.result.successDice },
      label: intent.label.slice(0, 120), special, rerolls: rolled.rerolls,
    };
    const submit = async (submission: HeroAttack) => {
      setSaving(true);
      submitted.current = submission;
      const response = await request.current.run({ campaignId: context.campaignId, attack: submission }, (requestId) => onCommitAttack(context.campaignId, submission, requestId));
      setSaving(false);
      setSaveError(response.ok ? null : response.error ?? "failed");
      if (response.ok) setApplied(true);
    };
    if (submitted.current) { await submit(submitted.current); return; }
    diceInput.run(() => input, async (ask) => {
      if (!context.state) throw new Error("Missing campaign state");
      const physical = await collectConsequences(ask, (physical) => resolveHeroAttack(content, character, context.encounter, context.state!, { ...input, physical }));
      return { ...input, physical };
    }, (submission) => { void submit(submission); }, rolled.physical ? "physical" : "automatic");
  };
  const thrustTargets = transactional && attack && outcome && !resolveAttackWeapon(content, character, attack.weaponId, attack.mode)?.def.ranged &&
    !attack.twoHanded && resolveAttackWeapon(content, character, attack.weaponId, attack.mode)?.def.grip !== "two-handed" && deriveStats(content, character).shieldParry > 0
    ? (rolled?.context?.encounter.foes ?? []).filter((foe) => !foe.out && (foe.uid === intent.target?.uid || foe.engaged.includes(rolled!.context!.characterId)) &&
      character.attributes.strength > (content.adversaries.find((entry) => entry.id === foe.adversaryId)?.attributeLevel ?? Infinity)).map((foe) => ({ uid: foe.uid, name: foe.name })) : [];
  const fortuneKind = character.striderMode && result ? fortuneFor(result) : null;
  const rollFortune = () => {
    if (!fortuneKind) return;
    diceInput.run(() => rollFeatDie(), async (ask) => (await ask({ feat: 1 })).featDice[0], (f) => {
    setFortune(featTableEntry(content.strider[fortuneKind], f));
    // Strider p. 8: an Eye on the Ill-fortune table raises Eye Awareness by 2.
    const delta = oracleEyeDelta(fortuneKind, f);
    if (delta) onEye?.(delta);
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center" onClick={onClose}>
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={intent.label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-parchment p-4 shadow-xl outline-none sm:rounded-2xl"
      >
        {diceInput.controls}{diceInput.dialog}
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-xl text-blood">{intent.label}</h2>
            <p className="text-sm text-ink/70">
              {t("rollSummary", {
                feat: featDiceCount(built.options),
                success: successDiceCount(built.options),
                tn: built.options.tn ?? "—",
              })}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-md px-2 text-2xl leading-none" aria-label={t("close")}>
            ×
          </button>
        </div>

        {built.notes.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1 text-xs" aria-label={t("explain")}>
            {built.notes.map((n, i) => (
              <li key={i} className="rounded-full border border-gold/60 bg-parchment-light px-2 py-0.5">
                {n.code === "favoured.skill" && <FavouredMark on className="mr-1 text-rubric" />}
                {t(`notes.${n.code}` as never, (n.params ?? {}) as never)}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <Chip selected={Boolean(choices.spendHope)} disabled={!canSpendHope && !choices.spendHope} onClick={() => set({ spendHope: !choices.spendHope })}>
            {td("spendHope")} ({hopeLeft})
          </Chip>
          <Chip selected={Boolean(choices.inspired)} onClick={() => set({ inspired: !choices.inspired })}>
            {t("inspiredByFeature")}
          </Chip>
          {supportSkill && supportContext && <label className="flex min-w-0 flex-col text-sm">{ts("choose")}
            <SearchableSelect className="h-9 max-w-full rounded-md border border-ink/30 bg-white/70 px-2" disabled={saving || Boolean(rolled)} value={choices.supportId ?? ""} onChange={(event) => set({ supportId: event.target.value || undefined })}>
              <option value="">{ts("none")}</option>
              {offers.map((offer) => <option key={offer.id} value={offer.id}>{ts("option", { name: offer.supporterName, dice: offer.dice, skill: terms(`skills.${offer.skill}`) })}</option>)}
            </SearchableSelect>
          </label>}
          {built.offers.journeying && (
            <Chip selected={Boolean(choices.journeying)} onClick={() => set({ journeying: !choices.journeying })}>
              {t("journeying")}
            </Chip>
          )}
          {built.offers.darken && (
            <Chip selected={Boolean(choices.darkened)} onClick={() => set({ darkened: !choices.darkened })}>
              {t("darkened")}
            </Chip>
          )}
          {built.offers.council && (
            <Chip selected={Boolean(choices.council)} onClick={() => set({ council: !choices.council })}>
              {t("council")}
            </Chip>
          )}
          {built.magicalSource && (
            <Chip selected={Boolean(choices.magical)} disabled={hopeLeft === 0 && !choices.magical} onClick={() => set({ magical: !choices.magical })}>
              {td("magical")} (−1 {t("hopeShort")})
            </Chip>
          )}
          {character.virtues.some((v) => v.id === "desperate-courage") && choices.spendHope && (
            <Chip selected={Boolean(choices.desperateCourage)} onClick={() => set({ desperateCourage: !choices.desperateCourage })}>
              {t("desperateCourage")}
            </Chip>
          )}
          <Chip selected={Boolean(choices.favoured)} onClick={() => set({ favoured: !choices.favoured })}>
            {td("favoured")}
          </Chip>
          {favouredPatron && (
            <Chip
              selected={Boolean(choices.patron)}
              disabled={pool < 1 && !choices.patron}
              onClick={() => set({ patron: choices.patron ? undefined : localName(favouredPatron, locale) })}
            >
              {t("patronFavoured", { name: localName(favouredPatron, locale), pool })}
            </Chip>
          )}
          {voicePatron && voiceSkill && !choices.magical && (
            <Chip selected={Boolean(choices.voiceOfWisdom)} disabled={pool < 1 && !choices.voiceOfWisdom} onClick={() => set({ voiceOfWisdom: !choices.voiceOfWisdom })}>
              {t("voiceOfWisdom", { name: localName(voicePatron, locale), pool })}
            </Chip>
          )}
          {(built.options.weary || choices.songLifted) && (
            <Chip selected={Boolean(choices.songLifted)} onClick={() => set({ songLifted: !choices.songLifted })}>
              {t("songLifted")}
            </Chip>
          )}
          {kind === "attack" && character.state.stance === "forward" && (choices.barukKhazad || virtueUsesLeft(character, "baruk-khazad") > 0) && (
            <Chip selected={Boolean(choices.barukKhazad)} onClick={() => set({ barukKhazad: !choices.barukKhazad })}>
              {t("virtues.barukKhazad")}
            </Chip>
          )}
          {(["elbereth-gilthoniel", "the-language-of-birds"] as const).map(
            (id) =>
              (choices.inspiredBy === id || virtueUsesLeft(character, id) > 0) && (
                <Chip key={id} selected={choices.inspiredBy === id} onClick={() => set({ inspiredBy: choices.inspiredBy === id ? undefined : id })}>
                  {t(`virtues.${id === "elbereth-gilthoniel" ? "elbereth" : "languageOfBirds"}`, { left: virtueUsesLeft(character, id) })}
                </Chip>
              ),
          )}
          {virtue("dark-for-dark-business") && (
            <Chip selected={Boolean(choices.inDark)} onClick={() => set({ inDark: !choices.inDark })}>
              {t("virtues.inDark")}
            </Chip>
          )}
          {(virtue("shots-in-the-dark") || treePeople || dusk) && (
            <Chip selected={Boolean(choices.inForest)} onClick={() => set({ inForest: !choices.inForest })}>
              {t("virtues.inForest")}
            </Chip>
          )}
          {(virtue("shots-in-the-dark") || dusk) && (
            <Chip selected={Boolean(choices.atNight)} onClick={() => set({ atNight: !choices.atNight })}>
              {t("virtues.atNight")}
            </Chip>
          )}
          {character.state.mirror === "rune" && (
            <Chip selected={Boolean(choices.mirrorRune)} onClick={() => set({ mirrorRune: !choices.mirrorRune })}>
              {t("mirror.rune")}
            </Chip>
          )}
          {virtue("strange-as-news-from-bree") && intent.request.kind === "skill" && (intent.request.skill === "insight" || intent.request.skill === "riddle") && (
            <Chip selected={Boolean(choices.inBreeLand)} onClick={() => set({ inBreeLand: !choices.inBreeLand })}>
              {t("virtues.inBreeLand")}
            </Chip>
          )}
          {choices.royalty && (
            <Chip selected onClick={() => set({ royalty: false })}>
              {t("virtues.royalty")}
            </Chip>
          )}
          <Chip selected={Boolean(choices.illFavoured)} onClick={() => set({ illFavoured: !choices.illFavoured })}>
            {td("illFavoured")}
          </Chip>
        </div>

        {usefulItems.length > 0 && (
          <label className="mt-3 flex items-center gap-2 text-sm">
            {t("usefulItem")}
            <SearchableSelect
              className="h-9 flex-1 rounded-md border border-ink/30 bg-white/70 px-2"
              value={choices.usefulItem ?? ""}
              onChange={(e) => set({ usefulItem: e.target.value === "" ? undefined : Number(e.target.value) })}
            >
              <option value="">{t("none")}</option>
              {usefulItems.map((i) => (
                <option key={i} value={i}>
                  {character.usefulItems[i].name} (+1d)
                </option>
              ))}
            </SearchableSelect>
          </label>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <Stepper label={td("bonusDice")} value={choices.bonusDice ?? 0} onChange={(v) => set({ bonusDice: v })} />
          <Stepper label={td("penaltyDice")} value={choices.penaltyDice ?? 0} onChange={(v) => set({ penaltyDice: v })} />
          <label className="flex items-center gap-1">
            {td("tn")}
            <input
              inputMode="numeric"
              className="h-9 w-14 rounded-md border border-ink/30 bg-white/70 px-2 text-center"
              placeholder={String(built.options.tn ?? "")}
              value={choices.tn ?? ""}
              onChange={(e) => {
                const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
                set({ tn: Number.isFinite(n) ? Math.min(n, 40) : undefined });
              }}
            />
          </label>
        </div>

        <button
          type="button"
          onClick={roll}
          disabled={saving || built.hopeCost > hopeLeft || Boolean(choices.supportId && !selectedSupport) || (transactional && Boolean(rolled))}
          className="mt-4 h-12 w-full rounded-md bg-blood font-display text-lg text-parchment disabled:opacity-50"
        >
          {td("roll")}
        </button>

        {rolled && result && (
          <div className="mt-4 flex flex-col gap-2">
            <ResultCard entry={rolled} t={td as DiceT} large />
            {supportedTransaction && !supportSaved && <ApplyBox disabled={saving} text={ts("payment")} action={ts("commit")} onApply={() => { void commitSupport(); }} />}

            {rerollPatron && pool >= 1 && intent.purpose.kind !== "activity" && !saving && !applied && !supportSaved && (
              <button type="button" onClick={() => reroll("patron")} className="self-start rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood">
                {t("patronReroll", { name: localName(rerollPatron, locale), pool })}
              </button>
            )}
            {foresightLeft > 0 && intent.purpose.kind !== "activity" && !saving && !applied && !supportSaved && (
              <button type="button" onClick={() => reroll("foresight")} className="self-start rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood">
                {t("virtues.foresight", { left: foresightLeft })}
              </button>
            )}
            {character.state.mirror === "reroll" && !rolled.rerolls.includes("mirror") && intent.purpose.kind !== "activity" && !saving && !applied && !supportSaved && (
              <button type="button" onClick={() => reroll("mirror")} className="self-start rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood">
                {t("mirror.reroll")}
              </button>
            )}
            {supportReady && intent.request.kind === "skill" && intent.purpose.kind === "plain" && result.passed && result.icons > 0 && (
              <SpecialSuccesses key={rolled.id} icons={result.icons} onAnnounce={onAnnounce && ((note) => onAnnounce(intent.label, note))} />
            )}
            {virtue("art-of-disappearing") && intent.request.kind === "skill" && intent.request.skill === "stealth" && result.passed && (
              <p className="text-sm text-blood">{t("virtues.artOfDisappearing")}</p>
            )}

            {saveError && <p role="alert" className="text-sm text-blood">{saveError !== "failed" && isSaveErrorKey(saveError) ? te(saveError) : t("foeHit.failed")}</p>}
            {transactional && outcome && !attack?.escape && !outcome.hit && !applied && <button type="button" className="rounded-md bg-blood px-3 py-2 text-parchment disabled:opacity-40" disabled={saving}
              onClick={() => commitAttack({ heavy: 0, pierce: false, fend: 0, thrust: [] })}>{t("foeHit.resolve")}</button>}
            {attack?.escape && transactional && !applied && <ApplyBox disabled={saving} text={t(result.passed ? "combat.escapeSuccess" : "combat.escapeFailure")} action={t("apply")} onApply={() => { void commitAttack({ heavy: 0, pierce: false, fend: 0, thrust: [] }); }} />}
            {outcome?.hit && !attack?.escape && intent.target && (onEncounter || transactional) && !applied && (
              <FoeHit
                key={rolled.id}
                name={intent.target.name}
                damage={outcome.damage}
                heavyBlow={outcome.heavyBlow}
                icons={result.icons}
                injury={outcome.injury}
                piercing={outcome.piercingBlow}
                pierceCost={pierceIconCost(outcome, result)}
                fendOff={transactional ? outcome.fendOff : 0}
                thrustTargets={thrustTargets}
                busy={saving}
                locked={Boolean(saveError)}
                onApply={(damage, injury, special) => {
                  if (transactional) { void commitAttack(special); return; }
                  // Fierce Shot (p. 81), Splitting Blow (Peoples of Wilderland p. 4) and Gleam of Wrath (p. 85).
                  const weapon = attack ? resolveAttackWeapon(content, character, attack.weaponId, attack.mode) : undefined;
                  const ranged = Boolean(weapon?.def.ranged);
                  const illFavoured = ranged ? virtue("fierce-shot") : virtue("splitting-blow");
                  const hate = virtue("gleam-of-wrath") ? 1 + result.icons : 0;
                  const undeadBane = Boolean(attack?.bane && weapon?.famous?.banes.some((target) => target === "undead" || target === "servants-of-the-enemy"));
                  if (intent.target?.flame && !ranged && rolled.physical && !rolled.followup?.flame) { setSaveError("invalid"); return; }
                  onEncounter?.({ type: "hitFoe", uid: intent.target!.uid, damage, injury, weaponInjury: outcome.injury, source: weapon?.famous ? "magical" : "ordinary", undeadBane, illFavoured, hate, unarmed: attack?.weaponId === "unarmed" });
                  if (intent.target?.flame && !ranged) {
                    if (rolled.physical) {
                      if (!rolled.followup?.flame) { setSaveError("invalid"); return; }
                      onOperation(rolled.followup.flame);
                    } else onOperation(injuryOperation(character, "fire", intent.target.flame));
                  }
                  setApplied(true);
                }}
              />
            )}

            {intent.purpose.kind === "task" && !applied && (
              <div>
              {taskTransaction && intent.purpose.task === "battle" && result.passed && <label className="mb-2 flex items-center gap-2 text-sm">
                {t("tasks.battleEffect")}
                <SearchableSelect className="h-9 rounded-md border border-ink/30 bg-white/70 px-2" disabled={saving || Boolean(saveError)} value={battleEffect} onChange={(event) => setBattleEffect(event.target.value as typeof battleEffect)}>
                  {(["advantage", "remove", "defence"] as const).map((effect) => <option key={effect} value={effect}>{t(`tasks.battleEffects.${effect}`)}</option>)}
                </SearchableSelect>
              </label>}
              {taskTransaction && intent.purpose.task === "battle" && result.passed && (rolled.context?.companions ?? []).filter((hero) => hero.id !== rolled.context?.characterId).map((hero) => <label key={hero.id} className="mb-1 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={battleCompanions.includes(hero.id)} disabled={saving || Boolean(saveError) || (!battleCompanions.includes(hero.id) && battleCompanions.length >= result.icons)}
                  onChange={(event) => setBattleCompanions(event.target.checked ? [...battleCompanions, hero.id] : battleCompanions.filter((id) => id !== hero.id))} />
                {hero.name}
              </label>)}
              <TaskResult
                purpose={intent.purpose}
                result={result}
                magical={Boolean(rolled.options.magical)}
                onCommit={taskTransaction ? commitTask : undefined}
                disabled={saving}
                onApply={(action, op) => {
                  if (action) onEncounter?.(action);
                  if (op) onOperation(op);
                  setApplied(true);
                }}
              />
              </div>
            )}

            {intent.purpose.kind === "pending" && !applied && (
              <ApplyBox
                disabled={saving}
                text={
                  intent.purpose.test.kind === "protection"
                    ? t(result.passed ? "pending.protectionPassed" : "pending.protectionFailed")
                    : t("shadow.result", {
                        gained: Math.max(0, intent.purpose.test.points - shadowReduction(result)),
                        cancelled: Math.min(intent.purpose.test.points, shadowReduction(result)),
                      })
                }
                action={t("apply")}
                onApply={() => {
                  if (intent.purpose.kind !== "pending") return;
                  const { index, test } = intent.purpose;
                  if (test.kind === "protection") {
                    if (protectionTransaction) { void commitProtection(); return; }
                    // Tough as Old Tree-roots favours the severity roll; Deadly Wound makes it Ill-favoured.
                    const tough = character.virtues.some((v) => v.id === "tough-as-old-tree-roots");
                    const severity = result.passed ? undefined : rolled.physical ? rolled.followup?.severity : rollWoundSeverity(tough, test.deadly);
                    if (!result.passed && rolled.physical && !severity) { setSaveError("invalid"); return; }
                    onOperation({ type: "resolveTest", index, passed: Boolean(result.passed), severity: result.passed ? undefined : severity });
                  } else {
                    onOperation({ type: "resolveTest", index, passed: Boolean(result.passed), shadow: Math.max(0, test.points - shadowReduction(result)), eye: result.featKept === EYE });
                  }
                  setApplied(true);
                }}
              />
            )}

            {supportReady && intent.purpose.kind === "curePoison" && result.passed && !applied && (
              <ApplyBox
                text={t("poison.cured")}
                action={t("apply")}
                onApply={() => {
                  onOperation({ type: "curePoison" });
                  setApplied(true);
                }}
              />
            )}

            {outcome && !attack?.escape && (
              <div className="rounded-md border border-gold/50 bg-parchment-light p-3 text-sm">
                {outcome.hit ? (
                  <>
                    <p>
                      <strong>{t("attack.hit", { damage: outcome.damage })}</strong>
                      {outcome.piercingBlow && <strong className="ml-2 text-blood">{t("attack.piercing", { injury: outcome.injury ?? "—" })}</strong>}
                    </p>
                    {result.icons > 0 && (
                      <ul className="mt-1 list-disc pl-5">
                        <li>{t("attack.heavyBlow", { value: outcome.heavyBlow })}</li>
                        {outcome.fendOff > 0 && <li>{t("attack.fendOff", { value: outcome.fendOff })}</li>}
                        {outcome.pierceStep > 0 && !outcome.piercingBlow && (
                          <li>
                            {t("attack.pierce", { step: outcome.pierceStep, at: outcome.piercingAt })}
                            {result.featValue + outcome.pierceStep * result.icons >= outcome.piercingAt && result.featKept !== EYE && (
                              <strong className="ml-1 text-blood">{t("attack.pierceReaches")}</strong>
                            )}
                          </li>
                        )}
                        {character.gear.shield && <li>{t("attack.shieldThrust")}</li>}
                      </ul>
                    )}
                  </>
                ) : (
                  <p>{t("attack.miss")}</p>
                )}
                {outcome.enchanted.length > 0 && (
                  <ul className="mt-1 text-xs text-ink/70">
                    {outcome.enchanted.map((id) => {
                      const def = content.enchantedRewards.find((e) => e.id === id);
                      return def ? (
                        <li key={id}>
                          <strong>{localName(def, locale)}:</strong> {localText(def, locale)}
                        </li>
                      ) : null;
                    })}
                  </ul>
                )}
              </div>
            )}

            {character.striderMode && rolled.options.magical && result.passed && (!transactional || applied || supportSaved) && !magicNoted && (
              <div className="flex flex-wrap items-end gap-2 text-sm">
                <label className="flex flex-col">{t("strider.magic.label")}
                  <SearchableSelect className="h-9 rounded-md border border-ink/30 bg-white/70 px-2" value={magicEye} onChange={(event) => setMagicEye(Number(event.target.value))}>
                    {([0, 1, 2, 3] as const).map((points) => <option key={points} value={points}>{t(`strider.magic.level${points}`)}</option>)}
                  </SearchableSelect>
                </label>
                <button type="button" className="rounded-md border border-ink/30 px-3 py-1.5" onClick={() => { if (magicEye) onOperation({ type: "striderEye", delta: magicEye, source: "magic" }); setMagicNoted(true); }}>{t("apply")}</button>
              </div>
            )}

            {fortuneKind && (!transactional || applied || supportSaved) && (
              <div className="rounded-md border border-gold/50 bg-parchment-light p-3 text-sm">
                <p>{t(`strider.reading.${fortuneKind}`)}</p>
                {fortune ? (
                  <p className="mt-1 font-semibold">{fortune}</p>
                ) : (
                  <button type="button" className="mt-1 rounded-md border border-ink/30 px-3 py-1 text-sm" onClick={rollFortune}>
                    {t(`strider.tables.${fortuneKind}`)}
                  </button>
                )}
              </div>
            )}

            {intent.purpose.kind === "shadowTest" && !applied && (
              <ApplyBox
                text={t("shadow.result", { gained: Math.max(0, intent.purpose.points - shadowReduction(result)), cancelled: Math.min(intent.purpose.points, shadowReduction(result)) })}
                action={t("shadow.apply")}
                onApply={() => {
                  if (intent.purpose.kind !== "shadowTest") return;
                  onOperation({ type: "gainShadow", points: Math.max(0, intent.purpose.points - shadowReduction(result)), scars: 0 });
                  setApplied(true);
                }}
              />
            )}

            {intent.request.kind === "protection" && intent.purpose.kind === "plain" && !result.passed && !applied && (
              <ApplyBox
                text={t("protection.failed")}
                action={t("wounds.take")}
                onApply={() => {
                  const severity = rolled.physical ? rolled.followup?.severity : rollWoundSeverity(character.virtues.some((v) => v.id === "tough-as-old-tree-roots"));
                  if (!severity) { setSaveError("invalid"); return; }
                  onOperation({ type: "wound", severity });
                  setApplied(true);
                }}
              />
            )}

            {supportReady && intent.purpose.kind === "firstAid" && result.passed && !applied && (
              <ApplyBox
                text={t("wounds.firstAidResult", { days: firstAidDays(result) })}
                action={t("apply")}
                onApply={() => {
                  onOperation({ type: "firstAid", days: firstAidDays(result) });
                  setApplied(true);
                }}
              />
            )}

            {supportReady && intent.purpose.kind === "saveDying" && result.passed && !applied && (
              <ApplyBox
                text={t("wounds.saved")}
                action={t("apply")}
                onApply={() => {
                  onOperation({ type: "saveFromDying" });
                  setApplied(true);
                }}
              />
            )}

            {supportReady && intent.purpose.kind === "arrival" && !applied && (
              <ApplyBox
                text={t("arrival.result", { points: shadowReduction(result) })}
                action={t("apply")}
                onApply={() => {
                  if (intent.purpose.kind !== "arrival") return;
                  onOperation({ type: "arrival", travelReduction: shadowReduction(result), herbal: intent.purpose.herbal });
                  setApplied(true);
                }}
              />
            )}
          </div>
        )}

        {attack && (
          <p className="mt-3 text-xs text-ink/60">
            {(() => {
              const w = resolveAttackWeapon(content, character, attack.weaponId, attack.mode);
              return w?.famous ? `${w.famous.name} (${localName(w.def, locale)})` : localName(w?.def ?? { name: attack.weaponId }, locale);
            })()}
          </p>
        )}
      </div>
    </div>
  );
}

/** Endurance loss applied to the targeted foe: Heavy Blows add STRENGTH (+1 two-handed) each (p. 99). */
function FoeHit({
  name,
  damage,
  heavyBlow,
  icons,
  injury,
  piercing,
  pierceCost,
  fendOff,
  thrustTargets,
  busy,
  locked,
  onApply,
}: {
  name: string;
  damage: number;
  heavyBlow: number;
  icons: number;
  injury: number | null;
  piercing: boolean;
  pierceCost: number | null;
  fendOff: number;
  thrustTargets: { uid: string; name: string }[];
  busy: boolean;
  locked: boolean;
  onApply: (damage: number, injury: number | null, special: SpecialDamage) => void;
}) {
  const t = useTranslations("sheet");
  const [heavy, setHeavy] = useState(0);
  const [pierce, setPierce] = useState((piercing || pierceCost !== null) && injury !== null);
  const [fend, setFend] = useState(0);
  const [thrust, setThrust] = useState<string[]>([]);
  const total = damage + heavy * heavyBlow;
  const spentOnPierce = piercing ? 0 : pierce ? pierceCost ?? icons + 1 : 0;
  const iconsLeft = icons - heavy - spentOnPierce - fend - thrust.length;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-blood/40 bg-blood/5 p-2 text-sm">
      <span>{t("foeHit.title", { name })}</span>
      <span>{t("foeHit.iconsLeft", { icons: iconsLeft })}</span>
      {icons > 0 && (
        <label className="flex items-center gap-1">
          {t("foeHit.heavy")}
          <SearchableSelect className="h-8 rounded border border-ink/30 bg-white/70 px-1" value={heavy} disabled={busy || locked} onChange={(e) => setHeavy(Number(e.target.value))}>
            {Array.from({ length: icons + 1 }, (_, i) => (
              <option key={i} value={i} disabled={i + spentOnPierce + fend + thrust.length > icons}>
                {i}
              </option>
            ))}
          </SearchableSelect>
        </label>
      )}
      {injury !== null && (
        <label className="flex items-center gap-1">
          <input type="checkbox" className="h-4 w-4" checked={pierce} disabled={busy || locked || piercing || pierceCost === null} onChange={(e) => setPierce(e.target.checked)} />
          {t("foeHit.piercing", { injury })}
        </label>
      )}
      {fendOff > 0 && icons > 0 && <label className="flex items-center gap-1">{t("foeHit.fend")}
        <SearchableSelect className="h-8 rounded border border-ink/30 bg-white/70 px-1" value={fend} disabled={busy || locked} onChange={(event) => setFend(Number(event.target.value))}>
          {Array.from({ length: icons + 1 }, (_, count) => <option key={count} value={count} disabled={count + heavy + spentOnPierce + thrust.length > icons}>{count} (+{count * fendOff})</option>)}
        </SearchableSelect>
      </label>}
      {icons > 0 && thrustTargets.map((target) => <label key={target.uid} className="flex items-center gap-1">
        <input type="checkbox" checked={thrust.includes(target.uid)} disabled={busy || locked || (!thrust.includes(target.uid) && iconsLeft <= 0)}
          onChange={(event) => setThrust(event.target.checked ? [...thrust, target.uid] : thrust.filter((uid) => uid !== target.uid))} />
        {t("foeHit.thrust", { name: target.name })}
      </label>)}
      <button type="button" className="rounded-md bg-blood px-3 py-1 text-parchment disabled:opacity-40" disabled={iconsLeft < 0 || busy} onClick={() => { if (iconsLeft >= 0 && !busy) onApply(total, pierce ? injury : null, { heavy, pierce, fend, thrust }); }}>
        {t("foeHit.apply", { damage: total })}
      </button>
    </div>
  );
}

/** Combat task outcomes (p. 102-103; Strider p. 15; Dull-witted p. 151). */
function TaskResult({
  purpose,
  result,
  magical,
  onApply,
  onCommit,
  disabled,
}: {
  purpose: Extract<RollPurpose, { kind: "task" }>;
  result: RollResult;
  magical: boolean;
  onApply: (action: EncounterAction | null, op: Operation | null) => void;
  onCommit?: () => void;
  disabled?: boolean;
}) {
  const t = useTranslations("sheet");
  if (!result.passed) return onCommit ? <ApplyBox text={t("tasks.failed")} action={t("apply")} onApply={onCommit} disabled={disabled} /> : <p className="text-sm">{t("tasks.failed")}</p>;
  const dice = taskDice(result);
  const icons = result.icons;
  let text: string;
  let action: EncounterAction | null = null;
  let op: Operation | null = null;
  switch (purpose.task) {
    case "intimidate": {
      const reach = intimidateReach(icons);
      text = reach === Infinity ? t("tasks.intimidateAll") : t("tasks.intimidate", { might: reach });
      action = { type: "intimidate", icons, magical };
      break;
    }
    case "rally":
      text = t("tasks.rally", { stances: rallyStances(icons).map((s) => t(`stances.${s}`)).join(", ") });
      action = { type: "rally", icons };
      break;
    case "protect":
      text = t("tasks.protect", { dice });
      action = purpose.targetId ? { type: "protect", characterId: purpose.targetId, dice } : null;
      break;
    case "prepareShot":
    case "gainGround":
      text = t("tasks.prepared", { dice });
      op = { type: "setCombat", attackBonus: dice };
      break;
    case "riddle":
      text = t("tasks.riddle", { points: dice });
      action = purpose.foeUid ? { type: "riddle", uid: purpose.foeUid, points: dice } : null;
      break;
    case "waver":
      text = t("tasks.waver", { points: dice });
      action = purpose.foeUid ? { type: "riddle", uid: purpose.foeUid, points: dice } : null;
      break;
    case "battle":
      text = t("tasks.battle", { heroes: icons });
      break;
  }
  if (onCommit) return <ApplyBox text={text} action={t("apply")} onApply={onCommit} disabled={disabled} />;
  if (!action && !op) return <p className="rounded-md border border-gold/50 bg-parchment-light p-3 text-sm">{text}</p>;
  return <ApplyBox text={text} action={t("apply")} onApply={() => onApply(action, op)} />;
}

/** Skill Special Success table (p. 19): one option per Success icon; spending icons does not lower the result. */
const SPECIAL_SUCCESSES = ["cancelFailure", "additionalSuccess", "insight", "quietly", "haste", "widen"] as const;
type SpecialSuccess = (typeof SPECIAL_SUCCESSES)[number];

function SpecialSuccesses({ icons, onAnnounce }: { icons: number; onAnnounce?: (text: string) => void }) {
  const t = useTranslations("sheet");
  const [spent, setSpent] = useState<Partial<Record<SpecialSuccess, number>>>({});
  const [announced, setAnnounced] = useState(false);
  const used = Object.values(spent).reduce((a, b) => a + (b ?? 0), 0);
  const summary = SPECIAL_SUCCESSES.filter((s) => spent[s])
    .map((s) => `${t(`special.options.${s}.name`)}${spent[s]! > 1 ? ` ×${spent[s]}` : ""}`)
    .join(", ");
  return (
    <div className="rounded-md border border-gold/50 bg-parchment-light p-3 text-sm">
      <p className="font-semibold">{t("special.title", { used, icons })}</p>
      <ul className="mt-1 flex flex-col gap-1">
        {SPECIAL_SUCCESSES.map((s) => (
          <li key={s} className="flex items-start gap-2">
            <Stepper
              label={t(`special.options.${s}.name`)}
              value={spent[s] ?? 0}
              onChange={(v) => {
                if (v - (spent[s] ?? 0) > icons - used) return;
                setSpent({ ...spent, [s]: v });
                setAnnounced(false);
              }}
            />
            <span className="text-xs text-ink/70">{t(`special.options.${s}.text`)}</span>
          </li>
        ))}
      </ul>
      {onAnnounce && used > 0 && (
        <button
          type="button"
          className="mt-2 rounded-md border border-ink/30 px-2 py-1 hover:border-blood disabled:opacity-40"
          disabled={announced}
          onClick={() => {
            onAnnounce(summary);
            setAnnounced(true);
          }}
        >
          {announced ? t("special.announced") : t("special.announce")}
        </button>
      )}
    </div>
  );
}

function ApplyBox({ text, action, onApply, disabled }: { text: string; action: string; onApply: () => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-blood/40 bg-blood/5 p-3 text-sm">
      <span>{text}</span>
      <button type="button" onClick={onApply} disabled={disabled} className="rounded-md bg-blood px-3 py-1.5 font-display text-parchment disabled:opacity-40">
        {action}
      </button>
    </div>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const btn = "h-8 w-8 rounded border border-ink/30 disabled:opacity-30";
  return (
    <span className="flex items-center gap-1">
      {label}
      <button type="button" className={btn} disabled={value <= 0} onClick={() => onChange(value - 1)} aria-label={`− ${label}`}>
        −
      </button>
      <span className="w-5 text-center">{value}</span>
      <button type="button" className={btn} disabled={value >= 6} onClick={() => onChange(value + 1)} aria-label={`+ ${label}`}>
        +
      </button>
    </span>
  );
}
