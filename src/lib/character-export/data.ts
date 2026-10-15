import type { CoreContent } from "@/content/schemas";
import type { MessageKeys, Messages, NestedKeyOf } from "next-intl";
import { localName } from "@/lib/localize";
import { deriveStats, itemLoad, resolveArmour, resolveShield, resolveWeapon, weaponLoad, weaponRefs, weaponSheetStats, type Character } from "@/rules/character";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, SKILLS, type SkillId } from "@/rules/constants";
import { MORIA_FLAW_PREFIX } from "@/rules/operations";
import { STRIDER_FELLOWSHIP } from "@/rules/strider";
import { isCarried } from "@/rules/treasure";
import { CharacterExportError, fieldName, templateForCulture, type TemplateId } from "./templates";

export type ExportTranslate = (key: MessageKeys<Messages, NestedKeyOf<Messages>>, values?: Record<string, string | number>) => string;
export type ExportSection = { label: string; value: string };
export type ExportCompany = { patrons: string[]; fellowship: number };
export type CharacterExportData = {
  name: string;
  template: TemplateId;
  text: Record<string, ExportSection>;
  checks: Record<string, boolean>;
  sections: ExportSection[];
  continuation: string;
  seeContinuation: string;
};

export function mapCharacterExport(character: Character, content: CoreContent, locale: string, t: ExportTranslate, company?: ExportCompany): CharacterExportData {
  const template = templateForCulture(character.cultureId);
  const d = deriveStats(content, character);
  const culture = content.cultures.find((entry) => entry.id === character.cultureId);
  const calling = content.callings.find((entry) => entry.id === character.callingId);
  if (!culture || (character.callingId && !calling)) throw new CharacterExportError("data");
  const name = (entry: { name: string; es?: { name?: string } } | undefined): string => {
    if (!entry) throw new CharacterExportError("data");
    return localName(entry, locale);
  };
  const findName = (entries: { id: string; name: string; es?: { name?: string } }[], id: string) => name(entries.find((entry) => entry.id === id));
  const skillName = (id: SkillId) => t(`terms.skills.${id}`);
  const qualityName = (id: string) => findName([...content.rewards, ...content.enchantedRewards], id);
  const text: CharacterExportData["text"] = {};
  const checks: CharacterExportData["checks"] = {};
  const sections: ExportSection[] = [];
  const put = (field: string, value: string | number, label: string) => { text[field] = { value: String(value), label }; };
  const extra = (label: string, value: string | number) => { if (String(value).trim()) sections.push({ label, value: String(value) }); };

  put("Name", character.name, t("sheet.details.name"));
  put("Heroic Culture", name(culture), t("characterExport.culture"));
  put("Cultural Blessing", name(culture.blessing), t("characterExport.blessing"));
  put("Calling", calling ? name(calling) : "", t("characterExport.calling"));
  put("Age", character.age ?? "", t("sheet.details.age"));
  put("Standard of Living", t(`terms.standards.${d.standardOfLiving}`), t("sheet.details.standard"));
  put("Treasure", character.treasure, t("characters.treasure"));
  put("Patron", company?.patrons.join(", ") || character.patron, t("sheet.details.patron"));
  put("Shadow Path", calling ? name(calling.shadowPath) : "", t("characters.shadowPath"));
  // The Mentha pregen uses the legacy "burglar" spelling for Burglary.
  const featureIds = character.distinctiveFeatures.map((id) => id === "burglar" && calling?.feature.id === "burglary" ? "burglary" : id);
  const features = featureIds.map((id) => findName([...content.distinctiveFeatures, ...(calling ? [calling.feature] : [])], id));
  if (calling && !featureIds.includes(calling.feature.id)) features.push(name(calling.feature));
  if (character.striderMode && !character.distinctiveFeatures.includes("strider")) features.push(t("sheet.striderBadge"));
  put("Distinctive Features A", features[0] ?? "", t("characters.distinctiveFeaturesLabel"));
  put("Distinctive Features B", features.slice(1).join(", "), t("characters.distinctiveFeaturesLabel"));
  put("Flaws", character.flaws.map((id) => {
    if (!id.startsWith(MORIA_FLAW_PREFIX)) return findName(calling?.flaws ?? [], id);
    const flaw = (["distracted", "mistrustful", "blinded", "jealous"] as const).find((flaw) => flaw === id.slice(MORIA_FLAW_PREFIX.length));
    if (!flaw) throw new CharacterExportError("data");
    return t(`sheet.moriaMadness.${flaw}`);
  }).join(", "), t("characterExport.flaws"));
  for (const attr of ATTRIBUTES) {
    put(`${fieldName(attr)} Rating`, character.attributes[attr], t(`terms.attributes.${attr}`));
    put(`${fieldName(attr)} TN`, d.tn[attr], `${t(`terms.attributes.${attr}`)} ${t("characters.tn")}`);
  }
  for (const [field, value, key] of [
    ["Endurance", d.maxEndurance, "characters.maxEndurance"], ["Hope", d.maxHope, "characters.maxHope"],
    ["Parry 1", d.parry, "characters.parry"], ["Current Endurance", character.state.endurance, "characters.endurance"],
    ["Current Hope", character.state.hope, "characters.hope"], ["Load", d.load, "characters.load"],
    ["Fatigue", character.state.fatigue, "characters.fatigue"], ["Shadow Points", character.state.shadow, "characters.shadow"],
    ["Shadow Scars", character.state.shadowScars, "characters.shadowScars"],
    ["Valour", character.valour, "characters.valour"], ["Wisdom", character.wisdom, "characters.wisdom"],
    ["Adventure Points", character.adventurePoints, "characterExport.adventurePoints"], ["Skill Points", character.skillPoints, "characterExport.skillPoints"],
  ] as const) put(field, value, t(key));
  put("Fellowship Score", company?.fellowship ?? "", t("sheet.details.fellowshipScore"));
  if (!company && character.striderMode) extra(t("sheet.details.fellowshipScore"), t("sheet.details.striderFellowship", { value: STRIDER_FELLOWSHIP }));
  if (!character.striderMode) extra(t("sheet.details.fellowshipFocus"), character.fellowshipFocus);
  put("Injury", character.state.injury, t("characterExport.injury"));
  put("Travelling Gear", character.travellingGear, t("sheet.details.travellingGear"));
  for (const skill of SKILLS) {
    checks[`${fieldName(skill)} - Favoured Skill`] = character.favouredSkills.includes(skill);
    for (let rank = 1; rank <= 6; rank++) checks[`${fieldName(skill)} - Rank ${rank}`] = character.skills[skill] >= rank;
  }
  for (const proficiency of COMBAT_PROFICIENCIES) {
    for (let rank = 1; rank <= 6; rank++) checks[`${fieldName(proficiency)} - Rank ${rank}`] = character.proficiencies[proficiency] >= rank;
  }
  checks.Weary = d.weary;
  checks.Miserable = d.miserable;
  checks.Wounded = character.state.wounded;

  const gearName = (ref: string): string => {
    const item = ref === "armour" || ref === "helm" ? resolveArmour(content, character, ref)
      : ref === "shield" ? resolveShield(content, character) : resolveWeapon(content, character, ref);
    return item?.famous ? item.famous.name : name(item?.def);
  };
  put("Rewards", character.rewards.map((reward) => `${qualityName(reward.id)} (${gearName(reward.target)})`).join("\n"), t("characterExport.rewards"));
  put("Virtues", character.virtues.map((virtue) => {
    const choices = [...(virtue.skills ?? []).map(skillName), ...(virtue.attribute ? [t(`terms.attributes.${virtue.attribute}`)] : [])];
    return `${findName(content.virtues, virtue.id)}${choices.length ? ` (${choices.join(", ")})` : ""}`;
  }).join("\n"), t("characterExport.virtues"));

  for (const [index, ref] of weaponRefs(character).entries()) {
    const weapon = resolveWeapon(content, character, ref);
    if (!weapon) throw new CharacterExportError("data");
    const stats = { ...weaponSheetStats(weapon), load: weaponLoad(weapon, character.proficiencies) };
    const traits = [
      weapon.def.grip !== "one-handed" ? t(`sheet.gear.traits.${weapon.def.grip}`) : "",
      weapon.def.ranged ? t("sheet.gear.traits.ranged") : "",
      weapon.def.thrown ? t("sheet.gear.traits.thrown") : "",
      weapon.def.noPiercingBlow ? t("sheet.gear.traits.noPiercingBlow") : "",
    ].filter(Boolean);
    const notes = [...traits, ...[...weapon.rewards, ...weapon.enchanted].map(qualityName), character.gearNotes[ref] ?? ""].filter(Boolean).join("; ");
    const label = `${t("characters.warGear")} ${index + 1}`;
    if (index < 4) {
      const row = index + 1;
      put(`War Gear ${row}`, gearName(ref), label);
      put(`Damage ${row}`, stats.damage, `${label}: ${t("characterExport.damage")}`);
      put(`Injury ${row}`, stats.injury, `${label}: ${t("characterExport.injury")}`);
      put(`Load ${row}`, stats.load, `${label}: ${t("characters.load")}`);
      put(`Notes ${row}`, notes, `${label}: ${t("sheet.details.notes")}`);
    } else {
      extra(label, `${gearName(ref)}\n${t("characters.weaponStats", stats)}\n${notes}`);
    }
  }
  for (const [slot, field, protection, load] of [
    ["armour", "Armour", "Protection 1", "Load 5"], ["helm", "Helm", "Protection 2", "Load 6"],
  ] as const) {
    const item = resolveArmour(content, character, slot);
    if (!item) continue;
    put(field, gearName(slot), t(`sheet.treasure.slots.${slot}`));
    put(protection, `${item.def.protection}d`, t("characters.protection"));
    put(load, itemLoad(item, character.valour, culture.blessing.id === "redoubtable"), `${t(`sheet.treasure.slots.${slot}`)}: ${t("characters.load")}`);
    extra(gearName(slot), [...[...item.rewards, ...item.enchanted].map(qualityName), character.gearNotes[item.ref] ?? character.gearNotes[slot] ?? ""].filter(Boolean).join("; "));
  }
  const shield = resolveShield(content, character);
  if (shield) {
    put("Shield", gearName("shield"), t("sheet.gear.shield"));
    put("Parry 2", d.shieldParry, `${t("sheet.gear.shield")}: ${t("characters.parry")}`);
    put("Load 7", itemLoad(shield, character.valour, false), `${t("sheet.gear.shield")}: ${t("characters.load")}`);
    extra(gearName("shield"), [...[...shield.rewards, ...shield.enchanted].map(qualityName), character.gearNotes[shield.ref] ?? character.gearNotes.shield ?? ""].filter(Boolean).join("; "));
  }
  extra(t("sheet.details.usefulItems"), character.usefulItems.map((item) => `${item.name} (${skillName(item.skill)})`).join("\n"));
  extra(t("sheet.details.notes"), character.notes);
  extra(t("sheet.details.tnBase"), d.tnBase);
  if (character.journeyRole) extra(t("sheet.details.journeyRole"), t(`sheet.roles.${character.journeyRole}`));
  if (character.enemyLore) {
    const enemy = (["evil-men", "orcs", "spiders", "trolls", "wargs", "undead"] as const).find((enemy) => enemy === character.enemyLore);
    if (!enemy) throw new CharacterExportError("data");
    extra(t("characterExport.enemyLore"), t(`terms.enemies.${enemy}`));
  }
  if (character.backstory) extra(t("characters.backstoryLabel"), findName(content.lifepaths.backstories, character.backstory));
  if (character.majorEvent) extra(t("characters.majorEventLabel"), findName(content.lifepaths.majorEvents, character.majorEvent.id));
  if (d.curseShadow) extra(t("characterExport.curseShadow"), d.curseShadow);
  if (character.state.injuryDays) extra(t("characterExport.injuryDays"), character.state.injuryDays);
  if (character.state.poison) extra(t("sheet.poisoned"), t(`characterExport.poisonLevels.${character.state.poison}`));
  if (character.state.blackShadow) extra(t("characterExport.status"), t("sheet.blackShadow.status", { days: character.state.blackShadow }));
  if (character.state.endurance === 0 || character.state.conditions.includes("unconscious")) extra(t("characterExport.status"), t("sheet.conditions.unconscious"));
  if (character.state.conditions.includes("shield-smashed")) extra(t("characterExport.status"), t("sheet.conditions.shield-smashed"));
  if (character.state.carriedTreasure) extra(t("sheet.treasure.carried"), character.state.carriedTreasure);
  if (d.mountVigour) extra(t("sheet.details.mount"), t("sheet.details.vigour", { vigour: d.mountVigour }));
  for (const [active, label] of [[d.illFavoured, "sheet.illFavoured"], [character.state.dying, "characters.dying"],
    [character.succumbed, "sheet.succumbed"], [character.retired, "sheet.retired"]] as const) {
    if (active) extra(t("characterExport.status"), t(label));
  }
  for (const item of character.magicalItems) {
    const parts = [t(isCarried(item) ? "sheet.treasure.carriedItem" : "characterExport.notCarried")];
    if (item.kind === "famous") {
      const base = item.slot === "weapon" ? content.weapons : item.slot === "shield" ? content.shields : content.armour;
      parts.push(findName(base, item.baseId), t(`sheet.treasure.crafts.${item.craftsmanship}`));
      parts.push(t(item.equipped ? "sheet.treasure.equipped" : "characterExport.notEquipped"));
      parts.push(...item.qualities.map((quality) => `${qualityName(quality.id)}${quality.active ? "" : ` (${t("sheet.treasure.dormant")})`}`));
      if (item.banes.length) parts.push(`${t("sheet.treasure.banes")}: ${item.banes.map((bane) => t(`sheet.treasure.baneTypes.${bane}`)).join(", ")}`);
    } else parts.push(...item.blessings.map(skillName));
    if (item.curse) {
      parts.push(`${t("sheet.treasure.curse")}: ${findName(content.curses, item.curse.id)}${item.curse.attribute ? ` (${t(`terms.attributes.${item.curse.attribute}`)})` : ""}${item.curse.active ? "" : ` (${t("sheet.treasure.dormant")})`}`);
    }
    if (item.notes) parts.push(item.notes);
    extra(`${t("sheet.treasure.magical")}: ${item.name}`, parts.join("\n"));
  }
  return { name: character.name, template, text, checks, sections, continuation: t("characterExport.continuation"), seeContinuation: t("characterExport.seeContinuation") };
}
