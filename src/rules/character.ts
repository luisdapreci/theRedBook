import { z } from "zod";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, SKILLS, STANDARDS_OF_LIVING, type Attribute, type SkillId, type StandardOfLiving } from "./constants";
import type { CoreContent } from "@/content/schemas";
import {
  baseAttributes,
  finalProficiencies,
  finalSkills,
  rewardChoiceSchema,
  usefulItemSchema,
  virtueChoiceSchema,
  type Creation,
} from "./creation";

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);
const count = z.number().int().min(0);

export const CHARACTER_SCHEMA_VERSION = 1;

/** Persisted character document (characters.data jsonb). Derived values are recomputed, not stored. */
export const characterSchema = z.object({
  schemaVersion: z.literal(CHARACTER_SCHEMA_VERSION),
  name: z.string().trim().min(1).max(60),
  age: z.number().int().optional(),
  cultureId: z.string(),
  callingId: z.string(),
  attributes: z.record(z.enum(ATTRIBUTES), z.number().int().min(1).max(10)),
  skills: z.record(skillId, z.number().int().min(0).max(6)),
  favouredSkills: z.array(skillId),
  proficiencies: z.record(z.enum(COMBAT_PROFICIENCIES), z.number().int().min(0).max(6)),
  distinctiveFeatures: z.array(z.string()),
  enemyLore: z.string().optional(),
  flaws: z.array(z.string()).default([]),
  virtues: z.array(virtueChoiceSchema),
  rewards: z.array(rewardChoiceSchema),
  gear: z.object({
    weapons: z.array(z.string()),
    armour: z.string().nullable(),
    helm: z.boolean(),
    shield: z.string().nullable(),
  }),
  usefulItems: z.array(usefulItemSchema),
  valour: z.number().int().min(1).max(6),
  wisdom: z.number().int().min(1).max(6),
  treasure: count,
  skillPoints: count,
  adventurePoints: count,
  state: z.object({
    endurance: count,
    hope: count,
    shadow: count,
    shadowScars: count,
    fatigue: count,
    wounded: z.boolean(),
    injury: z.string().max(80).default(""),
    /** Days left for a Severe Injury to mend (p. 101). */
    injuryDays: count.default(0),
    dying: z.boolean().default(false),
    firstAidUsed: z.boolean().default(false),
  }),
  notes: z.string().max(5000).default(""),
  travellingGear: z.string().max(2000).default(""),
  fellowshipFocus: z.string().max(80).default(""),
  journeyRole: z.enum(["", "guide", "hunter", "look-out", "scout"]).default(""),
  succumbed: z.boolean().default(false),
});

export type Character = z.infer<typeof characterSchema>;

export type Derived = {
  tn: Record<Attribute, number>;
  maxEndurance: number;
  maxHope: number;
  parry: number;
  shieldParry: number;
  protection: number;
  load: number;
  weary: boolean;
  miserable: boolean;
  /** p. 137: Shadow reaching maximum Hope makes every roll Ill-favoured until a bout of madness. */
  illFavoured: boolean;
  totalShadow: number;
  standardOfLiving: StandardOfLiving;
  mountVigour: number;
};

const sumVirtueEffect = (content: CoreContent, c: Pick<Character, "virtues">, key: "maxHope" | "maxEndurance" | "parry") =>
  c.virtues.reduce((n, v) => n + (content.virtues.find((x) => x.id === v.id)?.effects?.[key] ?? 0), 0);

/** Load per worn item after Cunning Make (-2) and the Dwarves' Redoubtable halving (p. 34, p. 79). */
function itemLoad(base: number, cunning: boolean, redoubtable: boolean): number {
  let load = cunning ? Math.max(0, base - 2) : base;
  if (redoubtable) load = Math.ceil(load / 2);
  return load;
}

export function deriveStats(content: CoreContent, c: Character): Derived {
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  if (!culture) throw new Error(`Unknown culture ${c.cultureId}`);
  const redoubtable = culture.blessing.id === "redoubtable";
  const hasReward = (id: string, target: string) => c.rewards.some((r) => r.id === id && r.target === target);

  const tn = Object.fromEntries(ATTRIBUTES.map((a) => [a, 20 - c.attributes[a]])) as Record<Attribute, number>;
  for (const v of c.virtues) if (v.id === "prowess" && v.attribute) tn[v.attribute] -= 1;

  let load = 0;
  for (const id of c.gear.weapons) load += content.weapons.find((w) => w.id === id)?.load ?? 0;

  let protection = 0;
  const armour = c.gear.armour ? content.armour.find((a) => a.id === c.gear.armour) : undefined;
  if (armour) {
    protection += armour.protection;
    load += itemLoad(armour.load, hasReward("cunning-make", "armour"), redoubtable);
  }
  if (c.gear.helm) {
    const helm = content.armour.find((a) => a.kind === "helm");
    if (helm) {
      protection += helm.protection;
      load += itemLoad(helm.load, hasReward("cunning-make", "helm"), redoubtable);
    }
  }
  let shieldParry = 0;
  const shield = c.gear.shield ? content.shields.find((s) => s.id === c.gear.shield) : undefined;
  if (shield) {
    shieldParry = shield.parry + (hasReward("reinforced", "shield") ? 1 : 0);
    load += itemLoad(shield.load, hasReward("cunning-make", "shield"), false);
  }

  const maxEndurance = c.attributes.strength + culture.derived.endurance + sumVirtueEffect(content, c, "maxEndurance");
  const maxHope = c.attributes.heart + culture.derived.hope + sumVirtueEffect(content, c, "maxHope");
  const parry = c.attributes.wits + culture.derived.parry + sumVirtueEffect(content, c, "parry");
  const totalLoad = load + c.state.fatigue;
  const totalShadow = c.state.shadow + c.state.shadowScars;
  const standardOfLiving = currentStandard(content, culture.standardOfLiving, c.treasure);
  const sol = content.standardsOfLiving.find((s) => s.id === standardOfLiving);
  const mountVigour = c.virtues.some((v) => v.id === "bree-pony") ? 4 : (sol?.mountVigour ?? 0);

  return {
    tn,
    maxEndurance,
    maxHope,
    parry,
    shieldParry,
    protection,
    load,
    // p. 71: Weary when current Endurance <= Load (Fatigue counts toward Load).
    // p. 22/137: Miserable when Shadow (points + Scars) >= current Hope.
    weary: c.state.endurance <= totalLoad,
    miserable: totalShadow >= c.state.hope,
    illFavoured: totalShadow >= maxHope,
    totalShadow,
    standardOfLiving,
    mountVigour,
  };
}

/** p. 73: rise to a higher Standard when Treasure reaches its threshold; never below the culture's. */
export function currentStandard(content: CoreContent, base: StandardOfLiving, treasure: number): StandardOfLiving {
  let best = base;
  for (const s of content.standardsOfLiving) {
    const higher = STANDARDS_OF_LIVING.indexOf(s.id) > STANDARDS_OF_LIVING.indexOf(best);
    if (higher && s.treasure > 0 && treasure >= s.treasure) best = s.id;
  }
  return best;
}

export function createCharacter(content: CoreContent, creation: Creation): Character {
  const culture = content.cultures.find((x) => x.id === creation.cultureId);
  if (!culture) throw new Error(`Unknown culture ${creation.cultureId}`);
  const sol = content.standardsOfLiving.find((s) => s.id === culture.standardOfLiving);

  const favoured = new Set<SkillId>([creation.cultureFavouredSkill, ...creation.callingFavouredSkills]);
  if (creation.virtue.id === "mastery") for (const s of creation.virtue.skills ?? []) favoured.add(s);

  const draft: Character = {
    schemaVersion: CHARACTER_SCHEMA_VERSION,
    name: creation.name,
    age: creation.age,
    cultureId: culture.id,
    callingId: creation.callingId,
    attributes: baseAttributes(culture, creation),
    skills: finalSkills(culture, creation),
    favouredSkills: [...favoured],
    proficiencies: finalProficiencies(creation),
    distinctiveFeatures: creation.distinctiveFeatures,
    enemyLore: creation.enemyLore,
    flaws: [],
    virtues: [creation.virtue],
    rewards: [creation.reward],
    gear: { weapons: creation.weapons, armour: creation.armour, helm: creation.helm, shield: creation.shield },
    usefulItems: creation.usefulItems,
    valour: 1,
    wisdom: 1,
    treasure: sol?.treasure ?? 0,
    skillPoints: 0,
    adventurePoints: 0,
    state: { endurance: 0, hope: 0, shadow: 0, shadowScars: 0, fatigue: 0, wounded: false, injury: "", injuryDays: 0, dying: false, firstAidUsed: false },
    notes: "",
    travellingGear: "",
    fellowshipFocus: "",
    journeyRole: "",
    succumbed: false,
  };
  const d = deriveStats(content, draft);
  draft.state.endurance = d.maxEndurance;
  draft.state.hope = d.maxHope;
  return draft;
}
