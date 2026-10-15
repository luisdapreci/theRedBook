"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { resolveAttackWeapon, resolveWeapon, weaponRefs, type AttackMode, type Character, type Derived } from "@/rules/character";
import { knockbackRecovery, type Operation } from "@/rules/operations";
import { CONDITIONS, engagedBy, flameOf, hasAbility, rallied, STANCES, TASK_SKILL, TASK_STANCE, type CombatTask, type Condition, type EncounterAction } from "@/rules/combat";
import { virtueUsesLeft } from "@/rules/virtues";
import { openingVolleyError } from "@/rules/combat";
import { localName } from "@/lib/localize";
import { Chip } from "@/components/ui/choice";
import type { RollIntent } from "./roll-dialog";
import type { ActiveEncounter, PartyMember } from "./use-encounter";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-3 py-1.5 text-sm hover:border-blood disabled:opacity-40";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2";

type Props = {
  characterId: string;
  character: Character;
  derived: Derived;
  content: CoreContent;
  busy: boolean;
  run: (op: Operation) => void;
  openRoll: (intent: RollIntent) => void;
  active: ActiveEncounter | null;
  party: PartyMember[];
  onEncounter?: (action: EncounterAction) => void;
};

export function CombatPanel({ characterId, character, derived, content, busy, run, openRoll, active, party, onEncounter }: Props) {
  const t = useTranslations("sheet");
  const te = useTranslations("combat.errors");
  const locale = useLocale();
  const enc = active?.encounter ?? null;
  const refs = [...weaponRefs(character), "dagger", "unarmed"].filter((w, i, a) => a.indexOf(w) === i);
  const [weaponId, setWeaponId] = useState(refs[0]);
  const [selectedMode, setSelectedMode] = useState<AttackMode | undefined>();
  const [parry, setParry] = useState(0);
  const [might, setMight] = useState(1);
  const [twoHanded, setTwoHanded] = useState(false);
  const [bane, setBane] = useState(false);
  const [targetUid, setTargetUid] = useState("");
  const [injury, setInjury] = useState(14);
  const [protectId, setProtectId] = useState("");

  const stance = character.state.stance;
  const conditions = character.state.conditions;
  const baseWeapon = resolveWeapon(content, character, weaponId);
  const modes: AttackMode[] = baseWeapon?.def.ranged ? [baseWeapon.def.thrown ? "thrown" : "ranged"] : baseWeapon?.def.thrown ? ["melee", "thrown"] : ["melee"];
  const mode = selectedMode && modes.includes(selectedMode) ? selectedMode : modes[0];
  const resolved = resolveAttackWeapon(content, character, weaponId, mode);
  const weapon = resolved?.def;
  const volleyError = enc ? openingVolleyError(enc, characterId, Boolean(weapon?.ranged), resolved?.enchanted.includes("hollow-steel")) : null;
  const foes = enc?.foes.filter((f) => !f.out) ?? [];
  const engagedFoes = foes.filter((f) => f.engaged.includes(characterId));
  const target = foes.find((f) => f.uid === targetUid) ?? engagedFoes[0] ?? (enc ? foes[0] : undefined);
  const targetAdv = target ? content.adversaries.find((a) => a.id === target.adversaryId) : undefined;
  const cleaving = Boolean(!weapon?.ranged && target && enc?.cleaving[characterId]?.weaponId === weaponId && enc.cleaving[characterId].round === enc.round && enc.cleaving[characterId].defeated !== target.uid && target.engaged.includes(characterId));
  const has = (id: string) => character.virtues.some((v) => v.id === id);
  const companyInspired = Boolean(enc && enc.inspired === enc.round);
  const situation = enc
    ? {
        situation: enc.modifier || undefined,
        royalty: companyInspired || undefined,
        inDark: (enc.light === "darkness" && has("dark-for-dark-business")) || undefined,
        inForest: enc.forest || undefined,
      }
    : undefined;
  const label = (ref: string) => {
    if (ref === weaponId && ref === "unarmed" && mode === "thrown") return t("combat.thrownStone");
    const r = resolveWeapon(content, character, ref);
    return r?.famous ? `★ ${r.famous.name}` : r ? localName(r.def, locale) : ref;
  };
  const toggleCondition = (c: Condition) =>
    run({ type: "setCombat", conditions: conditions.includes(c) ? conditions.filter((x) => x !== c) : [...conditions, c] });
  const stances = STANCES.filter((s) => s !== "skirmish" || character.striderMode);
  const tasks = (Object.keys(TASK_STANCE) as CombatTask[]).filter((task) => {
    if (task === "battle") return true;
    if (task === "riddle") return stance === "forward" && targetAdv && hasAbility(targetAdv, "dull-witted");
    if (task === "waver") return stance === "defensive" && targetAdv && hasAbility(targetAdv, "wavering");
    return TASK_STANCE[task] === stance;
  });
  const companions = party.filter((p) => p.id !== characterId && !enc?.escaped.includes(p.id));

  const openAttack = (escape = false) => openRoll({
    request: {
      kind: "attack", weaponId, mode, parry: targetAdv ? targetAdv.parry : parry,
      targetMight: targetAdv ? targetAdv.might : might, twoHanded: mode === "thrown" ? false : twoHanded, bane,
      engagedBy: engagedBy(enc, characterId), rallied: rallied(enc, stance),
      snakeLike: target?.snakeLike || Boolean(targetAdv && hasAbility(targetAdv, "wind-like-speed")),
      round: enc?.round, battle: enc?.battleAttack[characterId], cleaving: escape ? false : cleaving, escape,
    },
    purpose: { kind: "plain" },
    label: t(escape ? "combat.escapeWith" : "combat.attackWith", { weapon: label(weaponId) }) + ` (${t(`combat.modes.${mode}`)})` + (target ? ` → ${target.name}` : ""),
    defaults: situation,
    target: target ? { uid: target.uid, name: target.name, flame: flameOf(targetAdv) } : undefined,
  });

  const openTask = (task: CombatTask, royalty = false) => {
    // Gain Ground uses ATHLETICS or SCAN: take the better one.
    const skill = task === "gainGround" && character.skills.scan > character.skills.athletics ? "scan" : TASK_SKILL[task];
    openRoll({
      request: { kind: "skill", skill, task },
      purpose: { kind: "task", task, royalty, weaponId, targetId: task === "protect" ? protectId || companions[0]?.id : undefined, foeUid: task === "riddle" || task === "waver" ? target?.uid : undefined },
      label: t(`tasks.names.${task}`),
      defaults: situation,
    });
  };

  if (enc?.escaped.includes(characterId)) return <section className={panel}><h2 className="font-display text-xl">{t("combat.title")}</h2><p role="status">{t("combat.escaped")}</p></section>;

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl">{t("combat.title")}</h2>
        {enc && (
          <span className="text-sm text-blood">
            {enc.name && `${enc.name} · `}
            {enc.round === 0 ? t("combat.volleys") : t("combat.round", { round: enc.round })}
            {enc.modifier !== 0 && ` · ${enc.modifier > 0 ? `+${enc.modifier}d` : `${enc.modifier}d`}`}
            {companyInspired && ` · ${t("virtues.companyInspired")}`}
          </span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1 text-sm" role="group" aria-label={t("combat.stance")}>
        <span className="mr-1 font-semibold">{t("combat.stance")}</span>
        {stances.map((s) => (
          <Chip key={s} selected={stance === s} disabled={busy} onClick={() => run({ type: "setCombat", stance: stance === s ? "" : s })}>
            {t(`stances.${s}`)}
          </Chip>
        ))}
      </div>
      {stance && <p className="mt-1 text-xs text-ink/70">{t(`stanceHelp.${stance}`)}</p>}

      <div className="mt-2 flex flex-wrap items-center gap-1 text-xs" role="group" aria-label={t("combat.conditions")}>
        {CONDITIONS.map((c) => (
          <Chip key={c} selected={conditions.includes(c)} disabled={busy} onClick={() => toggleCondition(c)}>
            {t(`conditions.${c}`)}
          </Chip>
        ))}
      </div>

      {character.state.pending.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1 rounded-md border border-blood/40 bg-blood/5 p-2 text-sm" aria-label={t("pending.title")}>
          {character.state.pending.map((test, index) => (
            <li key={index} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {test.kind === "protection"
                  ? t("pending.protection", { injury: test.injury })
                  : t("pending.shadow", { points: test.points, source: t(`shadow.sources.${test.source}`) })}
                {test.from && <span className="text-ink/60"> · {test.from}</span>}
                {test.kind === "protection" && test.illFavoured && <span className="text-blood"> · {t("pending.illFavoured")}</span>}
              </span>
              <button
                type="button"
                className={primary}
                onClick={() =>
                  openRoll({
                    request: test.kind === "protection" ? { kind: "protection", injury: test.injury, illFavoured: test.illFavoured, weary: test.weary } : { kind: "shadow", source: test.source, illFavoured: test.illFavoured },
                    purpose: { kind: "pending", index, test },
                    label: test.kind === "protection" ? t("combat.protection", { dice: derived.protection }) : t("shadow.testLabel", { source: t(`shadow.sources.${test.source}`) }),
                    defaults: situation && { royalty: situation.royalty, inDark: situation.inDark },
                  })
                }
              >
                {t("pending.roll")}
              </button>
              {test.kind === "protection" && has("hound-of-mirkwood") && !character.state.houndWounded && (
                <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "houndTakesBlow", index })}>
                  {t("hound.takeBlow")}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col">
          {t("combat.weapon")}
          <SearchableSelect className={input} value={weaponId} onChange={(e) => { setWeaponId(e.target.value); setSelectedMode(undefined); setTwoHanded(false); }}>
            {refs.map((w) => (
              <option key={w} value={w}>
                {label(w)}
              </option>
            ))}
          </SearchableSelect>
        </label>
        {modes.length > 1 && <label className="flex flex-col">{t("combat.mode")}
          <SearchableSelect className={input} value={mode} onChange={(event) => { setSelectedMode(event.target.value as AttackMode); setTwoHanded(false); }}>
            {modes.map((value) => <option key={value} value={value}>{t(`combat.modes.${value}`)}</option>)}
          </SearchableSelect>
        </label>}
        {enc && foes.length > 0 ? (
          <label className="flex flex-col">
            {t("combat.target")}
            <SearchableSelect className={input} value={target?.uid ?? ""} onChange={(e) => setTargetUid(e.target.value)}>
              {foes.map((f) => (
                <option key={f.uid} value={f.uid}>
                  {f.name}
                  {f.engaged.includes(characterId) ? " ⚔" : ""}
                </option>
              ))}
            </SearchableSelect>
          </label>
        ) : (
          <>
            <NumberField label={t("combat.targetParry")} value={parry} onChange={setParry} />
            <NumberField label={t("combat.targetMight")} value={might} onChange={setMight} min={1} />
          </>
        )}
        {weapon?.grip === "versatile" && (
          <label className="flex items-center gap-1 pb-2">
            <input type="checkbox" className="h-4 w-4" checked={twoHanded} onChange={(e) => setTwoHanded(e.target.checked)} />
            {t("combat.twoHanded")}
          </label>
        )}
        {resolved?.famous && resolved.famous.banes.length > 0 && (
          <label className="flex items-center gap-1 pb-2">
            <input type="checkbox" className="h-4 w-4" checked={bane} onChange={(e) => setBane(e.target.checked)} />
            {t("combat.bane")}
          </label>
        )}
        <button
          type="button"
          className={primary}
          disabled={busy || Boolean(volleyError) || (stance === "skirmish" && !weapon?.ranged) || Boolean(enc && enc.round > 0 && enc.mainActions.includes(characterId) && !cleaving)}
          onClick={() => openAttack()}
        >
          {t(cleaving ? "combat.cleaving" : "combat.attack")}
        </button>
        {character.striderMode && stance === "skirmish" && <button type="button" className={btn} disabled={busy || !weapon?.ranged || !target || !enc?.instanceId || enc.round === 0 || enc.mainActions.includes(characterId) || character.state.pending.some((test) => test.kind === "protection")} onClick={() => openAttack(true)}>{t("combat.escape")}</button>}
      </div>
      {enc?.round === 0 && <p role="status" className="mt-2 text-sm text-blood">{te(volleyError ?? "openingVolleys")}</p>}
      {enc && enc.round > 0 && enc.mainActions.includes(characterId) && <p role="status" className="mt-2 text-sm text-blood">{te("mainActionUsed")}</p>}
      {character.state.attackBonus > 0 && <p className="mt-1 text-xs text-blood">{t("combat.prepared", { dice: character.state.attackBonus })}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {tasks.map((task) => (
          <button key={task} type="button" className={btn} disabled={busy || enc?.round === 0 || Boolean(task === "battle" && enc?.mainActions.includes(characterId))} onClick={() => openTask(task)}>
            {t(`tasks.names.${task}`)}
          </button>
        ))}
        {enc && onEncounter && stance === "open" && virtueUsesLeft(character, "royalty-revealed") > 0 && (
          <button
            type="button"
            className={btn}
            disabled={busy || enc.round === 0}
            onClick={() => openTask("rally", true)}
          >
            {t("virtues.royaltyButton")}
          </button>
        )}
        {stance === "defensive" && companions.length > 0 && (
          <SearchableSelect className={input} value={protectId || companions[0].id} onChange={(e) => setProtectId(e.target.value)} aria-label={t("tasks.protectWho")}>
            {companions.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </SearchableSelect>
        )}
      </div>
      {stance === "rearward" && has("deadly-archery") && resolved?.def.id === "bow" && <p className="mt-1 text-xs text-blood">{t("virtues.deadlyArchery")}</p>}
      {stance === "forward" && has("baruk-khazad") && <p className="mt-1 text-xs text-blood">{t("virtues.barukHint")}</p>}
      {has("small-folk") && <p className="mt-1 text-xs text-ink/60">{t("virtues.smallFolk")}</p>}
      {has("hound-of-mirkwood") && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink/60">
          {t(character.state.houndWounded ? "hound.away" : "hound.withYou")}
          {character.state.houndWounded && (
            <button type="button" className="underline" disabled={busy} onClick={() => run({ type: "houndRecovered" })}>
              {t("hound.recovered")}
            </button>
          )}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-end gap-2 text-sm">
        <NumberField label={t("combat.injuryTn")} value={injury} onChange={setInjury} />
        <button
          type="button"
          className={btn}
          onClick={() => openRoll({ request: { kind: "protection", injury }, purpose: { kind: "plain" }, label: t("combat.protection", { dice: derived.protection }) })}
        >
          {t("combat.protection", { dice: derived.protection })}
        </button>
        {character.state.lastDamage > 0 && !conditions.includes("knocked-back") && (
          <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "knockback" })}>
            {t("combat.knockback", { points: knockbackRecovery(character) })}
          </button>
        )}
        {(stance || conditions.length > 0) && (
          <button type="button" className="text-xs underline" disabled={busy} onClick={() => run({ type: "endCombat" })}>
            {t("combat.clear")}
          </button>
        )}
      </div>
      <p className="mt-2 text-xs text-ink/60">{t("combat.help")}</p>
    </section>
  );
}

function NumberField({ label, value, onChange, min = 0, max = 40 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <label className="flex flex-col">
      {label}
      <input
        inputMode="numeric"
        className={`${input} w-20 text-center`}
        value={value}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
          onChange(Number.isFinite(n) ? Math.max(min, Math.min(n, max)) : min);
        }}
      />
    </label>
  );
}
