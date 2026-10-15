"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmButton } from "@/components/ui/confirmation";

import { fellAbilitySupport, resolveFellAbility } from "@/rules/fell-abilities";
import { useRollInput } from "@/components/dice/roll-input";
import { collectConsequences } from "@/rules/physical-consequences";
import type { CampaignState } from "@/lib/campaign";
import { MechanicSupportLabel } from "@/components/ui/mechanic-support";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { Adversary, CoreContent } from "@/content/schemas";
import { ADVERSARY_FAMILIES } from "@/content/schemas";
import { deriveStats, type Character } from "@/rules/character";
import { type RollOptions, type RollResult } from "@/rules/dice";
import {
  analyzeFoeAttack,
  foeAttackRoll,
  foeProtectionRoll,
  abilityValue,
  hasAbility,
  heroHasRuneShield,
  thickHideDice,
  type Encounter,
  type EncounterAction,
  type EncounterEvent,
  type Foe,
} from "@/rules/combat";
import { luminescenceGuards, newUid } from "@/rules/treasure";
import { commitFellAbility, commitFoeAction, endEncounter, runEncounterAction, startEncounter } from "@/app/campaigns/encounter-actions";
import { createActionRequest } from "@/lib/action-request";
import { foeActionSchema, resolveFoeAction, type FoeAction } from "@/rules/combat-actions";
import type { FellAbilityAction } from "@/rules/fell-abilities";
import { ResultCard, type DiceT } from "@/components/dice/dice-roller";
import { Chip } from "@/components/ui/choice";

export type PartyHero = { id: string; name: string; character: Character };

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";

type Props = {
  state?: CampaignState;
  campaignId: string;
  isLm: boolean;
  encounter: Encounter | null;
  onEncounter: (e: Encounter | null) => void;
  party: PartyHero[];
  content: CoreContent;
  /** Daza's Oaths of Vengeance (Moria p. 20): spend Fellowship to make a foe's PROTECTION roll Ill-favoured. */
  oaths?: { pool: number; spend: () => void };
};

/** Combat encounter (p. 94-103): the Loremaster runs adversaries; players see the foes and their state. */
export function CombatTracker({ campaignId, isLm, encounter, onEncounter, party: members, content, oaths, state }: Props) {
  const party = members.filter((hero) => !encounter?.escaped.includes(hero.id));
  const t = useTranslations("combat");
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [adversaryId, setAdversaryId] = useState(content.adversaries[0]?.id ?? "");
  const [count, setCount] = useState(1);
  const [messages, setMessages] = useState<string[]>([]);
  const request = useRef(createActionRequest());

  const say = (events: EncounterEvent[] = [], error?: string) =>
    setMessages(error ? [t(`errors.${error}` as never)] : events.map((e) => t(`events.${e.code}` as never, (e.params ?? {}) as never)));

  const act = (action: EncounterAction) =>
    startTransition(async () => {
      const res = await runEncounterAction(campaignId, action);
      if (res.encounter) onEncounter(res.encounter);
      say(res.events, res.error);
    });

  const commit = async (action: FoeAction | FellAbilityAction) => {
    let updated: Encounter | null | undefined;
    const result = await request.current.run({ campaignId, action }, async (requestId) => {
      const response = "abilityId" in action ? await commitFellAbility(campaignId, action, requestId) : await commitFoeAction(campaignId, action, requestId);
      updated = response.encounter;
      return response;
    });
    if (updated !== undefined) onEncounter(updated);
    if (!result.ok) say([], result.error ?? "failed");
    return result.ok;
  };

  if (!encounter) {
    if (!isLm) return null;
    return (
      <section className={panel}>
        <h2 className="font-display text-xl">{t("title")}</h2>
        <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col">
            {t("name")}
            <input className={input} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button
            type="button"
            className={primary}
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const res = await startEncounter(campaignId, name);
                if (res.encounter) onEncounter(res.encounter);
              })
            }
          >
            {t("start")}
          </button>
        </div>
      </section>
    );
  }

  const living = encounter.foes.filter((f) => !f.out);
  const guarded = luminescenceGuards(content, party.map((hero) => hero.character), living.flatMap((foe) => content.adversaries.filter((adversary) => adversary.id === foe.adversaryId)));

  return (
    <section className={panel} aria-label={t("title")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">
          {t("title")}
          {encounter.name && `: ${encounter.name}`}
        </h2>
        <span className="font-display text-blood">{encounter.round === 0 ? t("volleys") : t("round", { round: encounter.round })}</span>
      </div>

      {isLm && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <button type="button" className={primary} disabled={pending} onClick={() => act({ type: "nextRound" })}>
            {encounter.round === 0 ? t("closeQuarters") : t("nextRound")}
          </button>
          <SearchableSelect className={input} value={encounter.light} onChange={(e) => act({ type: "settings", patch: { light: e.target.value as Encounter["light"] } })} aria-label={t("light")}>
            {(["normal", "darkness", "sunlight"] as const).map((l) => (
              <option key={l} value={l}>
                {t(`lights.${l}`)}
              </option>
            ))}
          </SearchableSelect>
          <label className="flex items-center gap-1">
            <input type="checkbox" className="h-4 w-4" checked={encounter.cramped} onChange={(e) => act({ type: "settings", patch: { cramped: e.target.checked } })} />
            {t("cramped")}
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" className="h-4 w-4" checked={encounter.forest} onChange={(e) => act({ type: "settings", patch: { forest: e.target.checked } })} />
            {t("forest")}
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" className="h-4 w-4" checked={encounter.surprised} onChange={(e) => act({ type: "settings", patch: { surprised: e.target.checked } })} />
            {t("surprised")}
          </label>
          {encounter.round === 0 && <>
            <label className="flex items-center gap-1">{t("allowedVolleys")}
              <input className={`${input} w-16`} type="number" min={0} max={10} value={encounter.volleys} onChange={(event) => act({ type: "settings", patch: { volleys: Math.max(0, Math.min(10, Number(event.target.value) || 0)) } })} />
            </label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={encounter.heroesSurprised} disabled={guarded} onChange={(event) => act({ type: "settings", patch: { heroesSurprised: event.target.checked } })} />{t("heroesSurprised")}</label>
            {guarded && <span>{t("luminescence")}</span>}
          </>}
          <SearchableSelect className={input} value={encounter.modifier} onChange={(e) => act({ type: "settings", patch: { modifier: Number(e.target.value) } })} aria-label={t("modifier")}>
            {[2, 1, 0, -1, -2].map((m) => (
              <option key={m} value={m}>
                {t(`modifiers.${m}` as never)}
              </option>
            ))}
          </SearchableSelect>
          <ConfirmButton
            type="button"
            className="ml-auto text-sm text-blood underline"
            disabled={pending}
            message={t("confirmEnd")}
            onConfirm={() =>
              startTransition(async () => {
                const res = await request.current.run({ campaignId, type: "end", instanceId: encounter.instanceId }, (requestId) => endEncounter(campaignId, encounter.instanceId, requestId));
                if (res.ok) onEncounter(null);
                else say([], res.error ?? "failed");
              })
            }
          >
            {t("end")}
          </ConfirmButton>
        </div>
      )}
      {!isLm && encounter.modifier !== 0 && <p className="mt-1 text-sm">{t(`modifiers.${encounter.modifier}` as never)}</p>}

      {messages.length > 0 && (
        <div role="status" className="mt-2 rounded-md border border-gold/60 bg-parchment p-2 text-sm">
          {messages.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
        </div>
      )}

      {isLm && (
        <div className="mt-3 flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col">
            {t("adversary")}
            <SearchableSelect className={input} value={adversaryId} onChange={(e) => setAdversaryId(e.target.value)}>
              {ADVERSARY_FAMILIES.map((family) => (
                <optgroup key={family} label={t(`families.${family}`)}>
                  {content.adversaries
                    .filter((a) => a.family === family)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({t("level", { level: a.attributeLevel })})
                      </option>
                    ))}
                </optgroup>
              ))}
            </SearchableSelect>
          </label>
          <label className="flex flex-col">
            {t("count")}
            <SearchableSelect className={input} value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <button
            type="button"
            className={btn}
            disabled={pending}
            onClick={() => act({ type: "addFoes", adversaryId, count, uids: Array.from({ length: count }, () => newUid()) })}
          >
            {t("addFoes")}
          </button>
        </div>
      )}

      {encounter.foes.length === 0 ? (
        <p className="mt-2 text-sm text-ink/60">{t("noFoes")}</p>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {encounter.foes.map((foe) => {
            const adv = content.adversaries.find((a) => a.id === foe.adversaryId);
            if (!adv) return null;
            return isLm ? (
              <FoeCard key={foe.uid} foe={foe} adv={adv} encounter={encounter} party={party} content={content} busy={pending} act={act} commit={commit} oaths={oaths} state={state} />
            ) : (
              <li key={foe.uid} className={`rounded-md border p-2 text-sm ${foe.out ? "border-ink/10 text-ink/40 line-through" : "border-ink/20"}`}>
                <strong>{foe.name}</strong>
                {foe.wounds > 0 && !foe.out && <span className="ml-2 text-blood">{t("wounded")}</span>}
                {foe.engaged.length > 0 && (
                  <span className="ml-2 text-xs text-ink/60">⚔ {foe.engaged.map((id) => party.find((p) => p.id === id)?.name ?? "?").join(", ")}</span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!isLm && living.length === 0 && encounter.foes.length > 0 && <p className="mt-2 text-sm">{t("allDown")}</p>}
    </section>
  );
}

type FoeCardProps = {
  state?: CampaignState;
  foe: Foe;
  adv: Adversary;
  encounter: Encounter;
  party: PartyHero[];
  content: CoreContent;
  busy: boolean;
  act: (a: EncounterAction) => void;
  commit: (action: FoeAction | FellAbilityAction) => Promise<boolean>;
  oaths?: Props["oaths"];
};

function FoeCard({ foe, adv, encounter, party, content, busy, act, commit, oaths, state }: FoeCardProps) {
  const t = useTranslations("combat");
  const td = useTranslations("dice");
  const tr = useTranslations("characters");
  const [attackIndex, setAttackIndex] = useState(0);
  const [targetId, setTargetId] = useState("");
  const [spendHate, setSpendHate] = useState(false);
  const [fierce, setFierce] = useState(false);
  const [thickHide, setThickHide] = useState(false);
  const [spellTarget, setSpellTarget] = useState("");
  const [rolled, setRolled] = useState<{ id: number; options: RollOptions; result: RollResult; kind: "attack" | "protection"; targetId?: string; input: FoeAction } | null>(null);
  const [saving, setSaving] = useState(false);
  const [submission, setSubmission] = useState<FoeAction | FellAbilityAction | null>(null);
  const save = async (input: FoeAction | FellAbilityAction) => {
    if (saving) return;
    const submit = async (action: FoeAction | FellAbilityAction) => {
      setSubmission(action);
      setSaving(true);
      const ok = await commit(action);
      setSaving(false);
      if (ok) { setRolled(null); setSubmission(null); setCancelBy(""); setOath(false); }
    };
    if (submission) { await submit(submission); return; }
    diceInput.run(() => input, async (ask) => {
      const heroes = Object.fromEntries(party.map((hero) => [hero.id, hero.character]));
      const physical = await collectConsequences(ask, (physical) => {
        if ("abilityId" in input) return resolveFellAbility(content, heroes, encounter, { ...input, physical });
        if (!state) throw new Error("Missing campaign state");
        return resolveFoeAction(content, heroes, encounter, state, { ...input, physical });
      });
      return { ...input, physical };
    }, (action) => { void submit(action); }, input.physical === undefined ? "automatic" : "physical");
  };
  const [counter, setCounter] = useState(0);
  const [heavy, setHeavy] = useState(0);
  const [fieryBlows, setFieryBlows] = useState(0);
  const [pierce, setPierce] = useState(false);
  const [breakShield, setBreakShield] = useState(false);
  const [seize, setSeize] = useState(false);
  const [horrible, setHorrible] = useState(false);
  const [oath, setOath] = useState(false);
  // Might of the Firstborn (Rivendell p. 12): a hero spends 1 Hope to cancel a Fell Ability paid with Hate or Resolve.
  const [cancelBy, setCancelBy] = useState("");
  const [asAttack, setAsAttack] = useState(false);
  const diceInput = useRollInput({ encounter, party, state, attackIndex, targetId, spendHate, fierce, thickHide, oath, heavy, fieryBlows, pierce, breakShield, seize, horrible, cancelBy, asAttack });
  const firstborn = party.filter((p) => p.character.virtues.some((v) => v.id === "might-of-the-firstborn") && p.character.state.hope > 0);
  const activate = (abilityId: string, targetId?: string) => {
    if (!encounter.instanceId || saving || submission) return;
    const ability = adv.abilities.find((entry) => entry.id === abilityId);
    const free = ability?.shadow?.free || abilityId === "thing-of-terror" || abilityId === "drain" || (asAttack && abilityId.startsWith("dreadful-spells"));
    const loss = abilityId === "fear-of-fire" || abilityId === "hate-sunlight";
    void save({ instanceId: encounter.instanceId, round: encounter.round, foeUid: foe.uid, abilityId, targetId,
      physical: diceInput.mode === "physical" ? {} : undefined,
      cancelBy: free || loss ? undefined : cancelBy || undefined, asAttack: asAttack && abilityId.startsWith("dreadful-spells") });
  };

  const hateLabel = t(adv.hateType === "hate" ? "hate" : "resolve");
  // Errata (p. 143): at most Might points of Hate or Resolve spent per round.
  const canSpend = foe.hate > 0 && foe.spent < adv.might;
  const attack = adv.attacks[attackIndex] ?? adv.attacks[0];
  const engagedHero = party.find((p) => foe.engaged.includes(p.id));
  const target = party.find((p) => p.id === targetId) ?? engagedHero ?? party[0];
  const set = (patch: Partial<Foe>) => act({ type: "setFoe", uid: foe.uid, patch });
  const toggleEngaged = (id: string) => set({ engaged: foe.engaged.includes(id) ? foe.engaged.filter((x) => x !== id) : [...foe.engaged, id] });
  const nextId = () => {
    setCounter((c) => c + 1);
    return counter + 1;
  };

  const rollAttack = () => {
    if (!target || !attack) return;
    const derived = deriveStats(content, target.character);
    const built = foeAttackRoll(adv, foe, attack, { characterId: target.id, character: target.character, derived, runeShield: heroHasRuneShield(content, target.character) }, encounter, { spendHate, fierce });
    if (!encounter.instanceId) return;
    diceInput.test(built.options, (result, mode) => {
    const input = foeActionSchema.parse({ kind: "attack", instanceId: encounter.instanceId, round: encounter.round, foeUid: foe.uid, expectedFoe: foe,
      physical: mode === "physical" ? {} : undefined,
      targetId: target.id, attackIndex, spendHate, fierce, label: `${foe.name} -> ${target.name} (${attack.name})`.slice(0, 120),
      dice: { options: built.options, featDice: result.featDice, successDice: result.successDice } });
    setRolled({ id: nextId(), options: built.options, result, kind: "attack", targetId: target.id, input });
    setHeavy(0);
    setFieryBlows(0);
    setPierce(false);
    setBreakShield(false);
    setSeize(false);
    setHorrible(false);
    });
  };

  const rollProtection = (index: number, injury: number, illFavoured: boolean) => {
    const sworn = oath && Boolean(oaths && oaths.pool > 0);
    const options = foeProtectionRoll(adv, foe, injury, { thickHide, illFavoured: illFavoured || sworn, surprised: encounter.surprised && encounter.round === 1, dark: encounter.light === "darkness" });
    if (!encounter.instanceId) return;
    diceInput.test(options, (result, mode) => {
    const input = foeActionSchema.parse({ kind: "protection", instanceId: encounter.instanceId, round: encounter.round, foeUid: foe.uid, expectedFoe: foe,
      physical: mode === "physical" ? {} : undefined,
      protectionIndex: index, thickHide, oath: sworn, label: `${foe.name}: ${t("protection", { injury })}`.slice(0, 120),
      dice: { options, featDice: result.featDice, successDice: result.successDice } });
    setRolled({ id: nextId(), options, result, kind: "protection", input });
    void save(input);
    });
  };

  const outcome = rolled?.kind === "attack" ? analyzeFoeAttack(adv, adv.attacks[rolled.input.attackIndex], rolled.result) : null;
  const hitHero = rolled?.targetId ? party.find((p) => p.id === rolled.targetId) : undefined;
  const iconsLeft = outcome ? outcome.icons - heavy - fieryBlows - (pierce ? (outcome.pierceIcons ?? 0) : 0) - (breakShield ? 1 : 0) - (seize ? 1 : 0) : 0;
  const piercing = Boolean(outcome && (outcome.piercing || pierce));

  const applyHit = () => {
    if (!outcome || !hitHero || !rolled || iconsLeft < 0) return;
    void save({ ...rolled.input, heavy, fieryBlows, pierce, breakShield, seize, horrible });
  };

  const drainAttack = adv.attacks.find((a) => a.special.includes("drain"));

  return (
    <li className={`rounded-md border p-2 text-sm ${foe.out ? "border-ink/10 opacity-60" : "border-ink/30"}`}>
      {diceInput.controls}{diceInput.dialog}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong className={`min-w-0 flex-1 break-words font-display text-base ${foe.out ? "line-through" : "text-blood"}`}>{foe.name}</strong>
        <ConfirmButton
          type="button"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md border border-blood/40 px-3 py-2 text-sm text-blood hover:border-blood hover:bg-blood/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blood disabled:opacity-40"
          disabled={busy || saving}
          message={t("confirmRemove", { name: foe.name })}
          onConfirm={() => act({ type: "removeFoe", uid: foe.uid })}
          aria-label={t("remove", { name: foe.name })}
        >
          <svg aria-hidden="true" focusable="false" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 6h18M9 6V4h6v2M5 6l1 14h12l1-14M10 10v6M14 10v6" />
          </svg>
          {t("removeButton")}
        </ConfirmButton>
      </div>
      <p className="mt-1 text-xs text-ink/60">
        {t("stats", { level: adv.attributeLevel, parry: adv.parry, armour: adv.armour, might: adv.might })}
      </p>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Tracker label={t("endurance")} value={foe.endurance} max={adv.endurance} onChange={(v) => set({ endurance: v, out: v === 0 ? true : foe.out && foe.wounds >= adv.might })} />
        <Tracker label={hateLabel} value={foe.hate} max={adv.hate} onChange={(v) => set({ hate: v })} />
        <Tracker label={t("wounds")} value={foe.wounds} max={adv.might} onChange={(v) => set({ wounds: v, out: v >= adv.might || foe.endurance === 0 })} />
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" className="h-4 w-4" checked={foe.out} onChange={(e) => set({ out: e.target.checked })} />
          {t("out")}
        </label>
      </div>
      <div className="mt-1 flex flex-wrap gap-1 text-xs">
        {foe.knockedDown && <button type="button" className={btn} disabled={busy || saving || (foe.attacksUsed ?? 0) >= adv.might} onClick={() => act({ type: "standUp", uid: foe.uid })}>{t("standUp")}</button>}
        {foe.weary && <span className="rounded-full bg-gold/30 px-2">{t("intimidated")}</span>}
        {(foe.roundHate ?? foe.hate) === 0 && <span className="rounded-full bg-gold/30 px-2">{t("noHate", { kind: hateLabel })}</span>}
        {foe.spent > 0 && <span className="rounded-full bg-gold/30 px-2">{t("spent", { kind: hateLabel, spent: foe.spent, might: adv.might })}</span>}
        {foe.snakeLike && <span className="rounded-full bg-gold/30 px-2">{t("snakeReady")}</span>}
      </div>

      {party.length > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
          <span>{t("engaged")}:</span>
          {party.map((p) => (
            <Chip key={p.id} selected={foe.engaged.includes(p.id)} onClick={() => toggleEngaged(p.id)}>
              {p.name}
            </Chip>
          ))}
        </div>
      )}

      {foe.protection.map((p, i) => (
        <div key={i} className="mt-1 flex flex-wrap items-center gap-2 rounded border border-blood/40 bg-blood/5 p-1 text-xs">
          <span>{t(p.toughness ? "toughnessTest" : "protection", { injury: p.injury })}</span>
          {p.illFavoured && <span className="text-blood">{t("fierceShot")}</span>}
          {hasAbility(adv, "thick-hide") && canSpend && (
            <label className="flex items-center gap-1">
              <input type="checkbox" className="h-4 w-4" checked={thickHide} onChange={(e) => setThickHide(e.target.checked)} />
              {t("thickHide")}
            </label>
          )}
          <button type="button" className={btn} disabled={busy || saving || Boolean(rolled)} onClick={() => rollProtection(i, p.injury, p.illFavoured)}>
            {t("rollProtection", { dice: adv.armour + (thickHide ? thickHideDice(adv) : 0) })}
          </button>
          {oaths && oaths.pool > 0 && !p.illFavoured && <Check label={t("oaths", { pool: oaths.pool })} checked={oath} onChange={setOath} />}
        </div>
      ))}

      {drainAttack &&
        party
          .filter((p) => foe.engaged.includes(p.id) && p.character.state.conditions.includes("seized"))
          .map((p) => (
            <div key={p.id} className="mt-1 flex flex-wrap items-center gap-2 rounded border border-blood/40 bg-blood/5 p-1 text-xs">
              <span>{t("drainHelp", { name: p.name })}</span>
              <button type="button" className={btn} disabled={busy || saving || Boolean(submission) || foe.abilityUses?.[`drain:${p.id}`] === encounter.round} onClick={() => activate("drain", p.id)}>
                {t("drain", { name: p.name })}
              </button>
            </div>
          ))}

      {!foe.out && party.length > 0 && attack && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <SearchableSelect className={input} value={attackIndex} onChange={(e) => setAttackIndex(Number(e.target.value))} aria-label={t("attack")}>
            {adv.attacks.map((a, i) => (
              <option key={i} value={i}>
                {a.name} {a.rating} ({a.damage}/{a.injury}
                {a.special.length ? `, ${a.special.map((s) => t(`special.${s}`)).join(", ")}` : ""}
                {a.fire ? `, ${t("fieryBlow", { level: t(`injuryLevels.${a.fire}`) })}` : ""})
              </option>
            ))}
          </SearchableSelect>
          <SearchableSelect className={input} value={target?.id ?? ""} onChange={(e) => setTargetId(e.target.value)} aria-label={t("target")}>
            {party.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.character.state.stance ? ` (${t(`stances.${p.character.state.stance}` as never)})` : ""}
              </option>
            ))}
          </SearchableSelect>
          {canSpend && (
            <label className="flex items-center gap-1">
              <input type="checkbox" className="h-4 w-4" checked={spendHate} onChange={(e) => setSpendHate(e.target.checked)} />
              {t("spendHate", { kind: hateLabel })}
            </label>
          )}
          {hasAbility(adv, "fierce-folk") && canSpend && (
            <label className="flex items-center gap-1">
              <input type="checkbox" className="h-4 w-4" checked={fierce} onChange={(e) => setFierce(e.target.checked)} />
              {abilityValue(adv, "fierce-folk") === "favoured" ? t("fierceFavoured") : t("fierce")}
            </label>
          )}
          <button type="button" className={primary} disabled={busy || saving || Boolean(rolled) || foe.knockedDown || (encounter.round > 0 && (foe.attacksUsed ?? 0) >= adv.might)} onClick={rollAttack}>
            {t("attack")}
          </button>
        </div>
      )}

      {rolled && (
        <div className="mt-2 flex flex-col gap-1">
          <ResultCard entry={rolled} t={td as DiceT} />
          {outcome && !outcome.hit && !submission && <button type="button" className={primary} disabled={saving} onClick={() => save(rolled.input)}>{t("applyHit", { name: hitHero?.name ?? "" })}</button>}
          {outcome && hitHero && (
            <div className="rounded border border-gold/50 p-2 text-xs">
              {outcome.hit ? (
                <>
                  <p>
                    <strong>{t("hit", { name: hitHero.name, damage: outcome.damage + heavy * outcome.heavyBlow })}</strong>
                    {piercing && <strong className="ml-1 text-blood">{t("piercing", { injury: outcome.injury })}</strong>}
                  </p>
                  {outcome.icons > 0 && (
                    <fieldset disabled={saving || Boolean(submission)} className="mt-1 flex flex-wrap items-center gap-2">
                      <span>{t("iconsLeft", { icons: iconsLeft })}</span>
                      <label className="flex items-center gap-1">
                        {t("heavyBlow", { value: outcome.heavyBlow })}
                        <SearchableSelect className="h-7 rounded border border-ink/30" value={heavy} onChange={(e) => setHeavy(Number(e.target.value))}>
                          {Array.from({ length: outcome.icons + 1 }, (_, i) => (
                            <option key={i} value={i}>
                              {i}
                            </option>
                          ))}
                        </SearchableSelect>
                      </label>
                      {outcome.fire && (
                        <label className="flex items-center gap-1">
                          {t("fieryBlow", { level: t(`injuryLevels.${outcome.fire}`) })}
                          <SearchableSelect className="h-7 rounded border border-ink/30" value={fieryBlows} onChange={(e) => setFieryBlows(Number(e.target.value))}>
                            {Array.from({ length: outcome.icons + 1 }, (_, i) => <option key={i} value={i}>{i}</option>)}
                          </SearchableSelect>
                        </label>
                      )}
                      {outcome.pierceIcons !== null && (
                        <Check label={t("pierce", { icons: outcome.pierceIcons })} checked={pierce} onChange={setPierce} />
                      )}
                      {outcome.breakShield && <Check label={t("special.break-shield")} checked={breakShield} onChange={setBreakShield} />}
                      {outcome.seize && <Check label={t("special.seize")} checked={seize} onChange={setSeize} />}
                    </fieldset>
                  )}
                  {piercing && hasAbility(adv, "horrible-strength") && canSpend && (
                    <Check label={t("horribleStrength")} checked={horrible} onChange={setHorrible} disabled={saving || Boolean(submission)} />
                  )}
                  <button type="button" className={`${primary} mt-1`} disabled={busy || saving || Boolean(submission) || iconsLeft < 0} onClick={applyHit}>
                    {t("applyHit", { name: hitHero.name })}
                  </button>
                </>
              ) : (
                <p>{t("miss")}</p>
              )}
            </div>
          )}
        </div>
      )}

      {submission && !saving && <button type="button" className={btn} onClick={() => save(submission)}>{tr("retrySave")}</button>}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer">{t("abilities", { count: adv.abilities.length })}</summary>
        {firstborn.length > 0 && canSpend && (
          <label className="mt-1 flex flex-wrap items-center gap-1">
            {t("firstborn")}
            <SearchableSelect className="h-7 rounded border border-ink/30" value={cancelBy} onChange={(e) => setCancelBy(e.target.value)}>
              <option value="">{t("firstbornNone")}</option>
              {firstborn.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </SearchableSelect>
          </label>
        )}
        {hasAbility(adv, "combat-sorcerer") && <Check label={t("spellAsAttack")} checked={asAttack} onChange={setAsAttack} disabled={saving || Boolean(submission)} />}
        <ul className="mt-1 flex flex-col gap-1">
          {adv.abilities.map((a) => (
            <li key={a.id}>
              <strong>{a.name}.</strong> <MechanicSupportLabel level={fellAbilitySupport(a)} /> {a.text}
              <AbilityButton
                id={a.shadow ? (a.shadow.targets === "all" ? "shadow-all" : "shadow-one") : a.id}
                free={a.shadow?.free}
                foe={foe}
                busy={busy || saving || Boolean(submission) || ((a.shadow?.free || a.id === "thing-of-terror") && (encounter.round !== 1 || encounter.openingAbilities.includes(a.id))) || (["deadly-voice", "devilry-of-saruman", "fear-of-fire", "hate-sunlight"].includes(a.id) && foe.abilityUses?.[a.id] === encounter.round)}
                canSpend={asAttack && a.id.startsWith("dreadful-spells") ? !foe.knockedDown && (foe.attacksUsed ?? 0) < adv.might && !(adv.abilities.some((entry) => entry.id === "combat-sorcerer" && entry.value === "once-per-round") && foe.abilityUses?.["combat-sorcerer"] === encounter.round) : canSpend}
                party={party}
                spellTarget={spellTarget}
                setSpellTarget={setSpellTarget}
                onYell={() => activate(a.id)}
                onDeathless={() => activate(a.id)}
                onSnake={() => activate(a.id)}
                onLoseHate={() => activate(a.id)}
                onStrikeFear={() => activate(a.id)}
                onSpell={(hero) => activate(a.id, hero.id)}
                onFrost={(hero) => activate(a.id, hero.id)}
                onBreath={() => activate(a.id)}
                onShadow={(hero) => activate(a.id, hero.id)}
                onDevilry={(hero) => activate(a.id, hero.id)}
              />
            </li>
          ))}
          <li className="text-ink/60">{adv.features.join(", ")}</li>
        </ul>
      </details>
    </li>
  );
}

function AbilityButton(props: {
  id: string;
  /** Used at the start of the first round, without Hate. */
  free?: boolean;
  foe: Foe;
  busy: boolean;
  canSpend: boolean;
  party: PartyHero[];
  spellTarget: string;
  setSpellTarget: (id: string) => void;
  onYell: () => void;
  onDeathless: () => void;
  onSnake: () => void;
  onLoseHate: () => void;
  onStrikeFear: () => void;
  onSpell: (hero: PartyHero) => void;
  onFrost: (hero: PartyHero) => void;
  onBreath: () => void;
  onShadow: (hero: PartyHero) => void;
  onDevilry: (hero: PartyHero) => void;
}) {
  const t = useTranslations("combat");
  const { id, foe, busy, party } = props;
  const disabled = busy || !props.canSpend;
  const b = (label: string, onClick: () => void) => (
    <button type="button" className={`${btn} ml-2`} disabled={disabled} onClick={onClick}>
      {label}
    </button>
  );
  switch (id) {
    case "yell-of-triumph":
    case "howl-of-triumph":
      return b(t("use"), props.onYell);
    case "deathless":
      return (foe.endurance === 0 ? !foe.deathlessBlocked : foe.wounds > (foe.uncancellableWounds ?? 0)) ? b(t("use"), props.onDeathless) : null;
    case "dwimmerlaik":
      return foe.wounds > (foe.uncancellableWounds ?? 0) ? b(t("use"), props.onDeathless) : null;
    case "snake-like-speed":
      return foe.snakeLike ? null : b(t("ready"), props.onSnake);
    case "hate-sunlight":
    case "fear-of-fire":
      return (
        <button type="button" className={`${btn} ml-2`} disabled={busy || foe.hate === 0} onClick={props.onLoseHate}>
          {t("loseOne")}
        </button>
      );
    case "strike-fear":
      return b(t("use"), props.onStrikeFear);
    // Errata (p. 154): at the start of the first round, no Hate spent.
    case "thing-of-terror":
      return (
        <button type="button" className={`${btn} ml-2`} disabled={busy} onClick={props.onStrikeFear}>
          {t("use")}
        </button>
      );
    case "foul-dust":
    case "breath-of-smoke":
      return b(t("use"), props.onBreath);
    case "shadow-all":
      return (
        <button type="button" className={`${btn} ml-2`} disabled={busy || (!props.free && !props.canSpend) || party.length === 0} onClick={() => props.onShadow(party[0])}>
          {t("use")}
        </button>
      );
    case "shadow-one":
    case "devilry-of-saruman":
    case "dreadful-spells":
    case "dreadful-spells-torment":
    case "dreadful-spells-poison":
    case "dreadful-spells-deception":
    case "dreadful-spells-fire":
    case "dreadful-spells-madness":
    case "frost-breath":
    case "drown": {
      const hero = party.find((p) => p.id === props.spellTarget) ?? party[0];
      if (!hero) return null;
      return (
        <span className="ml-2 inline-flex items-center gap-1">
          <SearchableSelect className="h-7 rounded border border-ink/30" value={hero.id} onChange={(e) => props.setSpellTarget(e.target.value)} aria-label={t("target")}>
            {party.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SearchableSelect>
          {b(t("use"), () => (id === "frost-breath" || id === "drown" ? props.onFrost(hero) : id === "shadow-one" ? props.onShadow(hero) : id === "devilry-of-saruman" ? props.onDevilry(hero) : props.onSpell(hero)))}
        </span>
      );
    }
    default:
      return null;
  }
}

function Tracker({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <span className="flex items-center gap-1">
      <span className="text-xs text-ink/60">{label}</span>
      <button type="button" className="h-7 w-7 rounded border border-ink/30 disabled:opacity-30" disabled={value <= 0} onClick={() => onChange(value - 1)} aria-label={`− ${label}`}>
        −
      </button>
      <strong className="min-w-10 text-center">
        {value}/{max}
      </strong>
      <button type="button" className="h-7 w-7 rounded border border-ink/30 disabled:opacity-30" disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`+ ${label}`}>
        +
      </button>
    </span>
  );
}

function Check({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-1">
      <input type="checkbox" className="h-4 w-4" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
