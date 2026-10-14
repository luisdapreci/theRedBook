"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { CoreContent } from "@/content/schemas";
import { resolveArmour, resolveShield, resolveWeapon, weaponRefs, type Character, type Derived } from "@/rules/character";
import { weaponAllowed } from "@/rules/creation";
import { STANDARDS_OF_LIVING } from "@/rules/constants";
import { equippedFamous } from "@/rules/treasure";
import type { Operation } from "@/rules/operations";
import { localName } from "@/lib/localize";

const btn = "rounded-md border border-ink/30 px-2 py-1 text-sm hover:border-blood disabled:opacity-40";
const input = "h-9 rounded-md border border-ink/30 bg-white/70 px-2 text-sm";

type Props = { character: Character; derived: Derived; content: CoreContent; busy: boolean; run: (op: Operation) => void };

/** War gear list with editing: weapons found or bought, armour and shields within the Standard of Living (p. 49, 100). */
export function GearPanel({ character, derived, content, busy, run }: Props) {
  const t = useTranslations();
  const ts = useTranslations("sheet.gear");
  const locale = useLocale();
  const [editing, setEditing] = useState(false);
  const [newWeapon, setNewWeapon] = useState("");
  const culture = content.cultures.find((c) => c.id === character.cultureId)!;
  const rewardNames = (target: string) =>
    character.rewards.filter((r) => r.target === target).map((r) => localName(content.rewards.find((x) => x.id === r.id) ?? { name: r.id }, locale));
  const hasReward = (target: string) => character.rewards.some((r) => r.target === target);
  const affordable = (min: string | null) => !min || STANDARDS_OF_LIVING.indexOf(derived.standardOfLiving) >= STANDARDS_OF_LIVING.indexOf(min as never);

  const armour = resolveArmour(content, character, "armour");
  const helm = resolveArmour(content, character, "helm");
  const shield = resolveShield(content, character);
  const qualityNames = (ids: string[]) => ids.map((id) => localName(content.enchantedRewards.find((e) => e.id === id) ?? content.rewards.find((r) => r.id === id) ?? { name: id }, locale));
  const setNote = (ref: string, text: string) => {
    const notes = { ...character.gearNotes };
    if (text.trim()) notes[ref] = text.trim().slice(0, 120);
    else delete notes[ref];
    if ((character.gearNotes[ref] ?? "") !== (notes[ref] ?? "")) run({ type: "details", patch: { gearNotes: notes } });
  };
  const note = (ref: string, item: string) =>
    editing ? (
      <input
        key={character.gearNotes[ref] ?? ""}
        className={`${input} mt-1 w-full`}
        maxLength={120}
        defaultValue={character.gearNotes[ref] ?? ""}
        placeholder={ts("notes")}
        aria-label={ts("notesFor", { item })}
        disabled={busy}
        onBlur={(e) => setNote(ref, e.target.value)}
      />
    ) : (
      character.gearNotes[ref] && <span className="block text-xs italic text-ink/70">{character.gearNotes[ref]}</span>
    );

  return (
    <div>
      <div className="mb-1 mt-3 flex items-center justify-between gap-2">
        <h3 className="font-display">{t("characters.warGear")}</h3>
        <button type="button" className={btn} onClick={() => setEditing((e) => !e)} aria-expanded={editing}>
          {editing ? ts("done") : ts("edit")}
        </button>
      </div>
      <ul className="text-sm">
        {weaponRefs(character).map((ref) => {
          const w = resolveWeapon(content, character, ref);
          if (!w) return null;
          const damage = w.def.damage + (w.rewards.includes("grievous") ? 1 : 0);
          const injuries = [w.def.injury, w.def.injury2h].filter((x) => x != null).map((x) => x! + (w.rewards.includes("fell") ? 2 : 0));
          const extras = w.famous ? qualityNames([...w.rewards, ...w.enchanted]) : rewardNames(ref);
          const traits = [
            w.def.grip !== "one-handed" && ts(`traits.${w.def.grip}`),
            w.def.ranged && ts("traits.ranged"),
            w.def.thrown && ts("traits.thrown"),
            w.def.noPiercingBlow && ts("traits.noPiercingBlow"),
          ].filter(Boolean);
          return (
            <li key={ref} className="flex items-center justify-between gap-2 border-b border-ink/10 py-1">
              <span className="min-w-0 flex-1">
                <strong>{w.famous ? `★ ${w.famous.name}` : localName(w.def, locale)}</strong>{" "}
                {w.famous && <span className="text-ink/60">({localName(w.def, locale)}) </span>}
                {t("characters.weaponStats", { damage, injury: injuries.join("/") || "—", load: w.def.load })}
                {traits.length > 0 && <span className="text-ink/60"> · {traits.join(", ")}</span>}
                {extras.length > 0 && <span className="text-gold"> · {extras.join(", ")}</span>}
                {note(ref, w.famous ? w.famous.name : localName(w.def, locale))}
              </span>
              {editing && !w.famous && (
                <button
                  type="button"
                  className={btn}
                  disabled={busy || hasReward(ref)}
                  title={hasReward(ref) ? ts("rewardImmune") : undefined}
                  aria-label={ts("remove", { item: localName(w.def, locale) })}
                  onClick={() => run({ type: "removeWeapon", id: ref })}
                >
                  ×
                </button>
              )}
            </li>
          );
        })}
        {[
          { item: armour, label: armour && (armour.famous ? `★ ${armour.famous.name}` : localName(armour.def, locale)) },
          { item: helm, label: helm && (helm.famous ? `★ ${helm.famous.name}` : t("characters.wizard.helm")) },
        ].map(({ item, label }) => {
          if (!item) return null;
          const extras = item.famous ? qualityNames([...item.rewards, ...item.enchanted]) : rewardNames(item.ref);
          return (
            <li key={item.ref} className="border-b border-ink/10 py-1">
              {label}
              {item.famous && <span className="text-ink/60"> ({localName(item.def, locale)})</span>}{" "}
              {t("characters.armourStats", { protection: item.def.protection, load: item.def.load })}
              {extras.length > 0 && <span className="text-gold"> · {extras.join(", ")}</span>}
              {note(item.ref, label ?? "")}
            </li>
          );
        })}
        {shield && (
          <li className="border-b border-ink/10 py-1">
            {shield.famous ? `★ ${shield.famous.name}` : localName(shield.def, locale)}
            {shield.famous && <span className="text-ink/60"> ({localName(shield.def, locale)})</span>}{" "}
            {t("characters.shieldStats", { parry: shield.def.parry, load: shield.def.load })}
            {(shield.famous ? qualityNames([...shield.rewards, ...shield.enchanted]) : rewardNames(shield.ref)).map((x) => (
              <span key={x} className="text-gold"> · {x}</span>
            ))}
            {note(shield.ref, shield.famous ? shield.famous.name : localName(shield.def, locale))}
          </li>
        )}
      </ul>

      {editing && (
        <div className="mt-2 flex flex-col gap-2 rounded-md border border-ink/15 p-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <select className={`${input} flex-1`} value={newWeapon} onChange={(e) => setNewWeapon(e.target.value)} aria-label={ts("addWeapon")}>
              <option value="">{ts("chooseWeapon")}</option>
              {content.weapons
                .filter((w) => w.id !== "unarmed" && weaponAllowed(culture, w.id) && !character.gear.weapons.includes(w.id))
                .map((w) => (
                  <option key={w.id} value={w.id}>
                    {localName(w, locale)}
                  </option>
                ))}
            </select>
            <button
              type="button"
              className={btn}
              disabled={busy || !newWeapon}
              onClick={() => {
                run({ type: "addWeapon", id: newWeapon });
                setNewWeapon("");
              }}
            >
              {ts("addWeapon")}
            </button>
          </div>
          <label className="flex flex-wrap items-center gap-2">
            {t("characters.wizard.armour")}
            <select
              className={`${input} flex-1`}
              value={character.gear.armour ?? ""}
              disabled={busy || hasReward("armour") || equippedFamous(character, "armour").length > 0}
              onChange={(e) => run({ type: "setArmour", id: e.target.value || null })}
            >
              <option value="">{t("characters.wizard.none")}</option>
              {content.armour
                .filter((a) => a.kind === "armour")
                .map((a) => (
                  <option key={a.id} value={a.id} disabled={!affordable(a.minStandard)}>
                    {localName(a, locale)} — {t("characters.armourStats", { protection: a.protection, load: a.load })}
                    {!affordable(a.minStandard) && ` (${t(`terms.standards.${a.minStandard!}`)})`}
                  </option>
                ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={character.gear.helm}
              disabled={busy || (character.gear.helm && hasReward("helm")) || equippedFamous(character, "helm").length > 0}
              onChange={(e) => run({ type: "setHelm", value: e.target.checked })}
            />
            {t("characters.wizard.helm")}
          </label>
          <label className="flex flex-wrap items-center gap-2">
            {ts("shield")}
            <select
              className={`${input} flex-1`}
              value={character.gear.shield ?? ""}
              disabled={busy || hasReward("shield") || equippedFamous(character, "shield").length > 0}
              onChange={(e) => run({ type: "setShield", id: e.target.value || null })}
            >
              <option value="">{t("characters.wizard.noShield")}</option>
              {content.shields
                .filter((s) => !culture.shieldsForbidden.includes(s.id))
                .map((s) => (
                  <option key={s.id} value={s.id} disabled={!affordable(s.minStandard)}>
                    {localName(s, locale)} — {t("characters.shieldStats", { parry: s.parry, load: s.load })}
                    {!affordable(s.minStandard) && ` (${t(`terms.standards.${s.minStandard!}`)})`}
                  </option>
                ))}
            </select>
          </label>
          <p className="text-xs text-ink/60">{ts("help")}</p>
        </div>
      )}
    </div>
  );
}
