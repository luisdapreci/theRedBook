"use client";

import { useRollInput } from "@/components/dice/roll-input";
import { majorEventFor } from "@/rules/lifepath";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useMemo, useRef, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent, Culture } from "@/content/schemas";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, SKILLS_BY_ATTRIBUTE, type CombatProficiency, type SkillId } from "@/rules/constants";
import {
  baseAttributes,
  blessingAddsAttribute,
  usefulItemAllowance,
  baseProficiencies,
  baseSkills,
  heirloomAllowance,
  previousExperiencePoints,
  previousExperienceSpent,
  startingStandard,
  startingFavoured,
  masterySkillOptions,
  validateCreation,
  weaponAllowed,
  type Creation,
  type CreationIssue,
  type HeirContext,
} from "@/rules/creation";
import { createCharacter, deriveStats, type Character } from "@/rules/character";
import { EVENT_SKILLS, EVENT_TN } from "@/rules/lifepath";
import { MAJOR_EVENTS, SKILLS } from "@/rules/constants";
import { applyHeirlooms, heirContext, validateInheritedGear } from "@/rules/heir";
import { localName, localText } from "@/lib/localize";
import { Chip, OptionCard, Section } from "@/components/ui/choice";
import { RankPips } from "@/components/ui/rank-pips";
import { FavouredMark } from "@/components/ui/favoured-mark";
import { SheetBanner } from "@/components/ornaments";
import { createCharacterAction, createPregenCharacter } from "@/app/characters/actions";

export function PregenPicker({ templates }: { templates: { id: string; name: string; document: string; page: number; tnBase: number; notes?: string }[] }) {
  const t = useTranslations("characters");
  const [selected, setSelected] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const documents = [...new Set(templates.map((template) => template.document))];
  const notes = templates.find((template) => template.id === selected)?.notes;
  return <section className="mb-5 border-b border-gold/50 pb-4">
    <h2 className="font-display text-lg">{t("pregens.title")}</h2>
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <label className="flex min-w-0 flex-1 flex-col text-sm">{t("pregens.hero")}
        <SearchableSelect className="h-10 w-full rounded-md border border-ink/30 bg-white/70 px-2" value={selected} disabled={pending} onChange={(event) => { setSelected(event.target.value); setFailed(false); }}>
          <option value="">{t("pregens.choose")}</option>
          {documents.map((document) => <optgroup key={document} label={document}>{templates.filter((template) => template.document === document).map((template) => <option key={template.id} value={template.id}>{template.name} (TN {template.tnBase})</option>)}</optgroup>)}
        </SearchableSelect>
      </label>
      <button type="button" className="h-10 rounded-md bg-blood px-3 font-display text-parchment disabled:opacity-40" disabled={!selected || pending} onClick={() => startTransition(async () => { const result = await createPregenCharacter(selected); setFailed(!result.ok); })}>{t(pending ? "saving" : "pregens.create")}</button>
    </div>
    {notes && <p className="mt-2 text-sm text-ink/70">{notes}</p>}
    {failed && <p role="alert" className="mt-2 text-sm text-blood">{t("issues.saveFailed")}</p>}
  </section>;
}

const STEPS = ["culture", "attributes", "skills", "calling", "experience", "gear", "virtues", "review"] as const;
type Step = (typeof STEPS)[number];

const STEP_FIELDS: Record<Step, string[]> = {
  culture: ["cultureId"],
  attributes: ["kingsOfMenAttribute", "backstory"],
  skills: ["cultureFavouredSkill", "cultureProficiency", "extraProficiency", "distinctiveFeatures"],
  calling: ["callingId", "callingFavouredSkills", "enemyLore"],
  experience: ["previousExperience", "heir", "majorEvent"],
  gear: ["weapons", "armour", "shield", "usefulItems"],
  virtues: ["virtue", "reward"],
  review: ["name"],
};

const ENEMY_LORE = ["evil-men", "orcs", "spiders", "trolls", "wargs", "undead"] as const;
const MAX_PE_SKILL = 4;
const MAX_PE_PROFICIENCY = 3;

type Parent = { id: string; character: Character };

const randomInt = (n: number) => {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] % n;
};

function defaultsFor(culture: Culture, striderMode: boolean, parent?: Parent): Creation {
  const [first] = culture.combatProficiencyOptions;
  return {
    name: "",
    cultureId: culture.id,
    attributeSet: 0,
    cultureFavouredSkill: culture.favouredSkillOptions[0],
    cultureProficiency: first,
    extraProficiency: COMBAT_PROFICIENCIES.find((p) => !culture.combatProficiencyOptions.includes(p))!,
    distinctiveFeatures: [],
    callingId: "",
    callingFavouredSkills: [],
    skillRaises: {},
    proficiencyRaises: {},
    weapons: [],
    armour: null,
    helm: false,
    shield: null,
    usefulItems: [],
    virtue: { id: "" },
    reward: { id: "", target: "" },
    striderMode,
    heir: parent ? { of: parent.id, heritageSkill: parent.character.favouredSkills[0], heirlooms: [] } : undefined,
  };
}

export function CreationWizard({ content, parent }: { content: CoreContent; parent?: Parent }) {
  const t = useTranslations();
  const locale = useLocale();
  const [step, setStep] = useState<Step>("culture");
  const [strider, setStrider] = useState(parent?.character.striderMode ?? false);
  const [draft, setDraft] = useState<Creation | null>(null);
  const cultureInput = useRollInput({ draft, strider });
  const [serverIssues, setServerIssues] = useState<CreationIssue[]>([]);
  const [saving, startSaving] = useTransition();
  const heirRequest = useRef<string | null>(null);
  const heir = useMemo(() => (parent ? heirContext(content, parent.character) : undefined), [content, parent]);

  const culture = draft ? content.cultures.find((c) => c.id === draft.cultureId) : undefined;
  const issues = useMemo(() => {
    if (!draft) return [{ field: "cultureId", code: "required" }] as CreationIssue[];
    const list = validateCreation(content, draft, heir);
    if (parent && draft.heir && list.length === 0) list.push(...validateInheritedGear(content, applyHeirlooms(createCharacter(content, draft, heir), parent.character, draft.heir.heirlooms)));
    if (!draft.name.trim()) list.push({ field: "name", code: "required" });
    if (draft.distinctiveFeatures.length < 2) list.push({ field: "distinctiveFeatures", code: "required" });
    return list;
  }, [content, draft, heir, parent]);

  const stepIssues = (s: Step) => issues.filter((i) => STEP_FIELDS[s].includes(i.field));
  const index = STEPS.indexOf(step);
  const canAdvance = stepIssues(step).length === 0;
  const issueKey = (issue: CreationIssue) => {
    if (issue.field === "name" && !draft?.name.trim()) return "nameRequired";
    if (issue.field === "callingFavouredSkills" && (draft?.callingFavouredSkills.length ?? 0) < 2) return "chooseCallingSkills";
    if (issue.field === "distinctiveFeatures" && (draft?.distinctiveFeatures.length ?? 0) < 2) return "chooseFeatures";
    if (issue.field === "callingId" && !draft?.callingId) return "chooseCalling";
    if (issue.field === "virtue" && !draft?.virtue.id) return "chooseVirtue";
    if (issue.field === "reward" && !draft?.reward.id) return "chooseReward";
    return issue.code;
  };

  const update = (patch: Partial<Creation>) => setDraft((d) => {
    if (!d) return d;
    const next = { ...d, ...patch };
    if (next.virtue.id === "mastery") {
      const options = masterySkillOptions(next, heir);
      next.virtue = { ...next.virtue, skills: next.virtue.skills?.filter((s) => options.includes(s)) };
    }
    return next;
  });

  const save = () =>
    startSaving(async () => {
      if (!draft) return;
      if (parent && !heirRequest.current) {
        const key = `heir-request:${parent.id}`;
        try {
          heirRequest.current = localStorage.getItem(key) ?? crypto.randomUUID();
          localStorage.setItem(key, heirRequest.current);
        } catch { heirRequest.current ??= crypto.randomUUID(); }
      }
      try {
        const result = await createCharacterAction(draft, heirRequest.current ?? undefined);
        setServerIssues(result?.issues ?? []);
      } catch (error) {
        if (error && typeof error === "object" && "digest" in error && String(error.digest).startsWith("NEXT_REDIRECT")) throw error;
        setServerIssues([{ field: "heir", code: "saveFailed" }]);
      }
    });

  return (
    <div className="flex flex-col gap-4">
      {cultureInput.controls}{cultureInput.dialog}
      <ol className="flex gap-1 overflow-x-auto pb-1 text-xs" aria-label={t("characters.wizard.progress")}>
        {STEPS.map((s, i) => (
          <li key={s}>
            <button
              type="button"
              disabled={!draft || i > index}
              onClick={() => setStep(s)}
              aria-current={s === step ? "step" : undefined}
              className={`whitespace-nowrap rounded-full border px-2 py-1 ${
                s === step ? "border-blood bg-blood text-parchment" : i < index ? "border-blood/50" : "border-ink/20 text-ink/50"
              }`}
            >
              {i + 1}. {t(`characters.wizard.steps.${s}`)}
            </button>
          </li>
        ))}
      </ol>

      {draft && (
        <SheetBanner cultureId={draft.cultureId}>
          {draft.name.trim() ? (
            <p className={`truncate font-display text-blood ${draft.name.length > 20 ? "text-base sm:text-2xl" : "text-xl sm:text-3xl"}`}>{draft.name}</p>
          ) : (
            <p className="font-display text-xs uppercase tracking-widest text-rubric/60 sm:text-sm">{t("characters.wizard.name")}</p>
          )}
        </SheetBanner>
      )}

      {step === "culture" && (
        <div className="flex flex-col gap-3">
          <label className="flex items-start gap-2 rounded-lg border border-gold/50 bg-parchment-light p-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 h-5 w-5"
              checked={strider}
              onChange={(e) => {
                setStrider(e.target.checked);
                update({ striderMode: e.target.checked });
              }}
            />
            <span>
              <strong>{t("characters.wizard.strider")}</strong> — {t("characters.wizard.striderHelp")}
            </span>
          </label>
          <button
            type="button"
            onClick={() => {
              const ids = content.lifepaths.cultures;
              cultureInput.run(() => randomInt(ids.length), async (ask) => (await ask({ success: 1 })).successDice[0] - 1, (index) => {
                const c = content.cultures.find((x) => x.id === ids[index]);
                if (!c) throw new RangeError("No culture for entered die");
                setDraft(defaultsFor(c, strider, parent));
              });
            }}
            className="self-start text-sm underline"
          >
            {t("characters.wizard.lifepath.rollCulture")}
          </button>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {content.cultures.map((c) => (
              <OptionCard
                key={c.id}
                selected={draft?.cultureId === c.id}
                onClick={() => setDraft(defaultsFor(c, strider, parent))}
                title={localName(c, locale)}
              >
                <strong>{localName(c.blessing, locale)}:</strong> {localText(c.blessing, locale)}
                <div className="mt-1 text-xs text-ink/60">
                  {t(`terms.standards.${c.standardOfLiving}`)} · {t("characters.sourcePage", { page: c.source.page })}
                </div>
              </OptionCard>
            ))}
          </div>
        </div>
      )}

      {draft && culture && step === "attributes" && (
        <>
          <BackstorySection content={content} culture={culture} draft={draft} update={update} />
          <AttributesStep culture={culture} draft={draft} update={update} />
        </>
      )}
      {draft && culture && step === "skills" && (
        <SkillsStep content={content} culture={culture} draft={draft} update={update} />
      )}
      {draft && step === "calling" && <CallingStep content={content} draft={draft} update={update} />}
      {draft && culture && step === "experience" && (
        <>
          {parent && heir && <HeirStep content={content} parent={parent.character} heir={heir} draft={draft} update={update} />}
          <MajorEventSection content={content} draft={draft} update={update} heir={heir} />
          <ExperienceStep culture={culture} draft={draft} update={update} heir={heir} points={previousExperiencePoints(draft, heir)} />
        </>
      )}
      {draft && culture && step === "gear" && <GearStep content={content} culture={culture} draft={draft} update={update} heir={heir} />}
      {draft && step === "virtues" && <VirtuesStep content={content} draft={draft} update={update} heir={heir} />}
      {draft && culture && step === "review" && (
        <ReviewStep content={content} culture={culture} draft={draft} update={update} heir={heir} />
      )}

      {[...stepIssues(step), ...serverIssues].length > 0 && draft && (
        <ul role="alert" className="rounded-md border border-blood/40 bg-blood/5 p-3 text-sm text-blood">
          {[...stepIssues(step), ...serverIssues].map((i, n) => (
            <li key={n}>{t(`characters.issues.${issueKey(i)}` as never, (i.params ?? {}) as never)}</li>
          ))}
        </ul>
      )}

      <div className="sticky bottom-0 flex justify-between gap-2 border-t border-gold/40 bg-parchment/95 py-3">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => setStep(STEPS[index - 1])}
          className="h-11 rounded-md border border-ink/30 px-4 disabled:opacity-30"
        >
          {t("characters.wizard.back")}
        </button>
        {step === "review" ? (
          <button
            type="button"
            disabled={saving || issues.length > 0}
            onClick={save}
            className="h-11 rounded-md bg-blood px-6 font-display text-parchment disabled:opacity-50"
          >
            {saving ? t("characters.wizard.saving") : t("characters.wizard.save")}
          </button>
        ) : (
          <button
            type="button"
            disabled={!draft || !canAdvance}
            onClick={() => setStep(STEPS[index + 1])}
            className="h-11 rounded-md bg-blood px-6 font-display text-parchment disabled:opacity-50"
          >
            {t("characters.wizard.next")}
          </button>
        )}
      </div>
    </div>
  );
}

type StepProps = { draft: Creation; update: (p: Partial<Creation>) => void };

/** Character Lifepaths p. 3-8: a backstory fills in Attributes, Favoured Skill and Distinctive Features. */
function BackstorySection({ content, culture, draft, update }: StepProps & { content: CoreContent; culture: Culture }) {
  const t = useTranslations();
  const stories = content.lifepaths.backstories.filter((b) => b.culture === culture.id);
  const diceInput = useRollInput({ culture: culture.id, draft });
  if (stories.length === 0) return null;
  const choose = (id: string) => {
    const b = stories.find((x) => x.id === id)!;
    const set = culture.attributeSets.findIndex((s) => s.strength === b.attributes.strength && s.heart === b.attributes.heart && s.wits === b.attributes.wits);
    update({
      backstory: b.id,
      attributeSet: set >= 0 ? set : draft.attributeSet,
      cultureFavouredSkill: b.favouredSkill,
      distinctiveFeatures: [...b.features],
    });
  };
  const featureName = (id: string) => content.distinctiveFeatures.find((f) => f.id === id)?.name ?? id;
  return (
    <Section title={t("characters.wizard.lifepath.backstory")}>
      {diceInput.controls}{diceInput.dialog}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {stories.map((b) => (
          <OptionCard
            key={b.id}
            selected={draft.backstory === b.id}
            onClick={() => (draft.backstory === b.id ? update({ backstory: undefined }) : choose(b.id))}
            title={`${b.roll}. ${b.name}`}
          >
            {b.text}
            <div className="mt-1 text-xs text-ink/60">
              {ATTRIBUTES.map((a) => `${t(`terms.attributesShort.${a}`)} ${b.attributes[a]}`).join(" ")} · {t(`terms.skills.${b.favouredSkill}`)} ·{" "}
              {b.features.map(featureName).join(", ")}
            </div>
          </OptionCard>
        ))}
      </div>
      <button type="button" onClick={() => diceInput.run(() => stories[randomInt(stories.length)].id, async (ask) => {
        const face = (await ask({ success: 1 })).successDice[0];
        const story = stories.find((entry) => entry.roll === face);
        if (!story) throw new RangeError("No backstory for entered die");
        return story.id;
      }, choose)} className="self-start text-sm underline">
        {t("characters.wizard.lifepath.rollBackstory")}
      </button>
    </Section>
  );
}

/** Character Lifepaths p. 9-10: an optional Major Event, rolled on the Feat die. */
function MajorEventSection({ content, draft, update, heir }: StepProps & { content: CoreContent; heir?: HeirContext }) {
  const t = useTranslations();
  const diceInput = useRollInput(draft);
  const event = draft.majorEvent;
  const def = event && content.lifepaths.majorEvents.find((e) => e.id === event.id);
  const raised = event && EVENT_TN[event.id];
  const pick = event && EVENT_SKILLS[event.id];
  const favoured = startingFavoured(draft, heir);
  const choose = (id: (typeof MAJOR_EVENTS)[number]) => update({ majorEvent: { id, skills: [] } });
  const toggleSkill = (s: SkillId) => {
    if (!event || !pick) return;
    const has = event.skills.includes(s);
    const skills = has ? event.skills.filter((x) => x !== s) : event.skills.length < pick.count ? [...event.skills, s] : event.skills;
    update({ majorEvent: { ...event, skills } });
  };
  return (
    <Section title={t("characters.wizard.lifepath.majorEvent")}>
      {diceInput.controls}{diceInput.dialog}
      <div className="flex flex-wrap gap-2">
        <Chip selected={!event} onClick={() => update({ majorEvent: undefined })}>
          {t("characters.wizard.lifepath.noEvent")}
        </Chip>
        {content.lifepaths.majorEvents.map((e) => (
          <Chip key={e.id} selected={event?.id === e.id} onClick={() => choose(e.id)}>
            {e.name}
          </Chip>
        ))}
      </div>
      <button type="button" onClick={() => diceInput.run(() => MAJOR_EVENTS[randomInt(MAJOR_EVENTS.length)], async (ask) => majorEventFor((await ask({ feat: 1 })).featDice[0]), choose)} className="self-start text-sm underline">
        {t("characters.wizard.lifepath.rollEvent")}
      </button>
      {def && <p className="text-sm">{def.text}</p>}
      {event && raised && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t("characters.wizard.lifepath.lowerTn")}</span>
          {ATTRIBUTES.filter((a) => a !== raised).map((a) => (
            <Chip key={a} selected={event.attribute === a} onClick={() => update({ majorEvent: { ...event, attribute: a } })}>
              {t(`terms.attributes.${a}`)}
            </Chip>
          ))}
        </div>
      )}
      {event && pick && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>{t(pick.add ? "characters.wizard.lifepath.addSkill" : "characters.wizard.lifepath.dropSkills", { count: pick.count })}</span>
          {SKILLS.filter((s) => favoured.has(s) !== pick.add).map((s) => (
            <Chip key={s} selected={event.skills.includes(s)} onClick={() => toggleSkill(s)}>
              {t(`terms.skills.${s}`)}
            </Chip>
          ))}
        </div>
      )}
    </Section>
  );
}

function AttributesStep({ culture, draft, update }: StepProps & { culture: Culture }) {
  const t = useTranslations();
  const locale = useLocale();
  const diceInput = useRollInput({ culture: culture.id, draft });
  const rollSet = () => diceInput.run(() => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % 6;
  }, async (ask) => (await ask({ success: 1 })).successDice[0] - 1, (attributeSet) => update({ attributeSet }));
  const attrs = baseAttributes(culture, draft);
  return (
    <div className="flex flex-col gap-4">
      <Section title={t("characters.wizard.chooseAttributes")}>
        {diceInput.controls}{diceInput.dialog}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {culture.attributeSets.map((set, i) => (
            <OptionCard
              key={i}
              selected={draft.attributeSet === i}
              onClick={() => update({ attributeSet: i })}
              title={`${i + 1}`}
            >
              {ATTRIBUTES.map((a) => (
                <span key={a} className="mr-2 inline-block">
                  {t(`terms.attributesShort.${a}`)} {set[a]}
                </span>
              ))}
            </OptionCard>
          ))}
        </div>
        <button type="button" onClick={rollSet} className="self-start text-sm underline">
          {t("characters.wizard.rollAttributes")}
        </button>
      </Section>
      {blessingAddsAttribute(culture) && (
        <Section title={t("characters.wizard.blessingAttribute", { blessing: localName(culture.blessing, locale) })}>
          <div className="flex flex-wrap gap-2">
            {ATTRIBUTES.map((a) => (
              <Chip key={a} selected={draft.kingsOfMenAttribute === a} onClick={() => update({ kingsOfMenAttribute: a })}>
                {t(`terms.attributes.${a}`)} +1
              </Chip>
            ))}
          </div>
        </Section>
      )}
      <label className="flex flex-col text-sm">
        {t("sheet.details.tnBase")}
        <SearchableSelect className="rounded-md border border-ink/30 bg-white/70 p-2" value={draft.tnBase ?? (draft.striderMode ? 18 : 20)} onChange={(event) => update({ tnBase: Number(event.target.value) as 18 | 20 })}>
          <option value={20}>20</option>
          <option value={18}>18</option>
        </SearchableSelect>
      </label>
      <p className="text-sm">
        {ATTRIBUTES.map((a) => (
          <span key={a} className="mr-3">
            {t(`terms.attributes.${a}`)} <strong>{attrs[a]}</strong> (TN {(draft.tnBase ?? (draft.striderMode ? 18 : 20)) - attrs[a]})
          </span>
        ))}
      </p>
    </div>
  );
}

function SkillsStep({ content, culture, draft, update }: StepProps & { content: CoreContent; culture: Culture }) {
  const t = useTranslations();
  const locale = useLocale();
  const skills = baseSkills(culture);
  const toggleFeature = (id: string) => {
    const has = draft.distinctiveFeatures.includes(id);
    if (has) update({ distinctiveFeatures: draft.distinctiveFeatures.filter((f) => f !== id) });
    else if (draft.distinctiveFeatures.length < 2) update({ distinctiveFeatures: [...draft.distinctiveFeatures, id] });
  };
  return (
    <div className="flex flex-col gap-4">
      <Section title={t("characters.wizard.cultureFavoured")}>
        <div className="flex flex-wrap gap-2">
          {culture.favouredSkillOptions.map((s) => (
            <Chip key={s} selected={draft.cultureFavouredSkill === s} onClick={() => update({ cultureFavouredSkill: s })}>
              <FavouredMark on={draft.cultureFavouredSkill === s} className="mr-1.5" />
              {t(`terms.skills.${s}`)} ({skills[s]})
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("characters.wizard.cultureProficiency")}>
        <div className="flex flex-wrap gap-2">
          {culture.combatProficiencyOptions.map((p) => (
            <Chip
              key={p}
              selected={draft.cultureProficiency === p}
              onClick={() =>
                update({
                  cultureProficiency: p,
                  extraProficiency: draft.extraProficiency === p ? COMBAT_PROFICIENCIES.find((x) => x !== p)! : draft.extraProficiency,
                  weapons: [],
                })
              }
            >
              {t(`terms.proficiencies.${p}`)} 2
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("characters.wizard.extraProficiency")}>
        <div className="flex flex-wrap gap-2">
          {COMBAT_PROFICIENCIES.filter((p) => p !== draft.cultureProficiency).map((p) => (
            <Chip key={p} selected={draft.extraProficiency === p} onClick={() => update({ extraProficiency: p, weapons: [] })}>
              {t(`terms.proficiencies.${p}`)} 1
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("characters.wizard.distinctiveFeatures", { count: draft.distinctiveFeatures.length })}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {culture.distinctiveFeatures.map((id) => {
            const f = content.distinctiveFeatures.find((x) => x.id === id)!;
            return (
              <OptionCard key={id} selected={draft.distinctiveFeatures.includes(id)} onClick={() => toggleFeature(id)} title={localName(f, locale)}>
                {localText(f, locale)}
              </OptionCard>
            );
          })}
        </div>
      </Section>
    </div>
  );
}

function CallingStep({ content, draft, update }: StepProps & { content: CoreContent }) {
  const t = useTranslations();
  const locale = useLocale();
  const calling = content.callings.find((c) => c.id === draft.callingId);
  const toggle = (s: SkillId) => {
    const has = draft.callingFavouredSkills.includes(s);
    if (has) update({ callingFavouredSkills: draft.callingFavouredSkills.filter((x) => x !== s) });
    else if (draft.callingFavouredSkills.length < 2) update({ callingFavouredSkills: [...draft.callingFavouredSkills, s] });
  };
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {content.callings.map((c) => (
          <OptionCard
            key={c.id}
            selected={draft.callingId === c.id}
            onClick={() => update({ callingId: c.id, callingFavouredSkills: [], enemyLore: undefined })}
            title={localName(c, locale)}
          >
            {localText(c, locale)}
            <div className="mt-1 text-xs">
              {localName(c.feature, locale)} · {t("characters.shadowPath")}: {localName(c.shadowPath, locale)}
            </div>
          </OptionCard>
        ))}
      </div>
      {calling && (
        <Section title={t("characters.wizard.callingFavoured")}>
          <div className="flex flex-wrap gap-2">
            {calling.favouredSkills.map((s) => (
              <Chip key={s} selected={draft.callingFavouredSkills.includes(s)} onClick={() => toggle(s)}>
                <FavouredMark on={draft.callingFavouredSkills.includes(s)} className="mr-1.5" />
                {t(`terms.skills.${s}`)}
              </Chip>
            ))}
          </div>
        </Section>
      )}
      {calling?.feature.id === "enemy-lore" && (
        <Section title={t("characters.wizard.enemyLore")}>
          <div className="flex flex-wrap gap-2">
            {ENEMY_LORE.map((e) => (
              <Chip key={e} selected={draft.enemyLore === e} onClick={() => update({ enemyLore: e })}>
                {t(`terms.enemies.${e}`)}
              </Chip>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}

function HeirStep({ content, parent, heir, draft, update }: StepProps & { content: CoreContent; parent: Character; heir: HeirContext }) {
  const t = useTranslations();
  const locale = useLocale();
  const choice = draft.heir!;
  const allowance = heirloomAllowance(heir.reserve);
  const label = (id: string) => {
    const item = parent.magicalItems.find((i) => id.endsWith(`:${i.uid}`));
    if (item) return item.name;
    if (id === "armour") return localName(content.armour.find((a) => a.id === parent.gear.armour) ?? { name: id }, locale);
    if (id === "helm") return t("characters.wizard.helm");
    if (id === "shield") return localName(content.shields.find((s) => s.id === parent.gear.shield) ?? { name: id }, locale);
    return localName(content.weapons.find((w) => w.id === id) ?? { name: id }, locale);
  };
  const toggle = (id: string) =>
    update({
      heir: { ...choice, heirlooms: choice.heirlooms.includes(id) ? choice.heirlooms.filter((h) => h !== id) : [...choice.heirlooms, id] },
    });
  return (
    <div className="mb-4 flex flex-col gap-4">
      <p className="text-sm">{t("characters.wizard.heirHelp", { name: parent.name, reserve: heir.reserve, standard: t(`terms.standards.${heir.standard}`) })}</p>
      <Section title={t("characters.wizard.heritage")}>
        <div className="flex flex-wrap gap-2">
          {heir.favouredSkills.map((s) => (
            <Chip key={s} selected={choice.heritageSkill === s} onClick={() => update({ heir: { ...choice, heritageSkill: s } })}>
              <FavouredMark on={choice.heritageSkill === s} className="mr-1.5" />
              {t(`terms.skills.${s}`)}
            </Chip>
          ))}
        </div>
      </Section>
      <Section title={t("characters.wizard.heirlooms", { count: choice.heirlooms.length, max: allowance })}>
        {heir.heirlooms.length === 0 || allowance === 0 ? (
          <p className="text-sm text-ink/60">{t("characters.wizard.noHeirlooms")}</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {heir.heirlooms.map((id) => (
              <Chip key={id} selected={choice.heirlooms.includes(id)} disabled={!choice.heirlooms.includes(id) && choice.heirlooms.length >= allowance} onClick={() => toggle(id)}>
                {label(id)}
              </Chip>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}

function ExperienceStep({ culture, draft, update, points, heir }: StepProps & { culture: Culture; points: number; heir?: HeirContext }) {
  const t = useTranslations();
  const skills = baseSkills(culture);
  const favoured = startingFavoured(draft, heir);
  const profs = baseProficiencies(draft);
  const spent = previousExperienceSpent(culture, draft);
  const left = points - spent;

  const skillValue = (s: SkillId) => Math.max(skills[s], draft.skillRaises[s] ?? 0);
  const profValue = (p: CombatProficiency) => Math.max(profs[p], draft.proficiencyRaises[p] ?? 0);
  const setSkill = (s: SkillId, v: number) => update({ skillRaises: { ...draft.skillRaises, [s]: v } });
  const setProf = (p: CombatProficiency, v: number) => update({ proficiencyRaises: { ...draft.proficiencyRaises, [p]: v } });

  return (
    <div className="flex flex-col gap-4">
      <p className={`font-display text-lg ${left < 0 ? "text-blood" : ""}`}>
        {t("characters.wizard.pointsLeft", { left, max: points })}
      </p>
      <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-3">
        {ATTRIBUTES.map((a) => (
          <div key={a}>
            <h3 className="mb-1 font-display">{t(`terms.attributes.${a}`)}</h3>
            {SKILLS_BY_ATTRIBUTE[a].map((s) => (
              <RatingRow
                key={s}
                label={t(`terms.skills.${s}`)}
                favoured={favoured.has(s)}
                value={skillValue(s)}
                min={skills[s]}
                max={Math.max(skills[s], MAX_PE_SKILL)}
                onChange={(v) => setSkill(s, v)}
              />
            ))}
          </div>
        ))}
      </div>
      <div>
        <h3 className="mb-1 font-display">{t("characters.combatProficiencies")}</h3>
        {COMBAT_PROFICIENCIES.map((p) => (
          <RatingRow
            key={p}
            label={t(`terms.proficiencies.${p}`)}
            value={profValue(p)}
            min={profs[p]}
            max={Math.max(profs[p], MAX_PE_PROFICIENCY)}
            onChange={(v) => setProf(p, v)}
          />
        ))}
      </div>
    </div>
  );
}

function RatingRow({
  label,
  favoured,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  favoured?: boolean;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  const t = useTranslations("dice");
  const btn = "h-8 w-8 rounded border border-ink/30 disabled:opacity-25";
  return (
    <div className="flex items-center justify-between gap-2 border-b border-ink/10 py-1 text-sm">
      <span>
        {favoured !== undefined && <FavouredMark on={favoured} className={`mr-2 ${favoured ? "text-rubric" : "text-rubric/40"}`} />}
        {favoured && <span className="sr-only">{t("favoured")}: </span>}
        {label}
      </span>
      <span className="flex items-center gap-2">
        <button type="button" className={btn} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label={`− ${label}`}>
          −
        </button>
        <span className="flex w-16 justify-center">
          <RankPips value={value} />
        </span>
        <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label={`+ ${label}`}>
          +
        </button>
      </span>
    </div>
  );
}

function GearStep({ content, culture, draft, update, heir }: StepProps & { content: CoreContent; culture: Culture; heir?: HeirContext }) {
  const t = useTranslations();
  const locale = useLocale();
  const profs = { ...baseProficiencies(draft) };
  for (const [p, v] of Object.entries(draft.proficiencyRaises) as [CombatProficiency, number][]) profs[p] = Math.max(profs[p], v);
  const sol = content.standardsOfLiving.find((s) => s.id === startingStandard(culture, draft, heir))!;

  const weaponFor = (p: CombatProficiency) =>
    draft.weapons.find((id) => content.weapons.find((w) => w.id === id)?.proficiency === p) ?? "";
  const setWeapon = (p: CombatProficiency, id: string) => {
    const others = draft.weapons.filter((w) => content.weapons.find((x) => x.id === w)?.proficiency !== p);
    update({ weapons: id ? [...others, id] : others, reward: draft.reward.target === weaponFor(p) ? { id: draft.reward.id, target: "" } : draft.reward });
  };
  const select = "h-10 w-full rounded-md border border-ink/30 bg-white/70 px-2";

  return (
    <div className="flex flex-col gap-4">
      <Section title={t("characters.wizard.weapons")}>
        {COMBAT_PROFICIENCIES.filter((p) => profs[p] > 0).map((p) => (
          <label key={p} className="flex flex-col gap-1 text-sm">
            {t(`terms.proficiencies.${p}`)} ({profs[p]})
            <SearchableSelect className={select} value={weaponFor(p)} onChange={(e) => setWeapon(p, e.target.value)}>
              <option value="">{t("characters.wizard.none")}</option>
              {content.weapons
                .filter((w) => w.proficiency === p && weaponAllowed(culture, w.id))
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {localName(w, locale)} — {t("characters.weaponStats", { damage: w.damage, injury: w.injury2h ? `${w.injury}/${w.injury2h}` : String(w.injury ?? "—"), load: w.load })}
                  </option>
                ))}
            </SearchableSelect>
          </label>
        ))}
      </Section>
      <Section title={t("characters.wizard.armour")}>
        <SearchableSelect className={select} value={draft.armour ?? ""} onChange={(e) => update({ armour: e.target.value || null })}>
          <option value="">{t("characters.wizard.none")}</option>
          {content.armour
            .filter((a) => a.kind === "armour")
            .map((a) => (
              <option key={a.id} value={a.id}>
                {localName(a, locale)} — {t("characters.armourStats", { protection: a.protection, load: a.load })}
              </option>
            ))}
        </SearchableSelect>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.helm} onChange={(e) => update({ helm: e.target.checked })} className="h-5 w-5" />
          {t("characters.wizard.helm")}
        </label>
        <SearchableSelect className={select} value={draft.shield ?? ""} onChange={(e) => update({ shield: e.target.value || null })}>
          <option value="">{t("characters.wizard.noShield")}</option>
          {content.shields
            .filter((s) => !culture.shieldsForbidden.includes(s.id))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {localName(s, locale)} — {t("characters.shieldStats", { parry: s.parry, load: s.load })}
              </option>
            ))}
        </SearchableSelect>
      </Section>
      <Section title={t("characters.wizard.usefulItems", { count: usefulItemAllowance(culture, sol.usefulItems) })}>
        {Array.from({ length: usefulItemAllowance(culture, sol.usefulItems) }, (_, i) => {
          const item = draft.usefulItems[i] ?? { name: "", skill: "craft" as SkillId };
          const setItem = (patch: Partial<typeof item>) => {
            const items = [...draft.usefulItems];
            items[i] = { ...item, ...patch };
            update({ usefulItems: items.filter((x) => x && x.name.trim()) });
          };
          return (
            <div key={i} className="flex gap-2">
              <input
                className="h-10 flex-1 rounded-md border border-ink/30 bg-white/70 px-2"
                placeholder={t("characters.wizard.usefulItemPlaceholder")}
                maxLength={80}
                value={item.name}
                onChange={(e) => setItem({ name: e.target.value })}
              />
              <SearchableSelect className="h-10 rounded-md border border-ink/30 bg-white/70 px-2" value={item.skill} onChange={(e) => setItem({ skill: e.target.value as SkillId })}>
                {ATTRIBUTES.flatMap((a) => SKILLS_BY_ATTRIBUTE[a]).map((s) => (
                  <option key={s} value={s}>
                    {t(`terms.skills.${s}`)}
                  </option>
                ))}
              </SearchableSelect>
            </div>
          );
        })}
      </Section>
    </div>
  );
}

function VirtuesStep({ content, draft, update, heir }: StepProps & { content: CoreContent; heir?: HeirContext }) {
  const t = useTranslations();
  const locale = useLocale();
  const reward = content.rewards.find((r) => r.id === draft.reward.id);
  const targets: { value: string; label: string }[] = [];
  if (reward) {
    if (reward.appliesTo.includes("weapon"))
      for (const id of draft.weapons) targets.push({ value: id, label: localName(content.weapons.find((w) => w.id === id)!, locale) });
    if (reward.appliesTo.includes("armour") && draft.armour)
      targets.push({ value: "armour", label: localName(content.armour.find((a) => a.id === draft.armour)!, locale) });
    if (reward.appliesTo.includes("helm") && draft.helm) targets.push({ value: "helm", label: t("characters.wizard.helm") });
    if (reward.appliesTo.includes("shield") && draft.shield)
      targets.push({ value: "shield", label: localName(content.shields.find((s) => s.id === draft.shield)!, locale) });
  }
  const masterySkills = draft.virtue.skills ?? [];
  const masteryOptions = masterySkillOptions(draft, heir);

  return (
    <div className="flex flex-col gap-4">
      <Section title={t("characters.wizard.virtue")}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {content.virtues
            .filter((v) => v.culture === null)
            .map((v) => (
              <OptionCard key={v.id} selected={draft.virtue.id === v.id} onClick={() => update({ virtue: { id: v.id } })} title={localName(v, locale)}>
                {localText(v, locale)}
              </OptionCard>
            ))}
        </div>
        {draft.virtue.id === "mastery" && (
          <div className="flex flex-wrap gap-2">
            {ATTRIBUTES.flatMap((a) => SKILLS_BY_ATTRIBUTE[a]).filter((s) => masteryOptions.includes(s)).map((s) => (
              <Chip
                key={s}
                selected={masterySkills.includes(s)}
                disabled={!masterySkills.includes(s) && masterySkills.length >= 2}
                onClick={() =>
                  update({
                    virtue: { id: "mastery", skills: masterySkills.includes(s) ? masterySkills.filter((x) => x !== s) : [...masterySkills, s] },
                  })
                }
              >
                {t(`terms.skills.${s}`)}
              </Chip>
            ))}
          </div>
        )}
        {draft.virtue.id === "prowess" && (
          <div className="flex flex-wrap gap-2">
            {ATTRIBUTES.map((a) => (
              <Chip key={a} selected={draft.virtue.attribute === a} onClick={() => update({ virtue: { id: "prowess", attribute: a } })}>
                {t(`terms.attributes.${a}`)} TN −1
              </Chip>
            ))}
          </div>
        )}
      </Section>
      <Section title={t("characters.wizard.reward")}>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {content.rewards.map((r) => (
            <OptionCard key={r.id} selected={draft.reward.id === r.id} onClick={() => update({ reward: { id: r.id, target: "" } })} title={localName(r, locale)}>
              {localText(r, locale)}
            </OptionCard>
          ))}
        </div>
        {reward && (
          <SearchableSelect
            className="h-10 rounded-md border border-ink/30 bg-white/70 px-2"
            value={draft.reward.target}
            onChange={(e) => update({ reward: { id: reward.id, target: e.target.value } })}
          >
            <option value="">{t("characters.wizard.rewardTarget")}</option>
            {targets.map((x) => (
              <option key={x.value} value={x.value}>
                {x.label}
              </option>
            ))}
          </SearchableSelect>
        )}
      </Section>
    </div>
  );
}

function ReviewStep({ content, culture, draft, update, heir }: StepProps & { content: CoreContent; culture: Culture; heir?: HeirContext }) {
  const t = useTranslations();
  const preview = useMemo(() => {
    try {
      const c = createCharacter(content, draft, heir);
      return { c, d: deriveStats(content, c) };
    } catch {
      return null;
    }
  }, [content, draft, heir]);
  const names = culture.names;
  const suggest = () => {
    const pool = [...names.male, ...names.female];
    const buf = new Uint32Array(2);
    crypto.getRandomValues(buf);
    const first = pool[buf[0] % pool.length];
    const family = names.family ? ` ${names.family[buf[1] % names.family.length]}` : "";
    update({ name: first + family });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
          {t("characters.wizard.name")}
          <input
            className="h-11 rounded-md border border-ink/30 bg-white/70 px-3 text-lg"
            maxLength={60}
            value={draft.name}
            onChange={(e) => update({ name: e.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold sm:w-28">
          {t("characters.wizard.age")}
          <input
            className="h-11 rounded-md border border-ink/30 bg-white/70 px-3 text-lg"
            inputMode="numeric"
            value={draft.age ?? ""}
            onChange={(e) => {
              const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
              update({ age: Number.isFinite(n) ? Math.min(n, 999) : undefined });
            }}
          />
        </label>
      </div>
      <button type="button" onClick={suggest} className="self-start text-sm underline">
        {t("characters.wizard.suggestName")}
      </button>
      {preview && (
        <dl className="grid grid-cols-3 gap-2 rounded-lg border border-gold/50 bg-parchment-light p-3 text-center sm:grid-cols-6">
          {ATTRIBUTES.map((a) => (
            <Stat key={a} label={`${t(`terms.attributes.${a}`)} TN`} value={`${preview.c.attributes[a]} / ${preview.d.tn[a]}`} />
          ))}
          <Stat label={t("characters.endurance")} value={preview.d.maxEndurance} />
          <Stat label={t("characters.hope")} value={preview.d.maxHope} />
          <Stat label={t("characters.parry")} value={preview.d.shieldParry ? `${preview.d.parry}+${preview.d.shieldParry}` : preview.d.parry} />
          <Stat label={t("characters.protection")} value={`${preview.d.protection}d`} />
          <Stat label={t("characters.load")} value={preview.d.load} />
          <Stat label={t("characters.treasure")} value={preview.c.treasure} />
        </dl>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-ink/60">{label}</dt>
      <dd className="font-display text-xl">{value}</dd>
    </div>
  );
}
