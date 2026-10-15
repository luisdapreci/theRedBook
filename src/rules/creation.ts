import { z } from "zod";
import {
  ATTRIBUTES,
  COMBAT_PROFICIENCIES,
  SKILLS,
  STANDARDS_OF_LIVING,
  type Attribute,
  type CombatProficiency,
  type SkillId,
  type StandardOfLiving,
} from "./constants";
import type { CoreContent, Culture } from "@/content/schemas";
import { EVENT_EXPERIENCE, EVENT_SKILLS, EVENT_STANDARD, EVENT_TN, majorEventSchema, shiftStandard } from "./lifepath";

// Core Rulebook p. 46: previous experience costs per level reached.
export const SKILL_LEVEL_COST = [0, 1, 2, 3, 5] as const;
export const PROFICIENCY_LEVEL_COST = [0, 2, 4, 6] as const;
export const PREVIOUS_EXPERIENCE_POINTS = 10;
/** Strider Mode p. 4: lone heroes get 15 points of previous experience. */
export const STRIDER_EXPERIENCE_POINTS = 15;
/** p. 56-57: an heir is ready at 10 reserve points; the reserve caps at 20. */
export const HEIR_READY = 10;
export const HEIR_MAX_RESERVE = 20;

/** Facts about the retiring hero that shape the heir's creation (p. 57). */
export type HeirContext = {
  reserve: number;
  standard: StandardOfLiving;
  favouredSkills: SkillId[];
  /** Ids of items that can be passed on as Heirlooms. */
  heirlooms: string[];
};

/** p. 57: one Heirloom at 15+ reserve, two at 20. */
export const heirloomAllowance = (reserve: number) => (reserve >= 20 ? 2 : reserve >= 15 ? 1 : 0);

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);
const attribute = z.enum(ATTRIBUTES);
const proficiency = z.enum(COMBAT_PROFICIENCIES);

export const virtueChoiceSchema = z.object({
  id: z.string(),
  skills: z.array(skillId).optional(),
  attribute: attribute.optional(),
});

export const rewardChoiceSchema = z.object({
  id: z.string(),
  /** "armour" | "helm" | "shield" or a weapon id. */
  target: z.string(),
});

export const usefulItemSchema = z.object({ name: z.string().min(1).max(80), skill: skillId });

/** Choices made in the creation wizard; everything else is derived from them. */
export const creationSchema = z.object({
  name: z.string().trim().min(1).max(60),
  age: z.number().int().min(1).max(999).optional(),
  cultureId: z.string(),
  attributeSet: z.number().int().min(0).max(5),
  kingsOfMenAttribute: attribute.optional(),
  cultureFavouredSkill: skillId,
  cultureProficiency: proficiency,
  extraProficiency: proficiency,
  distinctiveFeatures: z.array(z.string()).length(2),
  callingId: z.string(),
  callingFavouredSkills: z.array(skillId).length(2),
  enemyLore: z.enum(["evil-men", "orcs", "spiders", "trolls", "wargs", "undead"]).optional(),
  skillRaises: z.partialRecord(skillId, z.number().int().min(0).max(4)).default({}),
  proficiencyRaises: z.partialRecord(proficiency, z.number().int().min(0).max(3)).default({}),
  weapons: z.array(z.string()).max(4),
  armour: z.string().nullable(),
  helm: z.boolean(),
  shield: z.string().nullable(),
  usefulItems: z.array(usefulItemSchema).max(4),
  virtue: virtueChoiceSchema,
  reward: rewardChoiceSchema,
  striderMode: z.boolean().optional(),
  tnBase: z.union([z.literal(18), z.literal(20)]).optional(),
  heir: z
    .object({
      of: z.uuid(),
      /** The family heritage: a Favoured Skill of the retiring hero (p. 57). */
      heritageSkill: skillId,
      heirlooms: z.array(z.string()).max(2).default([]),
    })
    .optional(),
  /** Character Lifepaths backstory id, e.g. "hobbits-3". */
  backstory: z.string().max(40).optional(),
  majorEvent: majorEventSchema.optional(),
});

export type Creation = z.infer<typeof creationSchema>;

export type CreationIssue = { field: string; code: string; params?: Record<string, string | number> };

export function previousExperiencePoints(c: Pick<Creation, "striderMode" | "heir" | "majorEvent">, heir?: HeirContext): number {
  const base = c.heir && heir ? heir.reserve : c.striderMode ? STRIDER_EXPERIENCE_POINTS : PREVIOUS_EXPERIENCE_POINTS;
  return Math.max(0, base + ((c.majorEvent && EVENT_EXPERIENCE[c.majorEvent.id]) ?? 0));
}

export function startingStandard(culture: Culture, c: Pick<Creation, "heir" | "majorEvent">, heir?: HeirContext): StandardOfLiving {
  const base = c.heir && heir ? heir.standard : culture.standardOfLiving;
  return shiftStandard(base, (c.majorEvent && EVENT_STANDARD[c.majorEvent.id]) ?? 0);
}

/** Favoured Skills before a Major Event adds or removes any. */
export function startingFavoured(c: Creation, heir?: HeirContext): Set<SkillId> {
  const favoured = new Set<SkillId>([c.cultureFavouredSkill, ...c.callingFavouredSkills]);
  if (c.virtue.id === "mastery") for (const s of c.virtue.skills ?? []) favoured.add(s);
  // p. 57: the family heritage is a free, additional Favoured Skill.
  if (c.heir && heir) favoured.add(c.heir.heritageSkill);
  return favoured;
}

export function masterySkillOptions(c: Creation, heir?: HeirContext): SkillId[] {
  const favoured = startingFavoured({ ...c, virtue: { id: "" } }, heir);
  if (c.majorEvent && EVENT_SKILLS[c.majorEvent.id]?.add) {
    for (const skill of c.majorEvent.skills) favoured.add(skill);
  }
  return SKILLS.filter((skill) => !favoured.has(skill));
}

/** Blessings that add 1 to an Attribute of the player's choice: Kings of Men (p. 42), Elven-wise (Rivendell p. 10). */
export const blessingAddsAttribute = (culture: Culture) => ["kings-of-men", "elven-wise"].includes(culture.blessing.id);

/** Starting useful items: the Standard of Living's, plus one for Tree-people (Realms p. 127). */
export const usefulItemAllowance = (culture: Culture, forStandard: number) => forStandard + (culture.blessing.id === "tree-people" ? 1 : 0);

export function baseAttributes(culture: Culture, c: Pick<Creation, "attributeSet" | "kingsOfMenAttribute">) {
  const attrs = { ...culture.attributeSets[c.attributeSet] };
  if (blessingAddsAttribute(culture) && c.kingsOfMenAttribute) attrs[c.kingsOfMenAttribute] += 1;
  return attrs as Record<Attribute, number>;
}

/** Cost to raise a rating from `from` to `to` using a per-level cost table. */
export function raiseCost(table: readonly number[], from: number, to: number): number {
  let cost = 0;
  for (let level = from + 1; level <= to; level++) {
    const step = table[level];
    if (step === undefined) return Number.POSITIVE_INFINITY;
    cost += step;
  }
  return cost;
}

export function baseSkills(culture: Culture) {
  return culture.skills as Record<SkillId, number>;
}

export function baseProficiencies(c: Pick<Creation, "cultureProficiency" | "extraProficiency">) {
  const p = Object.fromEntries(COMBAT_PROFICIENCIES.map((x) => [x, 0])) as Record<CombatProficiency, number>;
  p[c.cultureProficiency] = 2;
  if (c.extraProficiency !== c.cultureProficiency) p[c.extraProficiency] = 1;
  return p;
}

export function previousExperienceSpent(culture: Culture, c: Creation): number {
  const skills = baseSkills(culture);
  const profs = baseProficiencies(c);
  let spent = 0;
  for (const [s, to] of Object.entries(c.skillRaises) as [SkillId, number][]) {
    if (to > skills[s]) spent += raiseCost(SKILL_LEVEL_COST, skills[s], to);
  }
  for (const [p, to] of Object.entries(c.proficiencyRaises) as [CombatProficiency, number][]) {
    if (to > profs[p]) spent += raiseCost(PROFICIENCY_LEVEL_COST, profs[p], to);
  }
  return spent;
}

export function finalSkills(culture: Culture, c: Creation) {
  const out = { ...baseSkills(culture) };
  for (const [s, to] of Object.entries(c.skillRaises) as [SkillId, number][]) out[s] = Math.max(out[s], to);
  return out;
}

export function finalProficiencies(c: Creation) {
  const out = baseProficiencies(c);
  for (const [p, to] of Object.entries(c.proficiencyRaises) as [CombatProficiency, number][]) out[p] = Math.max(out[p], to);
  return out;
}

const standardRank = (s: StandardOfLiving) => STANDARDS_OF_LIVING.indexOf(s);

export function weaponAllowed(culture: Culture, weaponId: string): boolean {
  if (culture.weaponsAllowed) return culture.weaponsAllowed.includes(weaponId);
  return !culture.weaponsForbidden.includes(weaponId);
}

export function validateCreation(content: CoreContent, c: Creation, heir?: HeirContext): CreationIssue[] {
  const issues: CreationIssue[] = [];
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  const calling = content.callings.find((x) => x.id === c.callingId);
  if (!culture) return [{ field: "cultureId", code: "unknown" }];
  if (!calling) issues.push({ field: "callingId", code: "unknown" });

  if (c.heir) {
    if (!heir) issues.push({ field: "heir", code: "unknown" });
    else {
      if (heir.reserve < HEIR_READY) issues.push({ field: "heir", code: "heirNotReady", params: { reserve: heir.reserve, ready: HEIR_READY } });
      if (!heir.favouredSkills.includes(c.heir.heritageSkill)) issues.push({ field: "heir", code: "notAnOption" });
      const allowance = heirloomAllowance(heir.reserve);
      if (c.heir.heirlooms.length > allowance) issues.push({ field: "heir", code: "tooManyHeirlooms", params: { max: allowance } });
      if (new Set(c.heir.heirlooms).size !== c.heir.heirlooms.length || c.heir.heirlooms.some((h) => !heir.heirlooms.includes(h))) {
        issues.push({ field: "heir", code: "notAnOption" });
      }
    }
  }

  if (blessingAddsAttribute(culture) && !c.kingsOfMenAttribute) {
    issues.push({ field: "kingsOfMenAttribute", code: "required" });
  }
  if (!culture.favouredSkillOptions.includes(c.cultureFavouredSkill)) {
    issues.push({ field: "cultureFavouredSkill", code: "notAnOption" });
  }
  if (!culture.combatProficiencyOptions.includes(c.cultureProficiency)) {
    issues.push({ field: "cultureProficiency", code: "notAnOption" });
  }
  if (c.extraProficiency === c.cultureProficiency) {
    issues.push({ field: "extraProficiency", code: "duplicate" });
  }
  if (new Set(c.distinctiveFeatures).size !== 2 || !c.distinctiveFeatures.every((f) => culture.distinctiveFeatures.includes(f))) {
    issues.push({ field: "distinctiveFeatures", code: "notAnOption" });
  }
  if (calling) {
    const ok = new Set(c.callingFavouredSkills).size === 2 && c.callingFavouredSkills.every((s) => calling.favouredSkills.includes(s));
    if (!ok) issues.push({ field: "callingFavouredSkills", code: "notAnOption" });
    if (calling.feature.id === "enemy-lore" && !c.enemyLore) issues.push({ field: "enemyLore", code: "required" });
  }

  const spent = previousExperienceSpent(culture, c);
  const points = previousExperiencePoints(c, heir);
  if (spent > points) {
    issues.push({ field: "previousExperience", code: "overspent", params: { spent, max: points } });
  }

  if (c.backstory) {
    const story = content.lifepaths.backstories.find((b) => b.id === c.backstory);
    if (!story || story.culture !== culture.id) issues.push({ field: "backstory", code: "notAnOption" });
  }
  if (c.majorEvent) {
    const e = c.majorEvent;
    const raised = EVENT_TN[e.id];
    if (raised && !e.attribute) issues.push({ field: "majorEvent", code: "required" });
    if (raised && e.attribute === raised) issues.push({ field: "majorEvent", code: "notAnOption" });
    const pick = EVENT_SKILLS[e.id];
    const favoured = startingFavoured(c, heir);
    if (pick && e.skills.length < pick.count) issues.push({ field: "majorEvent", code: "required" });
    else if (pick && (new Set(e.skills).size !== pick.count || e.skills.some((s) => favoured.has(s) !== !pick.add))) {
      issues.push({ field: "majorEvent", code: "notAnOption" });
    }
  }

  const profs = finalProficiencies(c);
  const seen = new Set<string>();
  for (const id of c.weapons) {
    const w = content.weapons.find((x) => x.id === id);
    if (!w) {
      issues.push({ field: "weapons", code: "unknown", params: { id } });
      continue;
    }
    if (!weaponAllowed(culture, id)) issues.push({ field: "weapons", code: "forbidden", params: { id } });
    if (w.proficiency === "brawling" || profs[w.proficiency] === 0) {
      issues.push({ field: "weapons", code: "noProficiency", params: { id } });
    } else if (seen.has(w.proficiency)) {
      issues.push({ field: "weapons", code: "onePerProficiency", params: { proficiency: w.proficiency } });
    }
    if (w.proficiency !== "brawling") seen.add(w.proficiency);
  }

  const standard = startingStandard(culture, c, heir);
  if (c.armour) {
    const a = content.armour.find((x) => x.id === c.armour && x.kind === "armour");
    if (!a) issues.push({ field: "armour", code: "unknown" });
    else if (a.minStandard && standardRank(standard) < standardRank(a.minStandard)) {
      issues.push({ field: "armour", code: "standardOfLiving", params: { required: a.minStandard } });
    }
  }
  if (c.shield) {
    const s = content.shields.find((x) => x.id === c.shield);
    if (!s) issues.push({ field: "shield", code: "unknown" });
    else {
      if (culture.shieldsForbidden.includes(s.id)) issues.push({ field: "shield", code: "forbidden" });
      if (s.minStandard && standardRank(standard) < standardRank(s.minStandard)) {
        issues.push({ field: "shield", code: "standardOfLiving", params: { required: s.minStandard } });
      }
    }
  }

  const sol = content.standardsOfLiving.find((x) => x.id === standard);
  const allowance = sol ? usefulItemAllowance(culture, sol.usefulItems) : 0;
  if (sol && c.usefulItems.length > allowance) {
    issues.push({ field: "usefulItems", code: "tooMany", params: { max: allowance } });
  }

  const virtue = content.virtues.find((v) => v.id === c.virtue.id && v.culture === null);
  if (!virtue) issues.push({ field: "virtue", code: "unknown" });
  else if (virtue.id === "mastery" && new Set(c.virtue.skills ?? []).size !== 2) {
    issues.push({ field: "virtue", code: "masteryNeedsTwoSkills" });
  } else if (virtue.id === "mastery" && c.virtue.skills?.some((s) => !masterySkillOptions(c, heir).includes(s))) {
    issues.push({ field: "virtue", code: "notAnOption" });
  } else if (virtue.id === "prowess" && !c.virtue.attribute) {
    issues.push({ field: "virtue", code: "prowessNeedsAttribute" });
  }

  const reward = content.rewards.find((r) => r.id === c.reward.id);
  if (!reward) issues.push({ field: "reward", code: "unknown" });
  else {
    const t = c.reward.target;
    const kind = t === "armour" || t === "helm" || t === "shield" ? t : "weapon";
    const present =
      (kind === "armour" && c.armour) || (kind === "helm" && c.helm) || (kind === "shield" && c.shield) || (kind === "weapon" && c.weapons.includes(t));
    if (!reward.appliesTo.includes(kind) || !present) issues.push({ field: "reward", code: "invalidTarget" });
  }

  return issues;
}
