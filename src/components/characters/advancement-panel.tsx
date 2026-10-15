"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, MAX_PROFICIENCY, MAX_SKILL, SKILLS_BY_ATTRIBUTE, skillAttribute, type Attribute, type SkillId } from "@/rules/constants";
import type { Character } from "@/rules/character";
import { advancementCost, availableVirtues, dormantFamous, EXPERIENCE_COST, MAX_RANK, SESSION_POINTS, validateAdvancement, type Advancement } from "@/rules/advancement";
import { qualityDef } from "@/rules/treasure";
import { localName, localText } from "@/lib/localize";
import { Chip, OptionCard, Section } from "@/components/ui/choice";
import { advanceCharacter, awardPoints } from "@/app/characters/actions";

type VirtueChoice = { id: string; skills?: SkillId[]; attribute?: Attribute };

export function AdvancementPanel({
  id,
  character,
  content,
  onChange,
}: {
  id: string;
  character: Character;
  content: CoreContent;
  onChange: (c: Character) => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [phaseId, setPhaseId] = useState(character.fellowship?.id);
  const [skills, setSkills] = useState<SkillId[]>([]);
  const [profs, setProfs] = useState<(typeof COMBAT_PROFICIENCIES)[number][]>([]);
  const [rankKind, setRankKind] = useState<"" | "valour" | "wisdom">("");
  const [virtue, setVirtue] = useState<VirtueChoice>({ id: "" });
  const [reward, setReward] = useState({ id: "", target: "" });
  /** Instead of a Reward: awaken the next quality of this famous item (p. 164). */
  const [awakenUid, setAwakenUid] = useState("");
  const [error, setError] = useState(false);
  const [pending, startTransition] = useTransition();
  const dormant = dormantFamous(character);

  const advancement: Advancement = useMemo(
    () => ({
      phaseId,
      skills,
      proficiencies: profs,
      rank:
        rankKind === "valour"
          ? awakenUid
            ? { kind: "valourQuality", uid: awakenUid }
            : { kind: "valour", reward }
          : rankKind === "wisdom"
            ? { kind: "wisdom", virtue }
            : undefined,
    }),
    [skills, profs, rankKind, reward, virtue, awakenUid, phaseId],
  );
  const cost = advancementCost(character, advancement);
  const issues = validateAdvancement(content, character, advancement);
  const nothingChosen = skills.length === 0 && profs.length === 0 && !rankKind;

  const reset = () => {
    setSkills([]);
    setProfs([]);
    setRankKind("");
    setVirtue({ id: "" });
    setReward({ id: "", target: "" });
    setAwakenUid("");
  };

  const award = (skill: number, adventure: number) =>
    startTransition(async () => {
      const res = await awardPoints(id, { skill, adventure });
      setError(!res.ok);
      if (res.character) onChange(res.character);
    });

  const apply = () =>
    startTransition(async () => {
      const res = await advanceCharacter(id, advancement);
      setError(!res.ok);
      if (res.character) {
        onChange(res.character);
        reset();
        setOpen(false);
      }
    });

  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  const rewardDef = content.rewards.find((r) => r.id === reward.id);
  const rewardTargets: { value: string; label: string }[] = [];
  if (rewardDef) {
    if (rewardDef.appliesTo.includes("weapon"))
      for (const w of character.gear.weapons) rewardTargets.push({ value: w, label: localName(content.weapons.find((x) => x.id === w)!, locale) });
    if (rewardDef.appliesTo.includes("armour") && character.gear.armour)
      rewardTargets.push({ value: "armour", label: localName(content.armour.find((a) => a.id === character.gear.armour)!, locale) });
    if (rewardDef.appliesTo.includes("helm") && character.gear.helm) rewardTargets.push({ value: "helm", label: t("characters.wizard.helm") });
    if (rewardDef.appliesTo.includes("shield") && character.gear.shield)
      rewardTargets.push({ value: "shield", label: localName(content.shields.find((s) => s.id === character.gear.shield)!, locale) });
  }
  const virtueDef = content.virtues.find((v) => v.id === virtue.id);
  const btn = "rounded-md border border-ink/30 px-3 py-1.5 text-sm disabled:opacity-40";

  return (
    <section className="rounded-lg border border-gold/50 bg-parchment-light p-3">
      <h2 className="font-display text-xl">{t("advancement.title")}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span>
          {t("advancement.skillPoints")} <strong className="font-display text-lg">{character.skillPoints}</strong>
        </span>
        <span>
          {t("advancement.adventurePoints")} <strong className="font-display text-lg">{character.adventurePoints}</strong>
        </span>
        <button type="button" className={btn} disabled={pending} onClick={() => award(SESSION_POINTS, SESSION_POINTS)}>
          {t("advancement.endSession", { points: SESSION_POINTS })}
        </button>
        <button type="button" className={btn} disabled={pending || character.skillPoints === 0} onClick={() => award(-1, 0)} aria-label={t("advancement.removeSkillPoint")}>
          −1 SP
        </button>
        <button type="button" className={btn} disabled={pending || character.adventurePoints === 0} onClick={() => award(0, -1)} aria-label={t("advancement.removeAdventurePoint")}>
          −1 AP
        </button>
      </div>

      <p className="mt-2 text-sm">{t(character.fellowship?.open ? "fellowship.phaseOpen" : "fellowship.phaseClosed")}</p>
      <button type="button" disabled={!character.fellowship?.open} onClick={() => { if (!open) { setPhaseId(character.fellowship?.id); reset(); } setOpen(!open); }} aria-expanded={open} className="mt-3 rounded-md bg-blood px-4 py-2 font-display text-parchment disabled:opacity-40">
        {open ? t("advancement.close") : t("advancement.open")}
      </button>

      {open && (
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-sm text-ink/70">{t("advancement.help")}</p>

          <Section title={t("advancement.training", { cost: cost.skillCost, have: character.skillPoints })}>
            <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-3">
              {ATTRIBUTES.map((a) => (
                <ul key={a}>
                  {SKILLS_BY_ATTRIBUTE[a].map((s) => {
                    const r = character.skills[s];
                    return (
                      <li key={s}>
                        <label className="flex items-center justify-between gap-2 border-b border-ink/10 py-1 text-sm">
                          <span>
                            <input type="checkbox" className="mr-2 h-4 w-4 align-middle" disabled={!character.fellowship?.open || character.fellowship.skills.includes(s) || r >= MAX_SKILL} checked={skills.includes(s)} onChange={() => setSkills((l) => toggle(l, s))} />
                            {t(`terms.skills.${s}`)} {r}→{Math.min(r + 1, MAX_SKILL)}
                          </span>
                          <span className="text-xs text-ink/60">{r < MAX_SKILL ? EXPERIENCE_COST[r + 1] : "—"}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ))}
            </div>
          </Section>

          <Section title={t("advancement.growth", { cost: cost.adventureCost, have: character.adventurePoints })}>
            <ul className="grid grid-cols-2 gap-x-6 sm:grid-cols-4">
              {COMBAT_PROFICIENCIES.map((p) => {
                const r = character.proficiencies[p];
                return (
                  <li key={p}>
                    <label className="flex items-center justify-between gap-2 border-b border-ink/10 py-1 text-sm">
                      <span>
                        <input type="checkbox" className="mr-2 h-4 w-4 align-middle" disabled={!character.fellowship?.open || character.fellowship.proficiencies.includes(p) || r >= MAX_PROFICIENCY} checked={profs.includes(p)} onChange={() => setProfs((l) => toggle(l, p))} />
                        {t(`terms.proficiencies.${p}`)} {r}→{Math.min(r + 1, MAX_PROFICIENCY)}
                      </span>
                      <span className="text-xs text-ink/60">{r < MAX_PROFICIENCY ? EXPERIENCE_COST[r + 1] : "—"}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Chip selected={rankKind === ""} onClick={() => setRankKind("")}>
                {t("advancement.noRank")}
              </Chip>
              {(["valour", "wisdom"] as const).map((k) => {
                const current = k === "valour" ? character.valour : character.wisdom;
                return (
                  <Chip key={k} selected={rankKind === k} disabled={!character.fellowship?.open || character.fellowship.rank || current >= MAX_RANK} onClick={() => setRankKind(k)}>
                    {t(`characters.${k}`)} {current}→{current + 1} ({EXPERIENCE_COST[Math.min(current + 1, MAX_RANK)]})
                  </Chip>
                );
              })}
            </div>
            <p className="text-xs text-ink/60">{t("advancement.rankRule")}</p>
          </Section>

          {rankKind === "valour" && (
            <Section title={t("advancement.newReward")}>
              {dormant.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Chip selected={!awakenUid} onClick={() => setAwakenUid("")}>
                    {t("advancement.takeReward")}
                  </Chip>
                  {dormant.map((item) => {
                    const next = item.qualities.find((q) => !q.active)!;
                    const def = qualityDef(content, next.id)?.def;
                    return (
                      <Chip key={item.uid} selected={awakenUid === item.uid} onClick={() => setAwakenUid(item.uid)}>
                        {t("advancement.awaken", { item: item.name, quality: def ? localName(def, locale) : next.id })}
                      </Chip>
                    );
                  })}
                </div>
              )}
              {!awakenUid && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {content.rewards.map((r) => (
                    <OptionCard key={r.id} selected={reward.id === r.id} onClick={() => setReward({ id: r.id, target: "" })} title={localName(r, locale)}>
                      {localText(r, locale)}
                    </OptionCard>
                  ))}
                </div>
              )}
              {rewardDef && !awakenUid && (
                <SearchableSelect className="h-10 rounded-md border border-ink/30 bg-white/70 px-2" value={reward.target} onChange={(e) => setReward({ ...reward, target: e.target.value })}>
                  <option value="">{t("characters.wizard.rewardTarget")}</option>
                  {rewardTargets.map((x) => (
                    <option key={x.value} value={x.value}>
                      {x.label}
                    </option>
                  ))}
                </SearchableSelect>
              )}
            </Section>
          )}

          {rankKind === "wisdom" && (
            <Section title={t("advancement.newVirtue")}>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {availableVirtues(content, character, character.wisdom + 1).map((v) => (
                  <OptionCard
                    key={v.id}
                    selected={virtue.id === v.id}
                    onClick={() => setVirtue({ id: v.id })}
                    title={
                      <>
                        {localName(v, locale)}
                        {v.culture && <span className="ml-2 text-xs text-gold">{t("advancement.cultural")}</span>}
                      </>
                    }
                  >
                    {localText(v, locale)}
                  </OptionCard>
                ))}
              </div>
              {(virtueDef?.choice === "twoSkills" || virtueDef?.choice === "threeSkills" || virtueDef?.choice === "strengthSkills") && (
                <div className="flex flex-wrap gap-2">
                  {ATTRIBUTES.flatMap((a) => SKILLS_BY_ATTRIBUTE[a])
                    .filter((s) =>
                      virtueDef.choice === "twoSkills" ? true : virtueDef.choice === "strengthSkills" ? skillAttribute(s) === "strength" : character.skills[s] > 0,
                    )
                    .map((s) => {
                      const picked = virtue.skills ?? [];
                      const max = virtueDef.choice === "twoSkills" ? 2 : 3;
                      return (
                        <Chip key={s} selected={picked.includes(s)} disabled={!picked.includes(s) && picked.length >= max} onClick={() => setVirtue({ ...virtue, skills: toggle(picked, s) })}>
                          {t(`terms.skills.${s}`)}
                        </Chip>
                      );
                    })}
                </div>
              )}
              {virtueDef?.choice === "attribute" && (
                <div className="flex flex-wrap gap-2">
                  {ATTRIBUTES.map((a) => (
                    <Chip key={a} selected={virtue.attribute === a} onClick={() => setVirtue({ ...virtue, attribute: a })}>
                      {t(`terms.attributes.${a}`)} TN −1
                    </Chip>
                  ))}
                </div>
              )}
              {virtueDef?.choice === "skillPerAttribute" &&
                ATTRIBUTES.map((a) => (
                  <div key={a} className="flex flex-wrap items-center gap-2">
                    <span className="w-20 text-sm font-semibold">{t(`terms.attributes.${a}`)}</span>
                    {SKILLS_BY_ATTRIBUTE[a].map((s) => {
                      const picked = virtue.skills ?? [];
                      return (
                        <Chip
                          key={s}
                          selected={picked.includes(s)}
                          onClick={() => setVirtue({ ...virtue, skills: [...picked.filter((x) => skillAttribute(x) !== a), s] })}
                        >
                          {t(`terms.skills.${s}`)}
                        </Chip>
                      );
                    })}
                  </div>
                ))}
            </Section>
          )}

          {!nothingChosen && issues.length > 0 && (
            <ul role="alert" className="rounded-md border border-blood/40 bg-blood/5 p-3 text-sm text-blood">
              {issues.map((i, n) => (
                <li key={n}>{t(`advancement.issues.${i.code}` as never, (i.params ?? {}) as never)}</li>
              ))}
            </ul>
          )}
          {error && (
            <p role="alert" className="text-sm text-blood">
              {t("characters.saveError")}
            </p>
          )}
          <button
            type="button"
            disabled={pending || nothingChosen || issues.length > 0}
            onClick={apply}
            className="self-start rounded-md bg-blood px-6 py-2 font-display text-parchment disabled:opacity-50"
          >
            {t("advancement.apply")}
          </button>
        </div>
      )}
    </section>
  );
}
