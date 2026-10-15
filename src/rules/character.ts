import { z } from "zod";
import { ATTRIBUTES, COMBAT_PROFICIENCIES, SKILLS, STANDARDS_OF_LIVING, type Attribute, type SkillId, type StandardOfLiving } from "./constants";
import type { Armour, CoreContent, Shield, Weapon } from "@/content/schemas";
import {
  baseAttributes,
  finalProficiencies,
  finalSkills,
  rewardChoiceSchema,
  startingStandard,
  startingFavoured,
  usefulItemSchema,
  virtueChoiceSchema,
  type Creation,
  type HeirContext,
} from "./creation";
import {
  activeQualities,
  carriedFamous,
  curseShadow,
  curseTnPenalty,
  equippedFamous,
  famousByRef,
  famousRef,
  itemsInUse,
  isCarried,
  magicalItemSchema,
  type FamousItem,
} from "./treasure";
import { CONDITIONS, INJURY_LEVELS, pendingTestSchema, STANCES } from "./combat-state";
import { EVENT_SKILLS, EVENT_STATS, eventTn, majorEventSchema } from "./lifepath";

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);
const count = z.number().int().min(0);

export const gearNotesSchema = z
  .record(z.string().max(60), z.string().max(120))
  .refine((r) => Object.keys(r).length <= 24);
/** `<uploader uid>/<character id>-<timestamp>.webp|jpg` */
export const portraitPathSchema = z.string().regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}-\d{13}\.(webp|jpg)$/);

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
    /** Ordinary weapon ids; famous weapons live in magicalItems. */
    weapons: z.array(z.string()).max(12),
    armour: z.string().nullable(),
    helm: z.boolean(),
    shield: z.string().nullable(),
  }),
  usefulItems: z.array(usefulItemSchema),
  valour: z.number().int().min(1).max(6),
  wisdom: z.number().int().min(1).max(6),
  treasure: count,
  treasureClaims: z.array(z.uuid()).max(100).default([]),
  skillPoints: count,
  adventurePoints: count,
  fellowship: z.object({
    id: z.string().min(1).max(60),
    open: z.boolean(),
    yule: z.boolean(),
    elfLand: z.string().optional(),
    campaignId: z.uuid().optional(),
    skills: z.array(skillId),
    proficiencies: z.array(z.enum(COMBAT_PROFICIENCIES)),
    rank: z.boolean(),
    undertakings: z.array(z.string()),
    completed: z.array(z.string()),
  }).optional(),
  state: z.object({
    endurance: count,
    hope: count,
    shadow: count,
    shadowScars: count,
    fatigue: count,
    arrival: z.object({ remaining: count, travelUsed: z.boolean(), herbalUsed: z.boolean(), hobbit: z.boolean().optional() }).optional(),
    shireFatigue: count.optional(),
    wounded: z.boolean(),
    injury: z.string().max(80).default(""),
    /** Days left for a Severe Injury to mend (p. 101). */
    injuryDays: count.default(0),
    dying: z.boolean().default(false),
    firstAidUsed: z.boolean().default(false),
    /** Treasure carried on the hero's person counts as Load (p. 49, 159). */
    carriedTreasure: count.default(0),
    /** Strider Mode: the lone hero's own Eye Awareness (Strider p. 13). */
    eyeAwareness: count.default(0),
    soloPhase: z.enum(["adventure", "fellowship"]).optional(),
    stance: z.enum(["", ...STANCES]).default(""),
    conditions: z.array(z.enum(CONDITIONS)).default([]),
    pending: z.array(pendingTestSchema).max(12).default([]),
    /** Dice from Prepare Shot or Gain Ground, spent on the next attack. */
    attackBonus: count.default(0),
    /** Last attack's damage before clamping Endurance, halved by a knockback (p. 99). */
    lastDamage: count.default(0),
    lastHitEndurance: count.optional(),
    poison: z.enum(["", ...INJURY_LEVELS]).default(""),
    /** Uses spent of limited Virtues (Baruk Khâzad!, Elbereth Gilthoniel!, ...). */
    virtueUses: z.record(z.string(), z.number().int().min(0).max(20)).default({}),
    /** A vision in the Mirror of Galadriel (Realms p. 51), usable on one roll next Adventuring Phase. */
    mirror: z.enum(["", "reroll", "rune"]).default(""),
    /** The Hound of Mirkwood took a Piercing Blow and is away (Peoples of Wilderland p. 10). */
    houndWounded: z.boolean().default(false),
    /** Days left of the Black Shadow (Hands of the White Wizard p. 136). */
    blackShadow: z.number().int().min(0).max(7).default(0),
  }),
  notes: z.string().max(5000).default(""),
  travellingGear: z.string().max(2000).default(""),
  fellowshipFocus: z.string().max(80).default(""),
  /** The sheet's Patron line when the hero isn't in a campaign with a chosen Patron. */
  patron: z.string().max(80).default(""),
  /** The sheet's war gear Notes column, keyed by weapon ref, "armour", "helm" or "shield". */
  gearNotes: gearNotesSchema.default({}),
  /** Storage path in the private portraits bucket. */
  portrait: portraitPathSchema.optional(),
  journeyRole: z.enum(["", "guide", "hunter", "look-out", "scout"]).default(""),
  succumbed: z.boolean().default(false),
  magicalItems: z.array(magicalItemSchema).max(20).default([]),
  /** Strider Mode solo play: TN 18 - Attribute, Strider feature, no Fellowship Focus. */
  striderMode: z.boolean().default(false),
  tnBase: z.union([z.literal(18), z.literal(20)]).optional(),
  /** Heirs start at the retiring hero's Standard of Living (p. 57). */
  baseStandard: z.enum(STANDARDS_OF_LIVING).optional(),
  heir: z.object({ name: z.string().max(60), reserve: z.number().int().min(0).max(20) }).default({ name: "", reserve: 0 }),
  /** Barding High Destiny has been fulfilled (+2 maximum Hope). */
  highDestinyUsed: z.boolean().default(false),
  /** Fellowship Phases spent in Lórien so far (Living Memories, Realms p. 43). */
  lorienVisits: z.number().int().min(0).max(99).default(0),
  /** Character Lifepaths backstory id and Major Event (TN choice kept; skill choices are already applied). */
  backstory: z.string().max(40).optional(),
  majorEvent: majorEventSchema.omit({ skills: true }).optional(),
  retired: z.boolean().default(false),
});

export type Character = z.infer<typeof characterSchema>;

export type Derived = {
  tn: Record<Attribute, number>;
  /** 20, or 18 in Strider Mode (Strider p. 8; core p. 18 alternative). */
  tnBase: number;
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
  /** Permanent Shadow from a Shadow Taint curse (p. 169). */
  curseShadow: number;
  standardOfLiving: StandardOfLiving;
  mountVigour: number;
};

const sumVirtueEffect = (content: CoreContent, c: Pick<Character, "virtues">, key: "maxHope" | "maxEndurance" | "parry") =>
  c.virtues.reduce((n, v) => n + (content.virtues.find((x) => x.id === v.id)?.effects?.[key] ?? 0), 0);

/** A piece of war gear with its Rewards: ordinary ones and, for famous items, the awakened Enchanted ones. */
export type Resolved<T> = { ref: string; def: T; famous?: FamousItem; rewards: string[]; enchanted: string[] };

function resolveFamous<T>(content: CoreContent, item: FamousItem, def: T): Resolved<T> {
  const active = activeQualities(item);
  const isEnchanted = (id: string) => content.enchantedRewards.some((e) => e.id === id);
  return { ref: famousRef(item.uid), def, famous: item, rewards: active.filter((q) => !isEnchanted(q)), enchanted: active.filter(isEnchanted) };
}

/** Weapon by ref: an ordinary weapon id or `famous:<uid>`. */
export function resolveWeapon(content: CoreContent, c: Character, ref: string): Resolved<Weapon> | undefined {
  const famous = famousByRef(c, ref);
  if (famous) {
    const def = content.weapons.find((w) => w.id === famous.baseId);
    return def && resolveFamous(content, famous, def);
  }
  const def = content.weapons.find((w) => w.id === ref);
  return def && { ref, def, rewards: c.rewards.filter((r) => r.target === ref).map((r) => r.id), enchanted: [] };
}

export const ATTACK_MODES = ["melee", "ranged", "thrown"] as const;
export type AttackMode = typeof ATTACK_MODES[number];

export function resolveAttackWeapon(content: CoreContent, character: Character, ref: string, mode?: AttackMode): Resolved<Weapon> | undefined {
  const weapon = resolveWeapon(content, character, ref);
  if (!weapon) return undefined;
  if (weapon.famous && (!isCarried(weapon.famous) || !weapon.famous.equipped)) return undefined;
  const use = mode ?? (weapon.def.ranged ? weapon.def.thrown ? "thrown" : "ranged" : "melee");
  if ((use === "thrown" && !weapon.def.thrown) || (use === "ranged" && !weapon.def.ranged) || (use === "melee" && weapon.def.ranged)) return undefined;
  const ranged = use !== "melee";
  return { ...weapon, def: { ...weapon.def, ranged, grip: use === "thrown" ? "one-handed" : weapon.def.grip, injury2h: use === "thrown" ? undefined : weapon.def.injury2h },
    enchanted: weapon.enchanted.filter((id) => {
      const applies = content.enchantedRewards.find((quality) => quality.id === id)?.appliesTo ?? [];
      return applies.includes("weapon") || applies.includes(ranged ? "ranged" : "close") || (applies.includes("bow") && weapon.def.proficiency === "bows");
    }),
  };
}

/** Weapons the hero carries: ordinary ones plus equipped famous weapons. */
export const weaponRefs = (c: Character) => [...c.gear.weapons, ...equippedFamous(c, "weapon").map((i) => famousRef(i.uid))];

export function weaponSheetStats(weapon: Resolved<Weapon>) {
  return {
    damage: weapon.def.damage + (weapon.rewards.includes("grievous") ? 1 : 0),
    injury: [weapon.def.injury, weapon.def.injury2h].filter((value) => value != null)
      .map((value) => value + (weapon.rewards.includes("fell") ? 2 : 0)).join("/") || "—",
    load: weapon.def.load,
  };
}

export function weaponLoad(weapon: Resolved<Weapon>, proficiencies: Character["proficiencies"]): number {
  const rating = weapon.def.proficiency === "brawling" ? 0 : proficiencies[weapon.def.proficiency];
  return weapon.enchanted.includes("mithril-weapon") ? Math.max(0, weapon.def.load - Math.max(1, rating)) : weapon.def.load;
}

export function resolveArmour(content: CoreContent, c: Character, slot: "armour" | "helm"): Resolved<Armour> | undefined {
  const famous = equippedFamous(c, slot)[0];
  if (famous) {
    const def = content.armour.find((a) => a.id === famous.baseId);
    return def && resolveFamous(content, famous, def);
  }
  const worn = slot === "armour" ? c.gear.armour : c.gear.helm ? "helm" : null;
  const def = worn ? content.armour.find((a) => (slot === "armour" ? a.id === worn : a.kind === "helm")) : undefined;
  return def && { ref: slot, def, rewards: c.rewards.filter((r) => r.target === slot).map((r) => r.id), enchanted: [] };
}

export function resolveShield(content: CoreContent, c: Character): Resolved<Shield> | undefined {
  const famous = equippedFamous(c, "shield")[0];
  if (famous) {
    const def = content.shields.find((s) => s.id === famous.baseId);
    return def && resolveFamous(content, famous, def);
  }
  const def = c.gear.shield ? content.shields.find((s) => s.id === c.gear.shield) : undefined;
  return def && { ref: "shield", def, rewards: c.rewards.filter((r) => r.target === "shield").map((r) => r.id), enchanted: [] };
}

/**
 * Load of a worn item (p. 79, 165-166): Mithril sets the base, then Ancient Cunning Make (-3 or VALOUR)
 * or Cunning Make (-2), then the Dwarves' Redoubtable halving (p. 34, armour and helms only).
 */
export function itemLoad(item: Resolved<Armour | Shield>, valour: number, redoubtable: boolean): number {
  let load = item.def.load;
  if (item.enchanted.includes("mithril-armour")) load = item.def.id === "coat-of-mail" ? 6 : 3;
  // Moria p. 184: Mithril helms, bucklers and shields weigh nothing; a great shield 2.
  if (item.enchanted.includes("mithril-helm") || item.enchanted.includes("mithril-shield")) load = item.def.id === "great-shield" ? 2 : 0;
  if (item.enchanted.includes("ancient-cunning-make")) load = Math.max(0, load - Math.max(3, valour));
  else if (item.rewards.includes("cunning-make")) load = Math.max(0, load - 2);
  if (redoubtable && "kind" in item.def) load = Math.ceil(load / 2);
  return load;
}

/** Shield Parry bonus with Reinforced (+1) or Superior Reinforced (+2, Elven/Númenórean +1), p. 79, 165. */
export function shieldParry(item: Resolved<Shield>, valour: number, bane = false): number {
  let parry = item.def.parry + (item.rewards.includes("reinforced") ? 1 : 0);
  if (item.enchanted.includes("superior-reinforced")) {
    const craft = item.famous?.craftsmanship;
    parry += craft === "elven" || craft === "numenorean" ? (bane ? Math.max(1, valour) : 1) : 2;
  }
  return parry;
}

export function deriveStats(content: CoreContent, c: Character): Derived {
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  if (!culture) throw new Error(`Unknown culture ${c.cultureId}`);
  const redoubtable = culture.blessing.id === "redoubtable";

  const tnBase = c.tnBase ?? (c.striderMode ? 18 : 20);
  const cursed = curseTnPenalty(c);
  const tn = Object.fromEntries(ATTRIBUTES.map((a) => [a, tnBase - c.attributes[a] + (cursed[a] ?? 0)])) as Record<Attribute, number>;
  for (const v of c.virtues) if (v.id === "prowess" && v.attribute) tn[v.attribute] -= 1;
  for (const [a, n] of Object.entries(eventTn(c.majorEvent)) as [Attribute, number][]) tn[a] += n;
  const event = (c.majorEvent && EVENT_STATS[c.majorEvent.id]) ?? {};

  let load = 0;
  for (const ref of [...c.gear.weapons, ...carriedFamous(c, "weapon").map((item) => famousRef(item.uid))]) {
    const w = resolveWeapon(content, c, ref);
    if (!w) continue;
    // Mithril Weapon (Moria p. 184): Load lowered by 1 or the Combat Proficiency rating.
    load += weaponLoad(w, c.proficiencies);
  }

  let protection = 0;
  for (const slot of ["armour", "helm"] as const) {
    const worn = resolveArmour(content, c, slot);
    if (!worn) continue;
    protection += worn.def.protection;
    load += itemLoad(worn, c.valour, redoubtable);
  }
  let parryBonus = 0;
  const shield = resolveShield(content, c);
  if (shield) {
    // p. 144: Break Shield smashes it, unless enhanced by Rewards or magic.
    const smashed = c.state.conditions.includes("shield-smashed") && shield.rewards.length === 0 && !shield.famous;
    parryBonus = smashed ? 0 : shieldParry(shield, c.valour);
    load += itemLoad(shield, c.valour, false);
  }
  // p. 159: each carried point of Treasure, Artefact or Wondrous Item is 1 Load.
  for (const item of carriedFamous(c).filter((item) => !item.equipped && item.slot !== "weapon")) {
    const def = item.slot === "shield" ? content.shields.find((entry) => entry.id === item.baseId) : content.armour.find((entry) => entry.id === item.baseId);
    if (def) load += itemLoad(resolveFamous(content, item, def), c.valour, false);
  }
  load += itemsInUse(c).filter((i) => i.kind === "artefact").length + c.state.carriedTreasure;

  // Errata (p. 80): Hardiness gives 2 or WISDOM, whichever is higher.
  const hardiness = c.virtues.some((v) => v.id === "hardiness") ? Math.max(2, c.wisdom) : 0;
  const maxEndurance =
    c.attributes.strength + culture.derived.endurance + sumVirtueEffect(content, c, "maxEndurance") + hardiness + (event.endurance ?? 0);
  const maxHope =
    c.attributes.heart + culture.derived.hope + sumVirtueEffect(content, c, "maxHope") + (c.highDestinyUsed ? 1 : 0) + (event.hope ?? 0);
  const parry = c.attributes.wits + culture.derived.parry + sumVirtueEffect(content, c, "parry") + (event.parry ?? 0);
  const totalLoad = load + c.state.fatigue;
  const taint = curseShadow(content, c);
  const totalShadow = c.state.shadow + c.state.shadowScars + taint;
  const standardOfLiving = currentStandard(content, c.baseStandard ?? culture.standardOfLiving, c.treasure);
  const sol = content.standardsOfLiving.find((s) => s.id === standardOfLiving);
  const mountVigour = c.virtues.some((v) => v.id === "bree-pony") ? 4 : (sol?.mountVigour ?? 0);

  return {
    tn,
    tnBase,
    maxEndurance,
    maxHope,
    parry,
    shieldParry: parryBonus,
    protection,
    load,
    // p. 71: Weary when current Endurance <= Load (Fatigue counts toward Load).
    // p. 22/137: Miserable when Shadow (points + Scars) >= current Hope.
    weary: c.state.endurance <= totalLoad,
    miserable: totalShadow >= c.state.hope,
    illFavoured: totalShadow >= maxHope,
    totalShadow,
    curseShadow: taint,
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

export function createCharacter(content: CoreContent, creation: Creation, heir?: HeirContext): Character {
  const culture = content.cultures.find((x) => x.id === creation.cultureId);
  if (!culture) throw new Error(`Unknown culture ${creation.cultureId}`);
  const standard = startingStandard(culture, creation, heir);
  const sol = content.standardsOfLiving.find((s) => s.id === standard);

  const favoured = startingFavoured(creation, heir);
  const event = creation.majorEvent;
  const pick = event && EVENT_SKILLS[event.id];
  for (const s of pick ? event.skills : []) {
    if (pick!.add) favoured.add(s);
    else favoured.delete(s);
  }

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
    // Strider Mode p. 5: solo heroes gain the extra Distinctive Feature Strider.
    distinctiveFeatures: creation.striderMode ? [...creation.distinctiveFeatures, "strider"] : creation.distinctiveFeatures,
    enemyLore: creation.enemyLore,
    flaws: [],
    virtues: [creation.virtue],
    rewards: [creation.reward],
    gear: { weapons: creation.weapons, armour: creation.armour, helm: creation.helm, shield: creation.shield },
    usefulItems: creation.usefulItems,
    valour: 1,
    wisdom: 1,
    treasure: sol?.treasure ?? 0,
    treasureClaims: [],
    skillPoints: 0,
    adventurePoints: 0,
    state: {
      endurance: 0,
      hope: 0,
      shadow: 0,
      shadowScars: event?.id === "hounded" ? 1 : 0,
      fatigue: 0,
      wounded: false,
      injury: "",
      injuryDays: 0,
      dying: false,
      firstAidUsed: false,
      carriedTreasure: 0,
      eyeAwareness: 0,
      stance: "",
      conditions: [],
      pending: [],
      attackBonus: 0,
      lastDamage: 0,
      poison: "",
      virtueUses: {},
      mirror: "",
      houndWounded: false,
      blackShadow: 0,
    },
    notes: "",
    travellingGear: "",
    fellowshipFocus: "",
    patron: "",
    gearNotes: {},
    journeyRole: "",
    succumbed: false,
    magicalItems: [],
    striderMode: Boolean(creation.striderMode),
    tnBase: creation.tnBase ?? (creation.striderMode ? 18 : 20),
    baseStandard: standard !== culture.standardOfLiving ? standard : undefined,
    heir: { name: "", reserve: 0 },
    highDestinyUsed: false,
    lorienVisits: 0,
    backstory: creation.backstory,
    majorEvent: event && { id: event.id, attribute: event.attribute },
    retired: false,
  };
  const d = deriveStats(content, draft);
  draft.state.endurance = d.maxEndurance;
  draft.state.hope = d.maxHope;
  return draft;
}
