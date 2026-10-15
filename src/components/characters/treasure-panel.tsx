"use client";

import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmButton } from "@/components/ui/confirmation";
import { useRollInput } from "@/components/dice/roll-input";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent, Craftsmanship } from "@/content/schemas";
import { CRAFTSMANSHIPS } from "@/content/schemas";
import { ATTRIBUTES, SKILLS_BY_ATTRIBUTE, type Attribute, type SkillId } from "@/rules/constants";
import type { Character, Derived } from "@/rules/character";
import { undertakingIssue, type Operation } from "@/rules/operations";
import { HEIR_MAX_RESERVE, HEIR_READY } from "@/rules/creation";
import {
  BANES_BY_CRAFT,
  CURSE_IDS,
  GREED_SHADOW,
  HOARDS,
  MAX_BANES,
  MAX_QUALITIES,
  SLOTS,
  isCarried,
  newUid,
  qualityDef,
  qualityFits,
  rollBlessing,
  rollHoard,
  enterHoard,
  blessingFor,
  validateFamousItem,
  type CurseId,
  type FamousItem,
  type FindNature,
  type HoardRating,
  type HoardRoll,
  type MagicalItem,
  type Slot,
} from "@/rules/treasure";
import { EYE } from "@/rules/dice";
import { localName, localText } from "@/lib/localize";
import { Chip } from "@/components/ui/choice";

const panel = "rounded-lg border border-gold/50 bg-parchment-light p-3";
const btn = "rounded-md border border-ink/30 px-3 py-1.5 text-sm hover:border-blood disabled:opacity-40";
const primary = "rounded-md bg-blood px-3 py-1.5 text-sm font-display text-parchment disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";
const ALL_SKILLS = ATTRIBUTES.flatMap((a) => SKILLS_BY_ATTRIBUTE[a]);

type Props = {
  character: Character;
  derived: Derived;
  content: CoreContent;
  busy: boolean;
  run: (op: Operation) => void;
  onCarried: (points: number) => void;
};

export function TreasurePanel({ character, content, busy, run, onCarried }: Props) {
  const t = useTranslations("sheet.treasure");
  const [rating, setRating] = useState<HoardRating>("lesser");
  const [heroes, setHeroes] = useState(1);
  const diceInput = useRollInput({ rating, heroes });
  const [hoard, setHoard] = useState<(HoardRoll & { claimId: string }) | null>(null);
  const [share, setShare] = useState(0);
  const [carried, setCarried] = useState(true);
  const [seed, setSeed] = useState<{ nature: FindNature; shadow: number } | null>(null);
  const carriedNow = character.state.carriedTreasure;
  const collected = Boolean(hoard && character.treasureClaims.includes(hoard.claimId));

  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("title")}</h2>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span>
          {t("total")} <strong className="font-display text-lg">{character.treasure}</strong>
        </span>
        <span className="flex items-center gap-1">
          {t("carried")}
          <button type="button" className={btn} aria-label={t("carriedLess")} disabled={carriedNow === 0} onClick={() => onCarried(carriedNow - 1)}>
            −
          </button>
          <strong className="w-8 text-center font-display text-lg">{carriedNow}</strong>
          <button type="button" className={btn} aria-label={t("carriedMore")} disabled={carriedNow >= character.treasure} onClick={() => onCarried(carriedNow + 1)}>
            +
          </button>
        </span>
      </div>
      <p className="mt-1 text-xs text-ink/60">{t("loadHelp")}</p>

      <div className="mt-3 border-t border-ink/10 pt-3">
        <h3 className="font-display">{t("hoard.title")}</h3>
        {diceInput.controls}{diceInput.dialog}
        <div className="mt-1 flex flex-wrap items-end gap-2 text-sm">
          <label className="flex flex-col">
            {t("hoard.rating")}
            <SearchableSelect className={input} value={rating} onChange={(e) => setRating(e.target.value as HoardRating)}>
              {(Object.keys(HOARDS) as HoardRating[]).map((r) => (
                <option key={r} value={r}>
                  {t(`hoard.ratings.${r}`)}
                </option>
              ))}
            </SearchableSelect>
          </label>
          <label className="flex flex-col">
            {t("hoard.heroes")}
            <input className={`${input} w-16 text-center`} inputMode="numeric" value={heroes} onChange={(e) => setHeroes(Math.max(1, Math.min(12, Number(e.target.value.replace(/\D/g, "")) || 1)))} />
          </label>
          <button
            type="button"
            className={primary}
            disabled={busy}
            onClick={() => diceInput.run(() => rollHoard(rating, heroes), (ask) => enterHoard(rating, heroes, ask), (h) => {
              setHoard({ ...h, claimId: crypto.randomUUID() });
              setShare(Math.round(h.value / heroes));
            })}
          >
            {t("hoard.roll")}
          </button>
        </div>
        {hoard && (
          <div className="mt-2 rounded-md border border-gold/40 p-2 text-sm" role="status">
            <p>{t("hoard.value", { dice: hoard.successDice.join(" + "), heroes: hoard.heroes, value: hoard.value })}</p>
            <p className="text-xs text-ink/60">{t("hoard.feat", { dice: hoard.featDice.map((f) => (f === EYE ? "👁" : f === 12 ? "ᚠ" : f)).join(" ") })}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1">
                {t("hoard.share")}
                <input className={`${input} w-16 text-center`} inputMode="numeric" value={share} onChange={(e) => setShare(Math.min(1000, Number(e.target.value.replace(/\D/g, "")) || 0))} />
              </label>
              <label className="flex items-center gap-1">
                <input type="checkbox" className="h-4 w-4" checked={carried} onChange={(e) => setCarried(e.target.checked)} />
                {t("hoard.carry")}
              </label>
              <button type="button" className={btn} disabled={busy || collected || share < 1} onClick={() => run({ type: "addTreasure", points: share, carried, claimId: hoard.claimId })}>
                {t(collected ? "hoard.collected" : "hoard.take")}
              </button>
            </div>
            {hoard.finds.length === 0 ? (
              <p className="mt-2">{t("hoard.noMagic")}</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-1">
                {hoard.finds.map((f, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-2">
                    <span>
                      {t(`natures.${f.nature}`)} ({f.die}){f.onEye && <strong className="text-blood"> · {t("hoard.greed", { points: f.greedShadow })}</strong>}
                    </span>
                    <button type="button" className={btn} onClick={() => setSeed({ nature: f.nature, shadow: f.greedShadow })}>
                      {t("hoard.claim")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="mt-3 border-t border-ink/10 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display">{t("magical")}</h3>
          {!seed && (
            <button type="button" className={btn} onClick={() => setSeed({ nature: "artefact", shadow: 0 })}>
              {t("addItem")}
            </button>
          )}
        </div>
        {seed && (
          <ItemForm
            key={`${seed.nature}-${seed.shadow}`}
            content={content}
            seed={seed}
            busy={busy}
            onCancel={() => setSeed(null)}
            onSubmit={(item, shadow) => {
              run({ type: "addMagicalItem", item, shadow });
              setSeed(null);
            }}
          />
        )}
        {character.magicalItems.length === 0 && !seed && <p className="mt-1 text-sm text-ink/60">{t("noItems")}</p>}
        <ul className="mt-2 flex flex-col gap-2">
          {character.magicalItems.map((item) => (
            <ItemCard key={item.uid} item={item} character={character} content={content} busy={busy} run={run} />
          ))}
        </ul>
      </div>
    </section>
  );
}

function ItemCard({ item, character, content, busy, run }: { item: MagicalItem; character: Character; content: CoreContent; busy: boolean; run: (op: Operation) => void }) {
  const t = useTranslations("sheet.treasure");
  const tt = useTranslations("terms");
  const tr = useTranslations();
  const locale = useLocale();
  const [target, setTarget] = useState("");
  const curse = item.curse ? content.curses.find((c) => c.id === item.curse!.id) : undefined;
  const rewarded = [...new Set(character.rewards.map((r) => r.target))].filter(
    (x) => (x === "armour" && character.gear.armour) || (x === "helm" && character.gear.helm) || (x === "shield" && character.gear.shield) || character.gear.weapons.includes(x),
  );
  const gearLabel = (x: string) =>
    x === "armour"
      ? localName(content.armour.find((a) => a.id === character.gear.armour) ?? { name: x }, locale)
      : x === "helm"
        ? tr("characters.wizard.helm")
        : x === "shield"
          ? localName(content.shields.find((s) => s.id === character.gear.shield) ?? { name: x }, locale)
          : localName(content.weapons.find((w) => w.id === x) ?? { name: x }, locale);

  return (
    <li className="rounded-md border border-ink/15 p-2 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong className="font-display text-base">{item.name}</strong>
        <span className="text-xs text-ink/60">
          {item.kind === "artefact" ? t(item.blessings.length > 1 ? "natures.wondrous" : "natures.artefact") : t("natures.famous")}
        </span>
      </div>
      {item.kind === "artefact" ? (
        <>
          <p>{t("blessings", { skills: item.blessings.map((s) => tt(`skills.${s}`)).join(", ") })}</p>
          <label className="mt-1 flex items-center gap-1">
            <input type="checkbox" className="h-4 w-4" checked={item.carried} disabled={busy} onChange={(e) => run({ type: "updateMagicalItem", uid: item.uid, patch: { carried: e.target.checked } })} />
            {t("carriedItem")}
          </label>
        </>
      ) : (
        <FamousDetails item={item} content={content} />
      )}
      {item.kind === "famous" && (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1">
            <input type="checkbox" className="h-4 w-4" checked={isCarried(item)} disabled={busy} onChange={(event) => run({ type: "updateMagicalItem", uid: item.uid, patch: { carried: event.target.checked } })} />
            {t("carriedItem")}
          </label>
          <label className="flex items-center gap-1">
            <input type="checkbox" className="h-4 w-4" checked={isCarried(item) && item.equipped} disabled={busy || !isCarried(item)} onChange={(e) => run({ type: "updateMagicalItem", uid: item.uid, patch: { equipped: e.target.checked } })} />
            {t("equipped")}
          </label>
          {item.qualities.some((q) => !q.active) && rewarded.length > 0 && (
            <>
              <SearchableSelect className={input} value={target} onChange={(e) => setTarget(e.target.value)} aria-label={t("treasuryGift")}>
                <option value="">{t("treasuryGift")}</option>
                {rewarded.map((x) => (
                  <option key={x} value={x}>
                    {gearLabel(x)} ({character.rewards.filter((r) => r.target === x).length})
                  </option>
                ))}
              </SearchableSelect>
              <ConfirmButton
                type="button"
                className={btn}
                disabled={busy || !target}
                message={t("treasuryConfirm", { item: gearLabel(target) })}
                onConfirm={() => run({ type: "treasury", uid: item.uid, target })}
              >
                {t("treasury")}
              </ConfirmButton>
            </>
          )}
        </div>
      )}
      {curse && item.curse && (
        <div className="mt-1 rounded border border-blood/30 bg-blood/5 p-1.5">
          <label className="flex items-center gap-1 font-semibold text-blood">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={item.curse.active}
              disabled={busy}
              onChange={(e) => run({ type: "updateMagicalItem", uid: item.uid, patch: { curse: { ...item.curse!, active: e.target.checked } } })}
            />
            {t("curse")}: {localName(curse, locale)}
            {item.curse.attribute && ` (${tt(`attributes.${item.curse.attribute}`)})`}
          </label>
          <p className="text-xs">{localText(curse, locale)}</p>
        </div>
      )}
      {item.notes && <p className="mt-1 whitespace-pre-wrap text-xs text-ink/70">{item.notes}</p>}
      <ConfirmButton
        type="button"
        className="mt-1 text-xs text-blood underline disabled:opacity-40"
        disabled={busy}
        message={t("confirmRemove", { name: item.name })}
        onConfirm={() => run({ type: "removeMagicalItem", uid: item.uid })}
      >
        {t("remove")}
      </ConfirmButton>
    </li>
  );
}

function FamousDetails({ item, content }: { item: FamousItem; content: CoreContent }) {
  const t = useTranslations("sheet.treasure");
  const locale = useLocale();
  const base =
    item.slot === "weapon"
      ? content.weapons.find((w) => w.id === item.baseId)
      : item.slot === "shield"
        ? content.shields.find((s) => s.id === item.baseId)
        : content.armour.find((a) => a.id === item.baseId);
  return (
    <>
      <p className="text-ink/70">
        {base ? localName(base, locale) : item.baseId} · {t(`crafts.${item.craftsmanship}`)}
        {item.banes.length > 0 && ` · ${t("banes")}: ${item.banes.map((b) => t(`baneTypes.${b}`)).join(", ")}`}
      </p>
      <ol className="mt-1 list-decimal pl-5">
        {item.qualities.map((q) => {
          const def = qualityDef(content, q.id)?.def;
          return (
            <li key={q.id} className={q.active ? "" : "text-ink/40"} title={def ? localText(def, locale) : undefined}>
              <strong>{def ? localName(def, locale) : q.id}</strong>
              {q.active ? def && <span className="text-xs"> — {localText(def, locale)}</span> : ` (${t("dormant")})`}
            </li>
          );
        })}
      </ol>
    </>
  );
}

type Draft = {
  kind: "artefact" | "famous";
  name: string;
  blessings: SkillId[];
  slot: Slot;
  baseId: string;
  craftsmanship: Craftsmanship;
  banes: FamousItem["banes"];
  qualities: string[];
  curse: CurseId | "";
  curseAttribute: Attribute;
  shadow: number;
  notes: string;
};

function ItemForm({
  content,
  seed,
  busy,
  onCancel,
  onSubmit,
}: {
  content: CoreContent;
  seed: { nature: FindNature; shadow: number };
  busy: boolean;
  onCancel: () => void;
  onSubmit: (item: MagicalItem, shadow: number) => void;
}) {
  const t = useTranslations("sheet.treasure");
  const tt = useTranslations("terms");
  const locale = useLocale();
  const [d, setD] = useState<Draft>({
    kind: seed.nature === "famous" ? "famous" : "artefact",
    name: "",
    blessings: seed.nature === "wondrous" ? ["awe", "lore"] : ["awe"],
    slot: "weapon",
    baseId: "sword",
    craftsmanship: "elven",
    banes: [],
    qualities: [],
    curse: "",
    curseAttribute: "strength",
    shadow: seed.shadow,
    notes: "",
  });
  const set = (patch: Partial<Draft>) => setD((x) => ({ ...x, ...patch }));
  const blessingInput = useRollInput(d);
  const curse = d.curse ? { id: d.curse, attribute: d.curse === "weakening" ? d.curseAttribute : undefined, active: true } : null;

  const famous: FamousItem = {
    uid: "preview0",
    kind: "famous",
    name: d.name || "?",
    slot: d.slot,
    baseId: d.baseId,
    craftsmanship: d.craftsmanship,
    banes: d.banes,
    qualities: d.qualities.map((id, i) => ({ id, active: i === 0 })),
    curse,
    equipped: true,
    notes: d.notes,
  };
  const issue = d.kind === "famous" ? (d.qualities.length === 0 ? "needsEnchanted" : validateFamousItem(content, famous)) : new Set(d.blessings).size !== d.blessings.length ? "duplicateBlessing" : null;
  const bases =
    d.slot === "weapon"
      ? content.weapons.filter((w) => w.proficiency !== "brawling")
      : d.slot === "shield"
        ? content.shields
        : content.armour.filter((a) => a.kind === (d.slot === "helm" ? "helm" : "armour"));
  const eligible = [...content.enchantedRewards.map((e) => e.id), ...content.rewards.map((r) => r.id)].filter((id) => {
    const q = qualityDef(content, id);
    return q && qualityFits(content, famous, q);
  });
  const bane = BANES_BY_CRAFT[d.craftsmanship] as readonly FamousItem["banes"][number][];

  const submit = () => {
    const common = { uid: newUid(), name: d.name.trim(), curse, notes: d.notes };
    onSubmit(d.kind === "famous" ? { ...famous, ...common } : { ...common, kind: "artefact", blessings: d.blessings, carried: true }, d.shadow);
  };

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-md border border-gold/50 p-2 text-sm">
      {blessingInput.controls}{blessingInput.dialog}
      <div className="flex flex-wrap gap-2">
        <Chip selected={d.kind === "artefact" && d.blessings.length === 1} onClick={() => set({ kind: "artefact", blessings: d.blessings.slice(0, 1) })}>
          {t("natures.artefact")}
        </Chip>
        <Chip selected={d.kind === "artefact" && d.blessings.length === 2} onClick={() => set({ kind: "artefact", blessings: [d.blessings[0], d.blessings[1] ?? "lore"] })}>
          {t("natures.wondrous")}
        </Chip>
        <Chip selected={d.kind === "famous"} onClick={() => set({ kind: "famous" })}>
          {t("natures.famous")}
        </Chip>
      </div>
      <label className="flex flex-col">
        {t("name")}
        <input className={input} maxLength={80} value={d.name} onChange={(e) => set({ name: e.target.value })} />
      </label>

      {d.kind === "artefact" && content.treasures.length > 0 && (
        <label className="flex flex-col">
          {t("fromIndex")}
          <SearchableSelect
            className={input}
            value=""
            onChange={(e) => {
              const x = content.treasures.find((i) => i.id === e.target.value);
              if (x) set({ name: localName(x, locale), blessings: x.blessings, notes: [x.text, x.curse].filter(Boolean).join(" ").slice(0, 1000) });
            }}
          >
            <option value="">—</option>
            {content.treasures.map((x) => (
              <option key={x.id} value={x.id}>
                {localName(x, locale)} ({x.blessings.map((s) => tt(`skills.${s}`)).join(", ")})
              </option>
            ))}
          </SearchableSelect>
        </label>
      )}

      {d.kind === "famous" && content.famousItems.length > 0 && (
        <label className="flex flex-col">
          {t("fromIndex")}
          <SearchableSelect
            className={input}
            value=""
            onChange={(e) => {
              const x = content.famousItems.find((i) => i.id === e.target.value);
              if (!x) return;
              set({
                name: localName(x, locale),
                slot: x.slot,
                baseId: x.baseId,
                craftsmanship: x.craftsmanship,
                banes: x.banes as FamousItem["banes"],
                qualities: x.qualities,
                curse: (x.curse ?? "") as Draft["curse"],
                notes: x.text.slice(0, 1000),
              });
            }}
          >
            <option value="">—</option>
            {content.famousItems.map((x) => (
              <option key={x.id} value={x.id}>
                {localName(x, locale)} ({t(`crafts.${x.craftsmanship}`)})
              </option>
            ))}
          </SearchableSelect>
        </label>
      )}

      {d.kind === "artefact" &&
        d.blessings.map((s, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2">
            <span>{t("blessing", { n: i + 1 })}</span>
            <SearchableSelect className={input} value={s} onChange={(e) => set({ blessings: d.blessings.map((x, j) => (j === i ? (e.target.value as SkillId) : x)) })}>
              {ALL_SKILLS.map((k) => (
                <option key={k} value={k}>
                  {tt(`skills.${k}`)}
                </option>
              ))}
            </SearchableSelect>
            <button type="button" className={btn} onClick={() => blessingInput.run(() => rollBlessing(), async (ask) => {
              const { successDice: [group, skill] } = await ask({ success: 2 });
              return blessingFor(group, skill);
            }, (blessing) => set({ blessings: d.blessings.map((x, j) => j === i ? blessing : x) }))}>
              {t("rollBlessing")}
            </button>
          </div>
        ))}

      {d.kind === "famous" && (
        <>
          <div className="flex flex-wrap gap-2">
            <label className="flex flex-col">
              {t("slot")}
              <SearchableSelect
                className={input}
                value={d.slot}
                onChange={(e) => {
                  const slot = e.target.value as Slot;
                  const first = slot === "weapon" ? "sword" : slot === "shield" ? "shield" : slot === "helm" ? "helm" : "mail-shirt";
                  set({ slot, baseId: first, qualities: [] });
                }}
              >
                {SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {t(`slots.${s}`)}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className="flex flex-col">
              {t("base")}
              <SearchableSelect className={input} value={d.baseId} onChange={(e) => set({ baseId: e.target.value, qualities: [] })}>
                {bases.map((b) => (
                  <option key={b.id} value={b.id}>
                    {localName(b, locale)}
                  </option>
                ))}
              </SearchableSelect>
            </label>
            <label className="flex flex-col">
              {t("craftsmanship")}
              <SearchableSelect className={input} value={d.craftsmanship} onChange={(e) => set({ craftsmanship: e.target.value as Craftsmanship, banes: [], qualities: [] })}>
                {CRAFTSMANSHIPS.map((c) => (
                  <option key={c} value={c}>
                    {t(`crafts.${c}`)}
                  </option>
                ))}
              </SearchableSelect>
            </label>
          </div>
          {bane.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span>{t("banesPick", { max: MAX_BANES[d.craftsmanship] })}</span>
              {bane.map((b) => (
                <Chip
                  key={b}
                  selected={d.banes.includes(b)}
                  disabled={!d.banes.includes(b) && d.banes.length >= MAX_BANES[d.craftsmanship]}
                  onClick={() => set({ banes: d.banes.includes(b) ? d.banes.filter((x) => x !== b) : [...d.banes, b] })}
                >
                  {t(`baneTypes.${b}`)}
                </Chip>
              ))}
            </div>
          )}
          {Array.from({ length: Math.min(MAX_QUALITIES, d.qualities.length + 1) }, (_, i) => (
            <label key={i} className="flex flex-wrap items-center gap-2">
              {t("quality", { n: i + 1 })}
              <SearchableSelect
                className={`${input} flex-1`}
                value={d.qualities[i] ?? ""}
                onChange={(e) => {
                  const next = [...d.qualities];
                  if (e.target.value) next[i] = e.target.value;
                  else next.splice(i);
                  set({ qualities: next });
                }}
              >
                <option value="">—</option>
                {eligible
                  .filter((id) => id === d.qualities[i] || !d.qualities.includes(id))
                  .map((id) => {
                    const q = qualityDef(content, id)!;
                    return (
                      <option key={id} value={id}>
                        {localName(q.def, locale)}
                        {q.kind === "enchanted" ? " ✦" : ""}
                      </option>
                    );
                  })}
              </SearchableSelect>
            </label>
          ))}
          <p className="text-xs text-ink/60">{t("qualitiesHelp")}</p>
        </>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col">
          {t("curse")}
          <SearchableSelect className={input} value={d.curse} onChange={(e) => set({ curse: e.target.value as CurseId | "" })}>
            <option value="">{t("noCurse")}</option>
            {CURSE_IDS.map((c) => (
              <option key={c} value={c}>
                {localName(content.curses.find((x) => x.id === c) ?? { name: c }, locale)}
              </option>
            ))}
          </SearchableSelect>
        </label>
        {d.curse === "weakening" && (
          <SearchableSelect className={input} value={d.curseAttribute} onChange={(e) => set({ curseAttribute: e.target.value as Attribute })} aria-label={t("curseAttribute")}>
            {ATTRIBUTES.map((a) => (
              <option key={a} value={a}>
                {tt(`attributes.${a}`)}
              </option>
            ))}
          </SearchableSelect>
        )}
        <label className="flex flex-col">
          {t("greedShadow")}
          <SearchableSelect className={input} value={d.shadow} onChange={(e) => set({ shadow: Number(e.target.value) })}>
            {[0, ...Object.values(GREED_SHADOW)].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </SearchableSelect>
        </label>
      </div>
      <label className="flex flex-col">
        {t("notes")}
        <textarea className="rounded-md border border-ink/30 bg-white/70 p-2" rows={2} maxLength={1000} value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>
      {issue && d.name && <p className="text-blood">{t(`issues.${issue}` as never)}</p>}
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={busy || !d.name.trim() || Boolean(issue)} onClick={submit}>
          {t("save")}
        </button>
        <button type="button" className={btn} onClick={onCancel}>
          {t("cancel")}
        </button>
      </div>
    </div>
  );
}

export function HeirPanel({ id, character, busy, run }: { id: string; character: Character; busy: boolean; run: (op: Operation) => void }) {
  const t = useTranslations("sheet.heir");
  const [name, setName] = useState("");
  const [points, setPoints] = useState(1);
  const { heir } = character;
  const max = Math.max(0, Math.min(5, character.treasure, character.adventurePoints, HEIR_MAX_RESERVE - heir.reserve));
  return (
    <section className={panel}>
      <h2 className="font-display text-xl">{t("title")}</h2>
      <p className="text-sm">
        {heir.name ? t("status", { name: heir.name, reserve: heir.reserve, max: HEIR_MAX_RESERVE }) : t("none")}
        {heir.reserve >= HEIR_READY && <strong className="ml-2 text-blood">{t("ready")}</strong>}
      </p>
      <div className="mt-2 flex flex-wrap items-end gap-2 text-sm">
        {!heir.name && (
          <label className="flex flex-col">
            {t("name")}
            <input className={input} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label className="flex flex-col">
          {t("points")}
          <SearchableSelect className={input} value={Math.min(points, Math.max(1, max))} onChange={(e) => setPoints(Number(e.target.value))}>
            {Array.from({ length: Math.max(1, max) }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </SearchableSelect>
        </label>
        <button
          type="button"
          className={btn}
          disabled={busy || Boolean(undertakingIssue(character, "raise-heir")) || max === 0 || (!heir.name && !name.trim())}
          onClick={() => run({ type: "raiseHeir", name: name.trim(), points: Math.min(points, max) })}
        >
          {t("raise")}
        </button>
        {heir.reserve >= HEIR_READY && !character.retired && !character.succumbed && (
          <Link href={`/characters/new?heir=${id}`} className={primary}>
            {t("create", { name: heir.name })}
          </Link>
        )}
      </div>
      <p className="mt-2 text-xs text-ink/60">{t("help")}</p>
    </section>
  );
}
