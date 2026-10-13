"use client";

import { useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, SKILLS_BY_ATTRIBUTE, skillAttribute, type SkillId } from "@/rules/constants";
import { deriveStats, type Character } from "@/rules/character";
import { rollTest } from "@/rules/dice";
import { localName, localText } from "@/lib/localize";
import { ResultCard, type DiceT, type RollEntry } from "@/components/dice/dice-roller";
import { deleteCharacter, updateCharacterState } from "@/app/characters/actions";
import { createClient } from "@/lib/supabase/client";
import { postRoll } from "@/lib/roll-log";
import { AdvancementPanel } from "./advancement-panel";

type State = Character["state"];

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
  const td = useTranslations("dice");
  const locale = useLocale();
  const [character, setCharacter] = useState(initial);
  const [lastRoll, setLastRoll] = useState<RollEntry | null>(null);
  const [spendHope, setSpendHope] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [, startSaving] = useTransition();
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<State>>({});
  const rollCount = useRef(0);

  const d = deriveStats(content, character);
  const spellSkills = new Set(character.virtues.filter((v) => v.id === "broken-spells").flatMap((v) => v.skills ?? []));
  const culture = content.cultures.find((c) => c.id === character.cultureId)!;
  const calling = content.callings.find((c) => c.id === character.callingId);

  const patchState = (patch: Partial<State>) => {
    setCharacter((c) => ({ ...c, state: { ...c.state, ...patch } }));
    pending.current = { ...pending.current, ...patch };
    if (saveTimer.current) clearTimeout(saveTimer.current);
    // Debounced so rapid +/- taps become one write.
    saveTimer.current = setTimeout(() => {
      const toSave = pending.current;
      pending.current = {};
      startSaving(async () => {
        const res = await updateCharacterState(id, toSave);
        setSaveError(!res.ok);
      });
    }, 600);
  };

  const rollSkill = (skill: SkillId) => {
    const hopeSpent = spendHope && character.state.hope > 0;
    const options = {
      rating: character.skills[skill],
      tn: d.tn[skillAttribute(skill)],
      favoured: character.favouredSkills.includes(skill),
      spendHope: hopeSpent,
      weary: d.weary,
      miserable: d.miserable,
    };
    rollCount.current += 1;
    const result = rollTest(options);
    setLastRoll({ id: rollCount.current, options, result });
    if (campaignIds.length > 0) {
      const supabase = createClient();
      const label = t(`terms.skills.${skill}`) + (hopeSpent ? ` (+${td("spendHope")})` : "");
      for (const campaignId of campaignIds) void postRoll(supabase, { campaignId, characterId: id, label, options, result });
    }
    if (hopeSpent) {
      patchState({ hope: character.state.hope - 1 });
      setSpendHope(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="font-display text-3xl text-blood">{character.name}</h1>
          <p className="text-sm text-ink/70">
            {localName(culture, locale)}
            {calling && ` · ${localName(calling, locale)}`}
            {character.age && ` · ${t("characters.ageValue", { age: character.age })}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-1 text-xs">
          {d.weary && <Badge>{t("characters.weary")}</Badge>}
          {d.miserable && <Badge>{t("characters.miserable")}</Badge>}
          {character.state.wounded && <Badge>{t("characters.wounded")}</Badge>}
        </div>
      </header>

      {saveError && (
        <p role="alert" className="text-sm text-blood">
          {t("characters.saveError")}
        </p>
      )}

      <section className="grid grid-cols-3 gap-2 text-center">
        {ATTRIBUTES.map((a) => (
          <div key={a} className="rounded-lg border border-gold/50 bg-parchment-light p-2">
            <div className="text-xs uppercase tracking-wide text-ink/60">{t(`terms.attributes.${a}`)}</div>
            <div className="font-display text-2xl">{character.attributes[a]}</div>
            <div className="text-xs">TN {d.tn[a]}</div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tracker label={t("characters.endurance")} value={character.state.endurance} max={d.maxEndurance} onChange={(v) => patchState({ endurance: v })} t={td} />
        <Tracker label={t("characters.hope")} value={character.state.hope} max={d.maxHope} onChange={(v) => patchState({ hope: v })} t={td} />
        <Tracker label={t("characters.shadow")} value={character.state.shadow} max={d.maxHope} onChange={(v) => patchState({ shadow: v })} t={td} />
        <Tracker label={t("characters.fatigue")} value={character.state.fatigue} max={30} onChange={(v) => patchState({ fatigue: v })} t={td} />
      </section>

      <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-gold/40 bg-parchment-light p-3 text-sm">
        <span>
          {t("characters.parry")} <strong>{d.parry}{d.shieldParry ? ` (+${d.shieldParry})` : ""}</strong>
        </span>
        <span>
          {t("characters.protection")} <strong>{d.protection}d</strong>
        </span>
        <span>
          {t("characters.load")} <strong>{d.load + character.state.fatigue}</strong>
        </span>
        <span>
          {t("characters.shadowScars")} <strong>{character.state.shadowScars}</strong>
        </span>
        <label className="flex items-center gap-2">
          <input type="checkbox" className="h-5 w-5" checked={character.state.wounded} onChange={(e) => patchState({ wounded: e.target.checked })} />
          {t("characters.wounded")}
        </label>
        <span>
          {t("characters.valour")} <strong>{character.valour}</strong> · {t("characters.wisdom")} <strong>{character.wisdom}</strong>
        </span>
        <span>
          {t("characters.treasure")} <strong>{character.treasure}</strong>
        </span>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h2 className="font-display text-xl">{t("characters.skills")}</h2>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={spendHope} disabled={character.state.hope === 0} onChange={(e) => setSpendHope(e.target.checked)} />
            {td("spendHope")}
          </label>
        </div>
        <p className="mb-2 text-xs text-ink/60">{t("characters.tapToRoll")}</p>
        <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-3">
          {ATTRIBUTES.map((a) => (
            <ul key={a}>
              {SKILLS_BY_ATTRIBUTE[a].map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => rollSkill(s)}
                    className="flex w-full items-center justify-between gap-2 border-b border-ink/10 py-1.5 text-left text-sm hover:bg-gold/10"
                  >
                    <span className={character.favouredSkills.includes(s) ? "font-semibold text-blood" : ""}>
                      {character.favouredSkills.includes(s) && "★ "}
                      {t(`terms.skills.${s}`)}
                      {spellSkills.has(s) && (
                        <span className="ml-1 text-gold" title={t("characters.brokenSpellsMark")}>
                          ᛝ
                        </span>
                      )}
                    </span>
                    <span className="tracking-widest">
                      {"◆".repeat(character.skills[s])}
                      <span className="text-ink/20">{"◇".repeat(Math.max(0, 6 - character.skills[s]))}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </section>

      {lastRoll && (
        <div className="sticky bottom-2 z-10">
          <ResultCard entry={lastRoll} t={td} large />
        </div>
      )}

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <h2 className="mb-2 font-display text-xl">{t("characters.combatProficiencies")}</h2>
          <ul className="text-sm">
            {COMBAT_PROFICIENCIES.filter((p) => character.proficiencies[p] > 0).map((p) => (
              <li key={p} className="flex justify-between border-b border-ink/10 py-1">
                {t(`terms.proficiencies.${p}`)} <span className="tracking-widest">{"◆".repeat(character.proficiencies[p])}</span>
              </li>
            ))}
          </ul>
          <h3 className="mb-1 mt-3 font-display">{t("characters.warGear")}</h3>
          <ul className="text-sm">
            {character.gear.weapons.map((wid) => {
              const w = content.weapons.find((x) => x.id === wid);
              if (!w) return null;
              const rewards = character.rewards.filter((r) => r.target === wid);
              return (
                <li key={wid} className="border-b border-ink/10 py-1">
                  <strong>{localName(w, locale)}</strong>{" "}
                  {t("characters.weaponStats", {
                    damage: w.damage + (rewards.some((r) => r.id === "grievous") ? 1 : 0),
                    injury: [w.injury, w.injury2h].filter((x) => x != null).map((x) => x! + (rewards.some((r) => r.id === "fell") ? 2 : 0)).join("/") || "—",
                    load: w.load,
                  })}
                  {rewards.length > 0 && <span className="text-gold"> · {rewards.map((r) => localName(content.rewards.find((x) => x.id === r.id)!, locale)).join(", ")}</span>}
                </li>
              );
            })}
            {character.gear.armour && (
              <li className="border-b border-ink/10 py-1">{localName(content.armour.find((a) => a.id === character.gear.armour)!, locale)}</li>
            )}
            {character.gear.helm && <li className="border-b border-ink/10 py-1">{t("characters.wizard.helm")}</li>}
            {character.gear.shield && (
              <li className="border-b border-ink/10 py-1">{localName(content.shields.find((s) => s.id === character.gear.shield)!, locale)}</li>
            )}
          </ul>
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
            {calling && (
              <div>
                <dt className="font-semibold">{t("characters.shadowPath")}</dt>
                <dd>{localName(calling.shadowPath, locale)}</dd>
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

      <AdvancementPanel id={id} character={character} content={content} onChange={setCharacter} />

      <form
        action={() => deleteCharacter(id)}
        onSubmit={(e) => {
          if (!confirm(t("characters.confirmDelete", { name: character.name }))) e.preventDefault();
        }}
        className="mt-6 border-t border-ink/10 pt-4"
      >
        <button type="submit" className="text-sm text-blood underline">
          {t("characters.delete")}
        </button>
      </form>
    </div>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-blood px-2 py-0.5 font-semibold text-parchment">{children}</span>;
}

function Tracker({
  label,
  value,
  max,
  onChange,
  t,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (v: number) => void;
  t: DiceT;
}) {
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
