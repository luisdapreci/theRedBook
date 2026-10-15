"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import type { Character, Derived } from "@/rules/character";
import { DWARF_CULTURES, HEAL_SCARS_COST, INJURY_SOURCES, undertakingIssue, type InjurySource, type Operation } from "@/rules/operations";
import type { ShadowSource } from "@/rules/rolls";
import { STRIDER_FELLOWSHIP } from "@/rules/strider";
import { enterInjury, INJURY_LEVELS, injuryOperation, type InjuryLevel } from "@/rules/combat";
import { useRollInput } from "@/components/dice/roll-input";
import type { RollMode } from "@/lib/use-roll-mode";
import { rollFeat } from "@/rules/tools";
import { virtueUsesLeft } from "@/rules/virtues";
import { localName, localText } from "@/lib/localize";
import { Chip } from "@/components/ui/choice";
import { ConfirmButton } from "@/components/ui/confirmation";
import { Portrait } from "./portrait";
import type { RollIntent } from "./roll-dialog";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-3 py-1.5 text-sm hover:border-blood disabled:opacity-40";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2";

type PanelProps = {
  character: Character;
  derived: Derived;
  content: CoreContent;
  busy: boolean;
  run: (op: Operation) => void;
  openRoll: (intent: RollIntent) => void;
};

export function ShadowPanel({ character, derived, content, busy, run, openRoll }: PanelProps) {
  const t = useTranslations("sheet");
  const locale = useLocale();
  const [source, setSource] = useState<ShadowSource>("dread");
  const [points, setPoints] = useState(1);
  const [spirit, setSpirit] = useState(false);
  const calling = content.callings.find((c) => c.id === character.callingId);

  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("shadow.title")}</h2>
      <p className="text-sm">
        {t("shadow.status", { shadow: character.state.shadow, scars: character.state.shadowScars, max: derived.maxHope })}
        {derived.curseShadow > 0 && ` ${t("shadow.taint", { points: derived.curseShadow })}`}
      </p>
      <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col">
          {t("shadow.source")}
          <SearchableSelect className={input} value={source} onChange={(e) => setSource(e.target.value as ShadowSource)}>
            {(["dread", "greed", "sorcery", "misdeed"] as const).map((s) => (
              <option key={s} value={s}>
                {t(`shadow.sources.${s}`)}
              </option>
            ))}
          </SearchableSelect>
        </label>
        <NumberField label={t("shadow.points")} value={points} onChange={setPoints} min={1} />
        {source === "dread" && (
          <label className="flex items-center gap-1 pb-2">
            <input type="checkbox" className="h-4 w-4" checked={spirit} onChange={(e) => setSpirit(e.target.checked)} />
            {t("shadow.spirit")}
          </label>
        )}
        <button
          type="button"
          className={primary}
          onClick={() =>
            openRoll({
              request: { kind: "shadow", source, spirit },
              purpose: { kind: "shadowTest", points },
              label: t("shadow.testLabel", { source: t(`shadow.sources.${source}`) }),
            })
          }
        >
          {t("shadow.test")}
        </button>
        <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "gainShadow", points, scars: 0 })}>
          {t("shadow.gainNoTest")}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <ConfirmButton
          type="button"
          className={btn}
          disabled={busy || character.state.shadow === 0 || derived.illFavoured}
          message={t("shadow.confirmHarden")}
          onConfirm={() => run({ type: "hardenWill" })}
        >
          {t("shadow.hardenWill")}
        </ConfirmButton>
        <ConfirmButton type="button" className={btn} disabled={busy || !derived.illFavoured} message={t("shadow.confirmMadness")} onConfirm={() => run({ type: "boutOfMadness" })}>
          {t("shadow.boutOfMadness")}
        </ConfirmButton>
        {DWARF_CULTURES.includes(character.cultureId) && (
          <ConfirmButton
            type="button"
            className={btn}
            disabled={busy || !derived.illFavoured}
            title={t("shadow.moriaMadnessHelp")}
            message={t("shadow.confirmMadness")}
            onConfirm={() => run({ type: "boutOfMadness", moria: true })}
          >
            {t("shadow.moriaMadness")}
          </ConfirmButton>
        )}
        {character.fellowshipFocus && !character.striderMode && (
          <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "gainShadow", points: 1, scars: 0 })} title={t("shadow.focusHelp")}>
            {t("shadow.focusHarmed", { name: character.fellowshipFocus })}
          </button>
        )}
      </div>
      {calling && (
        <div className="mt-3 text-sm">
          <p>
            <strong>{t("shadow.path")}:</strong> {localName(calling.shadowPath, locale)}
          </p>
          <ol className="mt-1 flex flex-wrap gap-1">
            {calling.flaws.map((f, i) => (
              <li
                key={f.id}
                title={localText(f, locale)}
                className={`rounded-full border px-2 py-0.5 text-xs ${character.flaws.includes(f.id) ? "border-blood bg-blood text-parchment" : "border-ink/20 text-ink/40"}`}
              >
                {i + 1}. {localName(f, locale)}
              </li>
            ))}
          </ol>
          {character.flaws.length > 0 && <p className="mt-1 text-xs text-ink/60">{t("shadow.flawRule")}</p>}
        </div>
      )}
    </section>
  );
}

export function WoundsPanel({ character, derived, busy, run, openRoll, onTakeWound }: PanelProps & { onTakeWound: (mode?: RollMode) => void }) {
  const t = useTranslations("sheet");
  const s = character.state;
  const [source, setSource] = useState<InjurySource>("falling");
  const [level, setLevel] = useState<InjuryLevel>("moderate");
  const diceInput = useRollInput({ character, source, level });
  const sufferInjury = (src: InjurySource, lvl: InjuryLevel) => diceInput.run(() => injuryOperation(character, src, lvl),
    async (ask) => (await enterInjury(character, src, lvl, ask)).operation, run);
  // Staunching Song (Peoples of Wilderland p. 10): SONG for First Aid and saving the Dying, besides HEALING.
  const careSkills = character.virtues.some((v) => v.id === "staunching-song") ? (["healing", "song"] as const) : (["healing"] as const);
  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("wounds.title")}</h2>
      {diceInput.controls}{diceInput.dialog}
      <p className="text-sm">
        {s.dying
          ? t("wounds.dyingStatus")
          : s.wounded
            ? s.injuryDays > 0
              ? t("wounds.severeStatus", { days: s.injuryDays })
              : t("wounds.moderateStatus")
            : t("wounds.unhurt")}
      </p>
      {s.blackShadow > 0 && (
        <div className="mt-1 flex flex-wrap items-center gap-2 rounded-md border border-blood/40 bg-blood/5 p-2 text-sm">
          <span className="text-blood">{t("blackShadow.status", { days: s.blackShadow })}</span>
          <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "blackShadowDay" })}>
            {t("blackShadow.day")}
          </button>
          <button type="button" className={btn} disabled={busy} title={t("blackShadow.cureHelp")} onClick={() => run({ type: "blackShadowCured" })}>
            {t("blackShadow.cured")}
          </button>
        </div>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" className={primary} disabled={busy} onClick={() => onTakeWound(diceInput.mode)}>
          {t("wounds.take")}
        </button>
        {careSkills.map((skill) => (
          <button
            key={skill}
            type="button"
            className={btn}
            disabled={!s.wounded || s.injuryDays === 0 || s.firstAidUsed || s.dying}
            onClick={() => openRoll({ request: { kind: "skill", skill }, purpose: { kind: "firstAid" }, label: t("wounds.firstAid") })}
          >
            {t("wounds.firstAid")}
            {skill === "song" && ` (${t("wounds.withSong")})`}
          </button>
        ))}
        {(s.wounded || s.endurance < derived.maxEndurance) && !s.dying && (
          <button type="button" className={btn} disabled={busy} title={t("wounds.tonicHelp")} onClick={() => run({ type: "medicinalTonic" })}>
            {t("wounds.tonic")}
          </button>
        )}
        {s.dying && (
          <>
            {careSkills.map((skill) => (
              <button
                key={skill}
                type="button"
                className={btn}
                onClick={() => openRoll({ request: { kind: "skill", skill }, purpose: { kind: "saveDying" }, label: t("wounds.saveRoll") })}
              >
                {t("wounds.saveRoll")}
                {skill === "song" && ` (${t("wounds.withSong")})`}
              </button>
            ))}
            <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "saveFromDying" })}>
              {t("wounds.savedByOther")}
            </button>
          </>
        )}
        <button type="button" className={btn} disabled={busy || !s.wounded} onClick={() => run({ type: "healWound" })}>
          {t("wounds.heal")}
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3 text-sm">
        <span className="font-semibold">{t("injury.title")}</span>
        <SearchableSelect className={input} value={source} onChange={(e) => setSource(e.target.value as InjurySource)} aria-label={t("injury.source")}>
          {(Object.keys(INJURY_SOURCES) as InjurySource[]).map((x) => (
            <option key={x} value={x}>
              {t(`injury.sources.${x}`)}
            </option>
          ))}
        </SearchableSelect>
        <SearchableSelect className={input} value={level} onChange={(e) => setLevel(e.target.value as InjuryLevel)} aria-label={t("injury.level")}>
          {INJURY_LEVELS.map((x) => (
            <option key={x} value={x}>
              {t(`injury.levels.${x}`)}
            </option>
          ))}
        </SearchableSelect>
        <button type="button" className={btn} disabled={busy} onClick={() => sufferInjury(source, level)}>
          {t("injury.roll")}
        </button>
      </div>
      {s.poison && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <strong className="text-blood">{t("poison.status", { level: t(`injury.levels.${s.poison}`) })}</strong>
          <button type="button" className={btn} disabled={busy} onClick={() => sufferInjury("poison", s.poison as InjuryLevel)}>
            {t("poison.daily")}
          </button>
          <button
            type="button"
            className={btn}
            onClick={() =>
              openRoll({
                request: { kind: "skill", skill: "healing" },
                purpose: { kind: "curePoison" },
                label: t("poison.treat"),
                defaults: { penaltyDice: s.poison === "grievous" ? 2 : s.poison === "severe" ? 1 : 0 },
              })
            }
          >
            {t("poison.treat")}
          </button>
        </div>
      )}
      <p className="mt-2 text-xs text-ink/60">{t("wounds.help")}</p>
    </section>
  );
}

export function RecoveryPanel({ derived, content, busy, run, openRoll, character, campaignManaged = false }: PanelProps & { campaignManaged?: boolean }) {
  const diceInput = useRollInput(character);
  const t = useTranslations("sheet");
  const tf = useTranslations("fellowship");
  const locale = useLocale();
  const [safe, setSafe] = useState(false);
  const [shadowRemoved, setShadowRemoved] = useState(0);
  const [yule, setYule] = useState(false);
  const [lorien, setLorien] = useState(false);
  const has = (id: string) => character.virtues.some((v) => v.id === id);
  const elfLandCost = HEAL_SCARS_COST + character.flaws.length;
  const replaceable = character.distinctiveFeatures.filter((f) => f !== "strider" && content.distinctiveFeatures.some((feature) => feature.id === f));
  const [story, setStory] = useState({ from: replaceable[0] ?? "", to: "" });
  const newFeatures = content.distinctiveFeatures.filter((f) => f.id !== "strider" && !character.distinctiveFeatures.includes(f.id));
  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("recovery.title")}</h2>
      {diceInput.controls}{diceInput.dialog}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "shortRest" })}>
          {t("recovery.shortRest")}
        </button>
        <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "prolongedRest", safe, lembas: has("lembas") || undefined })}>
          {t("recovery.prolongedRest")}
        </button>
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" className="h-4 w-4" checked={safe} onChange={(e) => setSafe(e.target.checked)} />
          {t("recovery.safe")}
        </label>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          className={btn}
          disabled={busy || character.state.fatigue === 0 || Boolean(character.state.arrival?.travelUsed)}
          onClick={() => openRoll({ request: { kind: "skill", skill: "travel" }, purpose: { kind: "arrival" }, label: t("arrival.label", { vigour: derived.mountVigour }) })}
        >
          {t("arrival.label", { vigour: derived.mountVigour })}
        </button>
        {has("herbal-remedies") && (
          <button
            type="button"
            className={btn}
            disabled={busy || character.state.fatigue === 0 || Boolean(character.state.arrival?.herbalUsed)}
            onClick={() => openRoll({ request: { kind: "skill", skill: "healing" }, purpose: { kind: "arrival", herbal: true }, label: t("arrival.herbal") })}
          >
            {t("arrival.herbal")}
          </button>
        )}
        {has("a-hunters-resolve") && (
          <button
            type="button"
            className={btn}
            disabled={busy || character.state.wounded || derived.miserable || character.state.hope < 1 || character.state.endurance >= derived.maxEndurance}
            title={t("recovery.huntersResolveHelp")}
            onClick={() => run({ type: "huntersResolve" })}
          >
            {t("recovery.huntersResolve", { points: Math.max(character.attributes.heart, character.valour) })}
          </button>
        )}
      </div>
      <div id="fellowship-recovery" className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3 text-sm">
        <span className="font-semibold">{t("recovery.fellowshipPhase")}</span>
        <span>{t("recovery.shadowRemoved")}</span>
        {[0, 1, 2, 3].map((n) => (
          <Chip key={n} selected={shadowRemoved === n} onClick={() => setShadowRemoved(n)}>
            {n}
          </Chip>
        ))}
        <label className="flex items-center gap-1">
          <input type="checkbox" className="h-4 w-4" checked={yule} onChange={(e) => setYule(e.target.checked)} />
          Yule
        </label>
        <label className="flex items-center gap-1" title={t("recovery.lorienHelp", { visits: character.lorienVisits })}>
          <input type="checkbox" className="h-4 w-4" checked={lorien} onChange={(e) => setLorien(e.target.checked)} />
          {t("recovery.lorien")}
        </label>
        <ConfirmButton
          type="button"
          className={primary}
          disabled={busy || campaignManaged || Boolean(character.fellowship?.open)}
          message={t("recovery.confirmPhase")}
          onConfirm={() => run({ type: "fellowshipPhase", shadowRemoved, yule, elfLand: lorien ? "lorien" : undefined })}
        >
          {t("recovery.apply")}
        </ConfirmButton>
        <span>{tf(character.fellowship?.open ? "phaseOpen" : "phaseClosed")}</span>
        {character.fellowship?.open && !character.fellowship.campaignId && <button type="button" className={btn} disabled={busy} onClick={() => run({ type: "endFellowshipPhase", phaseId: character.fellowship!.id })}>{tf("endPhase")}</button>}
      </div>
      {campaignManaged && <p className="mt-2 text-sm text-blood">{t(character.fellowship?.open && !character.fellowship.campaignId ? "recovery.closeStandalone" : "recovery.companyManaged")}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        {has("favour-of-the-lady") && (
          <button
            type="button"
            className={btn}
            disabled={busy || virtueUsesLeft(character, "favour-of-the-lady") === 0}
            title={t("recovery.favourHelp")}
            onClick={() => run({ type: "favourOfTheLady" })}
          >
            {t("recovery.favour")}
          </button>
        )}
        <ConfirmButton type="button" className={btn} disabled={busy} title={t("recovery.mirrorHelp")} message={t("recovery.mirrorConfirm")} onConfirm={() => diceInput.run(() => rollFeat(), async (ask) => (await ask({ feat: 1 })).featDice[0], (face) => run({ type: "gazeMirror", face }))}>
          {t("recovery.mirror")}
        </ConfirmButton>
        {character.state.mirror && <span className="text-ink/70">{t(`recovery.mirrorHeld.${character.state.mirror}`)}</span>}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink/10 pt-3 text-sm">
        <span className="font-semibold">{t("undertakings.title")}</span>
        <button
          type="button"
          className={btn}
          disabled={busy || Boolean(undertakingIssue(character, "heal-scars")) || character.state.shadowScars === 0 || character.adventurePoints < HEAL_SCARS_COST}
          onClick={() => run({ type: "healScars" })}
          title={t("undertakings.healScarsHelp", { cost: HEAL_SCARS_COST })}
        >
          {t("undertakings.healScars", { cost: HEAL_SCARS_COST })}
        </button>
        <button
          type="button"
          className={btn}
          disabled={busy || Boolean(undertakingIssue(character, "speak-no-evil")) || character.state.shadowScars === 0 || character.adventurePoints < elfLandCost}
          onClick={() => run({ type: "healScars", elfLand: true })}
          title={t("undertakings.speakNoEvilHelp")}
        >
          {t("undertakings.speakNoEvil", { cost: elfLandCost })}
        </button>
        {character.virtues.some((v) => v.id === "strange-as-news-from-bree") && <span className="text-ink/70">{t("undertakings.newsFromBree")}</span>}
      </div>
      <p className="mt-2 text-xs text-ink/70">{t(character.fellowship?.open && character.fellowship.undertakings.length ? "undertakings.chosenHelp" : "undertakings.chooseHelp")}</p>
      {replaceable.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span>{t("undertakings.recountStory")}</span>
          <SearchableSelect className={input} aria-label={t("undertakings.replace")} value={story.from} onChange={(e) => setStory({ ...story, from: e.target.value })}>
            {replaceable.map((f) => {
              const def = content.distinctiveFeatures.find((x) => x.id === f);
              return (
                <option key={f} value={f}>
                  {def ? localName(def, locale) : f}
                </option>
              );
            })}
          </SearchableSelect>
          →
          <SearchableSelect className={input} aria-label={t("undertakings.with")} value={story.to} onChange={(e) => setStory({ ...story, to: e.target.value })}>
            <option value="">—</option>
            {newFeatures.map((f) => (
              <option key={f.id} value={f.id}>
                {localName(f, locale)}
              </option>
            ))}
          </SearchableSelect>
          <button type="button" className={btn} disabled={busy || Boolean(undertakingIssue(character, "recount-story")) || !story.from || !story.to} onClick={() => {
              run({ type: "recountStory", from: story.from, to: story.to });
            }}>
            {t("apply")}
          </button>
        </div>
      )}
      <p className="mt-2 text-xs text-ink/60">{t("recovery.help")}</p>
    </section>
  );
}

/** `company`: the campaign's Patrons and current Fellowship points, when the hero is in one. */
export function DetailsPanel({
  character,
  derived,
  content,
  busy,
  run,
  characterId,
  company,
}: PanelProps & { characterId: string; company?: { patrons: string[]; fellowship: number } }) {
  const t = useTranslations("sheet");
  const tt = useTranslations("terms");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => ({
    name: character.name,
    age: character.age ?? null,
    treasure: character.treasure,
    journeyRole: character.journeyRole,
    fellowshipFocus: character.fellowshipFocus,
    patron: character.patron,
    travellingGear: character.travellingGear,
    notes: character.notes,
    usefulItems: character.usefulItems,
    striderMode: character.striderMode,
    tnBase: (character.tnBase ?? (character.striderMode ? 18 : 20)) as 18 | 20,
  }));
  const sol = content.standardsOfLiving.find((s) => s.id === derived.standardOfLiving);
  const companyPatrons = company?.patrons.length ? company.patrons.join(", ") : "";

  if (!editing) {
    return (
      <section className={panel}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl">{t("details.title")}</h2>
          <button type="button" className={btn} onClick={() => setEditing(true)}>
            {t("details.edit")}
          </button>
        </div>
        <div className="mt-2 flex flex-col gap-3 sm:flex-row">
          <Portrait characterId={characterId} path={character.portrait} busy={busy} onChange={(portrait) => run({ type: "details", patch: { portrait } })} />
          <dl className="grid flex-1 grid-cols-2 content-start gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
            <Item label={t("details.treasure")} value={`${character.treasure}`} />
            <Item label={t("details.standard")} value={sol ? tt(`standards.${sol.id}`) : "—"} />
            <Item label={t("details.patron")} value={companyPatrons || character.patron || "—"} />
            <Item label={t("details.mount")} value={derived.mountVigour ? t("details.vigour", { vigour: derived.mountVigour }) : "—"} />
            <Item label={t("details.journeyRole")} value={character.journeyRole ? t(`roles.${character.journeyRole}`) : "—"} />
            <Item label={t("details.tnBase")} value={`${derived.tnBase}`} />
            {character.striderMode ? (
              <Item label={t("details.fellowshipScore")} value={company ? `${company.fellowship}` : t("details.striderFellowship", { value: STRIDER_FELLOWSHIP })} />
            ) : (
              <>
                <Item label={t("details.fellowshipFocus")} value={character.fellowshipFocus || "—"} />
                {company && <Item label={t("details.fellowshipScore")} value={`${company.fellowship}`} />}
              </>
            )}
          </dl>
        </div>
        {character.travellingGear && <p className="mt-2 whitespace-pre-wrap text-sm"><strong>{t("details.travellingGear")}:</strong> {character.travellingGear}</p>}
        {character.notes && <p className="mt-2 whitespace-pre-wrap text-sm"><strong>{t("details.notes")}:</strong> {character.notes}</p>}
      </section>
    );
  }

  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("details.title")}</h2>
      <div className="mt-2 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <label className="flex flex-col">
          {t("details.name")}
          <input className={input} maxLength={60} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </label>
        <NumberField label={t("details.age")} value={draft.age ?? 0} onChange={(v) => setDraft({ ...draft, age: v || null })} max={999} />
        <NumberField label={t("details.treasure")} value={draft.treasure} onChange={(v) => setDraft({ ...draft, treasure: v })} max={100000} />
        <label className="flex flex-col">
          {t("details.tnBase")}
          <SearchableSelect className={input} value={draft.tnBase} onChange={(event) => setDraft({ ...draft, tnBase: Number(event.target.value) as 18 | 20 })}>
            <option value={20}>20</option>
            <option value={18}>18</option>
          </SearchableSelect>
        </label>
        <label className="flex flex-col">
          {t("details.journeyRole")}
          <SearchableSelect className={input} value={draft.journeyRole} onChange={(e) => setDraft({ ...draft, journeyRole: e.target.value as Character["journeyRole"] })}>
            <option value="">—</option>
            {(["guide", "hunter", "look-out", "scout"] as const).map((r) => (
              <option key={r} value={r}>
                {t(`roles.${r}`)}
              </option>
            ))}
          </SearchableSelect>
        </label>
        <label className="flex flex-col sm:col-span-2">
          {t("details.fellowshipFocus")}
          <input className={input} maxLength={80} value={draft.fellowshipFocus} disabled={draft.striderMode} onChange={(e) => setDraft({ ...draft, fellowshipFocus: e.target.value })} />
        </label>
        <label className="flex flex-col sm:col-span-2">
          {t("details.patron")}
          <input
            className={input}
            maxLength={80}
            value={companyPatrons || draft.patron}
            disabled={Boolean(companyPatrons)}
            title={companyPatrons ? t("details.patronFromCompany") : undefined}
            onChange={(e) => setDraft({ ...draft, patron: e.target.value })}
          />
        </label>
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" className="h-4 w-4" checked={draft.striderMode} onChange={(e) => setDraft({ ...draft, striderMode: e.target.checked })} />
          {t("details.striderMode")}
        </label>
        <label className="flex flex-col sm:col-span-2">
          {t("details.travellingGear")}
          <textarea className="rounded-md border border-ink/30 bg-white/70 p-2" rows={2} maxLength={2000} value={draft.travellingGear} onChange={(e) => setDraft({ ...draft, travellingGear: e.target.value })} />
        </label>
        <label className="flex flex-col sm:col-span-2">
          {t("details.notes")}
          <textarea className="rounded-md border border-ink/30 bg-white/70 p-2" rows={4} maxLength={5000} value={draft.notes} onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
        </label>
        <div className="sm:col-span-2">
          <p className="font-semibold">{t("details.usefulItems")}</p>
          {draft.usefulItems.map((u, i) => (
            <div key={i} className="mt-1 flex gap-2">
              <input
                className={`${input} flex-1`}
                maxLength={80}
                value={u.name}
                onChange={(e) => setDraft({ ...draft, usefulItems: draft.usefulItems.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })}
              />
              <SearchableSelect
                className={input}
                value={u.skill}
                onChange={(e) =>
                  setDraft({ ...draft, usefulItems: draft.usefulItems.map((x, j) => (j === i ? { ...x, skill: e.target.value as typeof u.skill } : x)) })
                }
              >
                {Object.keys(character.skills).map((s) => (
                  <option key={s} value={s}>
                    {tt(`skills.${s}` as never)}
                  </option>
                ))}
              </SearchableSelect>
              <button type="button" className={btn} onClick={() => setDraft({ ...draft, usefulItems: draft.usefulItems.filter((_, j) => j !== i) })} aria-label={t("details.remove")}>
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className={`${btn} mt-1`}
            disabled={draft.usefulItems.length >= 12}
            onClick={() => setDraft({ ...draft, usefulItems: [...draft.usefulItems, { name: "", skill: "craft" }] })}
          >
            {t("details.addItem")}
          </button>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className={primary}
          disabled={busy || !draft.name.trim()}
          onClick={() => {
            run({ type: "details", patch: { ...draft, usefulItems: draft.usefulItems.filter((u) => u.name.trim()) } });
            setEditing(false);
          }}
        >
          {t("details.save")}
        </button>
        <button type="button" className={btn} onClick={() => setEditing(false)}>
          {t("details.cancel")}
        </button>
      </div>
    </section>
  );
}

function Item({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-ink/60">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function NumberField({ label, value, onChange, min = 0, max = 40 }: { label: string; value: number; onChange: (v: number) => void; min?: number; max?: number }) {
  return (
    <label className="flex flex-col text-sm">
      {label}
      <input
        inputMode="numeric"
        className="h-9 w-20 rounded-md border border-ink/30 bg-white/70 px-2 text-center"
        value={value}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value.replace(/\D/g, ""), 10);
          onChange(Number.isFinite(n) ? Math.max(min, Math.min(n, max)) : min);
        }}
      />
    </label>
  );
}
