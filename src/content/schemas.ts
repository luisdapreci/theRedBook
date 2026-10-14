import { z } from "zod";
import { COMBAT_PROFICIENCIES, MAJOR_EVENTS, SKILLS, STANDARDS_OF_LIVING, type SkillId } from "@/rules/constants";
import { BOOK_IDS } from "./books";

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);
const proficiency = z.enum(COMBAT_PROFICIENCIES);
const standard = z.enum(STANDARDS_OF_LIVING);
const id = z.string().regex(/^[a-z0-9-]+$/);
const rating = z.number().int().min(0).max(7);

export const sourceRef = z.object({ book: z.enum(BOOK_IDS), page: z.number().int().positive(), document: z.string().optional() });

export const visibilitySchema = z.enum(["player", "loremaster"]);

export const GUIDE_AUDIENCES = ["player", "loremaster"] as const;
export const GUIDE_MODES = ["core", "strider"] as const;
export const GUIDE_TOPICS = ["rolls", "combat", "journeys", "councils", "recovery", "fellowship", "shadow", "adjudication", "solo"] as const;
const guideText = z.object({ name: z.string().trim().min(1), text: z.string().trim().min(1) });

export const guideCitationSchema = sourceRef.extend({
  id,
  book: z.enum(["core", "loremaster-screen", "strider"]),
  pageKind: z.enum(["printed", "pdf"]),
  endPage: z.number().int().positive().optional(),
  pdfPage: z.number().int().positive().optional(),
  pdfEndPage: z.number().int().positive().optional(),
}).superRefine((citation, context) => {
  if ((citation.endPage ?? citation.page) < citation.page) context.addIssue({ code: "custom", message: "Reversed page range" });
  if (citation.pageKind === "printed" && citation.pdfPage === undefined) context.addIssue({ code: "custom", message: "Printed citations require a PDF location" });
  if (citation.pdfEndPage !== undefined && (citation.pdfPage === undefined || citation.pdfEndPage < citation.pdfPage)) context.addIssue({ code: "custom", message: "Invalid PDF range" });
  if (citation.pageKind === "printed" && (citation.endPage ?? citation.page) - citation.page !== (citation.pdfEndPage ?? citation.pdfPage ?? 0) - (citation.pdfPage ?? 0)) context.addIssue({ code: "custom", message: "Printed and PDF ranges must cover the same pages" });
  if ((citation.book === "loremaster-screen") !== (citation.pageKind === "pdf")) context.addIssue({ code: "custom", message: "Screen references use PDF pages; books use printed pages" });
});

const guideBlockSchema = guideText.extend({ id, es: guideText, citations: z.array(id).min(1) });
export const guideSchema = guideText.extend({
  id,
  visibility: visibilitySchema,
  es: guideText,
  audience: z.array(z.enum(GUIDE_AUDIENCES)).min(1),
  mode: z.enum(GUIDE_MODES),
  topic: z.enum(GUIDE_TOPICS),
  keywords: z.array(z.string().min(1)).default([]),
  citations: z.array(guideCitationSchema).min(1),
  quickReference: z.array(guideBlockSchema).min(1),
  sections: z.array(z.object({
    id,
    name: z.string().trim().min(1),
    es: z.object({ name: z.string().trim().min(1) }),
    kind: z.enum(["procedure", "pitfalls", "example"]),
    steps: z.array(guideBlockSchema).min(1),
  })).min(1),
  related: z.array(id).default([]),
}).superRefine((guide, context) => {
  const citationIds = new Set(guide.citations.map((citation) => citation.id));
  const blocks = [...guide.quickReference, ...guide.sections.flatMap((section) => section.steps)];
  const anchors = [...blocks.map((block) => block.id), ...guide.sections.map((section) => section.id)];
  if (citationIds.size !== guide.citations.length || new Set(anchors).size !== anchors.length) context.addIssue({ code: "custom", message: "Duplicate citation or section/block ID" });
  for (const block of blocks) {
    for (const reference of block.citations) if (!citationIds.has(reference)) context.addIssue({ code: "custom", message: `Unknown citation ${reference} in ${block.id}` });
  }
});

export const guidesSchema = z.array(guideSchema).superRefine((guides, context) => {
  const ids = new Set(guides.map((guide) => guide.id));
  if (ids.size !== guides.length) context.addIssue({ code: "custom", message: "Duplicate guide ID" });
  for (const guide of guides) {
    for (const related of guide.related) if (related === guide.id || !ids.has(related)) context.addIssue({ code: "custom", message: `Invalid related guide ${related} in ${guide.id}` });
  }
});

export type Guide = z.infer<typeof guideSchema>;
export type GuideCitation = z.infer<typeof guideCitationSchema>;

/** Optional Spanish overrides for translatable fields. */
const es = z.object({ name: z.string().optional(), text: z.string().optional() }).optional();

const namedText = z.object({ id, name: z.string(), text: z.string(), es });

export const cultureSchema = z.object({
  id,
  name: z.string(),
  source: sourceRef,
  es,
  blessing: namedText,
  limitations: z.array(namedText).default([]),
  standardOfLiving: standard,
  attributeSets: z
    .array(z.object({ strength: rating, heart: rating, wits: rating }))
    .length(6),
  derived: z.object({ endurance: z.number().int(), hope: z.number().int(), parry: z.number().int() }),
  skills: z.record(skillId, rating),
  favouredSkillOptions: z.tuple([skillId, skillId]),
  combatProficiencyOptions: z.tuple([proficiency, proficiency]),
  /** Eight in the core lists; supplements may add more (see `distinctiveFeatureSchema.cultures`). */
  distinctiveFeatures: z.array(id).min(8),
  /** Weapon ids this culture cannot use, or the exhaustive list it can. */
  weaponsForbidden: z.array(id).default([]),
  weaponsAllowed: z.array(id).optional(),
  shieldsForbidden: z.array(id).default([]),
  /** Other cultures whose cultural Virtues this one may also take (High Elves: Elves of Lindon). */
  virtuesFrom: z.array(id).default([]),
  /** Virtues of those cultures that this one replaces with its own (Nogrod and Belegost: Broken Spells, Durin's Way). */
  virtuesExcluded: z.array(id).default([]),
  adventuringAge: z.string().optional(),
  names: z.object({
    male: z.array(z.string()),
    female: z.array(z.string()),
    family: z.array(z.string()).optional(),
  }),
});

export const callingSchema = z.object({
  id,
  name: z.string(),
  source: sourceRef,
  es,
  text: z.string(),
  favouredSkills: z.tuple([skillId, skillId, skillId]),
  feature: namedText,
  shadowPath: namedText,
  /** Flaws gained in order, one per bout of madness (p. 140). */
  flaws: z.array(namedText).length(4),
});

export const distinctiveFeatureSchema = namedText.extend({
  source: sourceRef,
  /** Cultures whose list a supplement's new feature joins (Fairy-blood: Hobbits, Hobbit Tales p. 21). */
  cultures: z.array(id).default([]),
});

export const weaponSchema = z.object({
  id,
  name: z.string(),
  es,
  damage: z.number().int(),
  /** Injury TN; for versatile weapons this is the one-handed value. */
  injury: z.number().int().nullable(),
  injury2h: z.number().int().optional(),
  load: z.number().int(),
  proficiency: z.union([proficiency, z.literal("brawling")]),
  grip: z.enum(["one-handed", "two-handed", "versatile"]),
  thrown: z.boolean().default(false),
  ranged: z.boolean().default(false),
  noPiercingBlow: z.boolean().default(false),
  source: sourceRef,
});

export const armourSchema = z.object({
  id,
  name: z.string(),
  es,
  kind: z.enum(["armour", "helm"]),
  protection: z.number().int(),
  load: z.number().int(),
  type: z.enum(["leather", "mail", "headgear"]),
  minStandard: standard.nullable(),
  source: sourceRef,
});

export const shieldSchema = z.object({
  id,
  name: z.string(),
  es,
  parry: z.number().int(),
  load: z.number().int(),
  minStandard: standard.nullable(),
  source: sourceRef,
});

export const virtueSchema = namedText.extend({
  source: sourceRef,
  /** Generic virtues are available at creation; cultural ones from WISDOM 2. */
  culture: id.nullable(),
  effects: z
    .object({ maxHope: z.number().int().optional(), maxEndurance: z.number().int().optional(), parry: z.number().int().optional() })
    .optional(),
  choice: z.enum(["twoSkills", "attribute", "skillPerAttribute", "threeSkills", "strengthSkills"]).optional(),
});

export const rewardSchema = namedText.extend({
  source: sourceRef,
  appliesTo: z.array(z.enum(["weapon", "armour", "helm", "shield"])).min(1),
});

export const standardOfLivingSchema = z.object({
  id: standard,
  name: z.string(),
  es,
  treasure: z.number().int(),
  usefulItems: z.number().int(),
  mountVigour: z.number().int(),
  text: z.string(),
  source: sourceRef,
});

export const CRAFTSMANSHIPS = ["elven", "dwarven", "numenorean"] as const;

/** Enchanted Rewards for Famous Weapons and Armour (p. 165-167). */
export const enchantedRewardSchema = namedText.extend({
  source: sourceRef,
  craftsmanship: z.array(z.enum(CRAFTSMANSHIPS)).min(1),
  /** weapon = any weapon; close/ranged/bow narrow it; mail = mail armour. */
  appliesTo: z.array(z.enum(["weapon", "close", "ranged", "bow", "armour", "mail", "helm", "shield"])).min(1),
  /** none; required; or required only for the named craftsmanship(s). */
  bane: z.enum(["none", "required", "elven", "numenorean", "elven-numenorean"]),
  /** Ordinary Reward this enhances; both cannot be on the same item. */
  replaces: id.optional(),
});

export const curseSchema = namedText.extend({ source: sourceRef });

const featTable = z.object({ eye: z.string(), rows: z.array(z.string()).length(10), gandalf: z.string(), source: sourceRef });
const loreRow = z.tuple([z.string(), z.string(), z.string()]);
const loreSection = z.array(loreRow).length(6);

/** Strider Mode solo tables (Strider Mode p. 7-14). */
export const striderTablesSchema = z.object({
  patronQuests: z.array(z.object({ patronId: id, rows: z.array(z.string().min(1)).length(6), source: sourceRef })).length(6),
  fortune: featTable,
  illFortune: featTable,
  telling: z.object({
    thresholds: z.object({ certain: z.number(), likely: z.number(), middling: z.number(), doubtful: z.number(), unthinkable: z.number() }),
    source: sourceRef,
  }),
  lore: z.object({ eye: loreSection, gandalf: loreSection, numbers: z.array(loreSection).length(10), source: sourceRef }),
  revelation: featTable,
  milestones: z.array(z.object({ id, name: z.string(), adventure: z.number().int(), skill: z.number().int() })),
  huntThresholds: z.object({ border: z.number(), wild: z.number(), dark: z.number() }),
  journeyEvents: z.array(z.object({
    event: z.enum(["terribleMisfortune", "despair", "illChoices", "mishap", "shortCut", "chanceMeeting", "joyfulSight"]),
    source: sourceRef,
    rows: z.array(z.object({ name: z.string(), skill: z.enum(["explore", "awareness", "hunting"]).nullable() })).length(6),
  })).length(7),
});

export const ADVERSARY_FAMILIES = ["evil-men", "men", "orcs", "trolls", "undead", "wolves", "dwarves", "elves", "beasts", "spirits"] as const;

/** A Fell Ability that makes heroes take a Shadow test, for the tracker to queue. */
const shadowAttack = z.object({
  points: z.number().int().min(1).max(10),
  source: z.enum(["dread", "sorcery"]),
  targets: z.enum(["one", "all"]),
  onFail: z.enum(["", "daunted", "unconscious"]).default(""),
  /** At the start of the first round, without spending Hate. */
  free: z.boolean().default(false),
  illFavoured: z.enum(["", "dark", "always"]).default(""),
  /** Failing on an Eye brings the Black Shadow (Hands of the White Wizard p. 136). */
  blackBreath: z.boolean().default(false),
});

/** Adversary stat block (p. 143-157). `hate` holds Hate or Resolve depending on `hateType`. */
export const adversarySchema = z.object({
  id,
  name: z.string(),
  es,
  family: z.enum(ADVERSARY_FAMILIES),
  features: z.array(z.string()),
  attributeLevel: z.number().int().min(1),
  endurance: z.number().int().min(1),
  might: z.number().int().min(1),
  hate: z.number().int().min(0),
  hateType: z.enum(["hate", "resolve"]),
  parry: z.number().int(),
  armour: z.number().int().min(0),
  size: z.enum(["small", "human", "large"]).default("human"),
  baneTypes: z.array(id).default([]),
  attacks: z
    .array(
      z.object({
        name: z.string(),
        rating: z.number().int(),
        damage: z.number().int(),
        injury: z.number().int(),
        special: z.array(z.enum(["pierce", "break-shield", "seize", "drain", "knockback"])),
        ranged: z.boolean().default(false),
        /** Fiery Blow (Moria p. 55): a hit also burns the target with this Endurance loss. */
        fire: z.enum(["moderate", "severe", "grievous"]).optional(),
      }),
    ),
  abilities: z.array(
    z.object({ id, name: z.string(), text: z.string(), value: z.union([z.number(), z.string()]).optional(), shadow: shadowAttack.optional() }),
  ),
  source: sourceRef,
});

export const PATRON_ADVANTAGES = [
  "favouredCombat",
  "meetBonus",
  "rerollAll",
  "favouredShadow",
  "arnorBorder",
  "intervention",
  "journeyFeat",
  "meetTreasure",
  "meetRuneScored",
  "illFavouredProtection",
  "meetRewards",
  "meetMirror",
  "voiceOfWisdom",
] as const;

/** Starting Patrons (p. 52). */
export const patronSchema = namedText.extend({
  callings: z.array(id),
  fellowship: z.number().int().min(0),
  advantage: z.enum(PATRON_ADVANTAGES),
  agenda: z.string(),
  source: sourceRef,
});

/** Example Revelation episodes (p. 173), rolled on a d10 by the Loremaster. */
export const revelationSchema = namedText.extend({
  effect: z.enum(["none", "penalty", "council", "shadow", "weary"]),
  source: sourceRef,
});

/** A Feat-die table: rune, results 1-10, Eye. */
const featColumn = <T extends z.ZodType>(entry: T) => z.object({ gandalf: entry, rows: z.array(entry).length(10), eye: entry });
const tableEntry = z.object({ name: z.string(), text: z.string() });
const sixOf = <T extends z.ZodType>(entry: T) => z.array(entry).length(6);
const thingStats = z.object({
  level: z.number().int(),
  armour: z.number().int(),
  endurance: z.number().int(),
  might: z.number().int(),
  proficiency: z.number().int(),
  abilities: z.number().int(),
});

/** A book's random table: Feat die rows use "eye", "gandalf" and 1-10; Success die rows 1-6 (single values or ranges). */
export const rollTableSchema = z.object({
  id,
  name: z.string(),
  /** Book or region grouping in the Tools page. */
  group: id,
  /** Where else the table is offered: Revelation episodes, or the chamber generator on a journey. */
  use: z.enum(["", "revelation", "chamber"]).default(""),
  die: z.enum(["feat", "success"]),
  rows: z.array(z.object({ roll: z.string().regex(/^(eye|gandalf|\d+(-\d+)?)$/), name: z.string(), text: z.string().default("") })).min(2),
  source: sourceRef,
});

/** Saruman's Shadow track (Hands of the White Wizard p. 17-18, 143): the Ruin of Isengard and each adventure's gains. */
export const sarumanSchema = z.object({
  source: sourceRef,
  stages: z.array(z.object({ at: z.number().int().min(1), name: z.string(), text: z.string() })),
  tallies: z.array(z.object({ adventure: z.string(), items: z.array(z.object({ text: z.string(), points: z.number().int() })) })),
});

/** Regional encounter tables (p. 189-193) and the Nameless Thing generator (p. 232-237, with errata). */
export const tablesSchema = z.object({
  rolls: z.array(rollTableSchema).default([]),
  saruman: sarumanSchema.optional(),
  encounters: z.array(featColumn(tableEntry).extend({ id, name: z.string(), source: sourceRef })),
  namelessThing: z.object({
    source: sourceRef,
    names: featColumn(z.string()),
    where: sixOf(z.string()),
    by: sixOf(z.string()),
    shapes: featColumn(z.string()),
    details: sixOf(z.string()),
    before: featColumn(z.string()),
    first: featColumn(z.string()),
    stats: featColumn(thingStats),
    attacks: sixOf(z.object({ name: z.string(), damage: z.number().int(), injury: z.number().int(), special: z.string() })),
    abilities: featColumn(z.string()),
    always: z.array(z.string()),
  }),
});

/** A ready-made Marvellous Artefact (1 Blessing) or Wondrous Item (2 Blessings) from a treasure index. */
export const treasureSchema = z.object({
  id,
  name: z.string(),
  es,
  kind: z.enum(["artefact", "wondrous"]),
  blessings: z.array(skillId).min(1).max(2),
  curse: z.string().optional(),
  text: z.string(),
  source: sourceRef,
});

/** A ready-made Famous Weapon or Armour from a treasure index; qualities in awakening order. */
export const famousTemplateSchema = z.object({
  id,
  name: z.string(),
  es,
  slot: z.enum(["weapon", "armour", "helm", "shield"]),
  baseId: id,
  craftsmanship: z.enum(CRAFTSMANSHIPS),
  banes: z.array(id).max(2).default([]),
  qualities: z.array(id).min(1).max(3),
  curse: id.optional(),
  text: z.string(),
  source: sourceRef,
});

/** Character Lifepaths: a Success die backstory per culture and the Major Events Feat die table. */
export const lifepathsSchema = z.object({
  cultures: z.array(id).length(6),
  source: sourceRef,
  backstories: z.array(
    namedText.extend({
      culture: id,
      roll: z.number().int().min(1).max(6),
      attributes: z.object({ strength: rating, heart: rating, wits: rating }),
      favouredSkill: skillId,
      features: z.tuple([id, id]),
      source: sourceRef,
    }),
  ),
  majorEvents: z
    .array(namedText.extend({ id: z.enum(MAJOR_EVENTS), roll: z.string(), source: sourceRef }))
    .length(MAJOR_EVENTS.length),
});

export const coreContentSchema = z.object({
  sourceAliases: z.record(z.string(), z.array(sourceRef)).default({}),
  cultures: z.array(cultureSchema),
  callings: z.array(callingSchema),
  distinctiveFeatures: z.array(distinctiveFeatureSchema),
  weapons: z.array(weaponSchema),
  armour: z.array(armourSchema),
  shields: z.array(shieldSchema),
  virtues: z.array(virtueSchema),
  rewards: z.array(rewardSchema),
  standardsOfLiving: z.array(standardOfLivingSchema),
  enchantedRewards: z.array(enchantedRewardSchema),
  curses: z.array(curseSchema),
  strider: striderTablesSchema,
  adversaries: z.array(adversarySchema),
  patrons: z.array(patronSchema),
  revelations: z.array(revelationSchema).length(10),
  treasures: z.array(treasureSchema).default([]),
  famousItems: z.array(famousTemplateSchema).default([]),
  lifepaths: lifepathsSchema,
});

export const LORE_KINDS = ["location", "npc", "adventure", "timeline", "faction", "other"] as const;

/** A short summary of setting material, pointing to the book page for the full text. */
export const loreEntrySchema = z.object({
  id,
  visibility: visibilitySchema,
  kind: z.enum(LORE_KINDS),
  title: z.string(),
  region: z.string().default(""),
  summary: z.string(),
  tags: z.array(z.string()).default([]),
  source: sourceRef,
});

export type CoreContent = z.infer<typeof coreContentSchema>;
export type Culture = z.infer<typeof cultureSchema>;
export type Calling = z.infer<typeof callingSchema>;
export type DistinctiveFeature = z.infer<typeof distinctiveFeatureSchema>;
export type Lifepaths = z.infer<typeof lifepathsSchema>;
export type Weapon = z.infer<typeof weaponSchema>;
export type Armour = z.infer<typeof armourSchema>;
export type Shield = z.infer<typeof shieldSchema>;
export type Virtue = z.infer<typeof virtueSchema>;
export type Reward = z.infer<typeof rewardSchema>;
export type StandardOfLivingEntry = z.infer<typeof standardOfLivingSchema>;
export type EnchantedReward = z.infer<typeof enchantedRewardSchema>;
export type Craftsmanship = (typeof CRAFTSMANSHIPS)[number];
export type StriderTables = z.infer<typeof striderTablesSchema>;
export type Adversary = z.infer<typeof adversarySchema>;
export type Patron = z.infer<typeof patronSchema>;
export type Revelation = z.infer<typeof revelationSchema>;
export type Tables = z.infer<typeof tablesSchema>;
export type Saruman = z.infer<typeof sarumanSchema>;
export type RollTable = z.infer<typeof rollTableSchema>;
export type LoreEntry = z.infer<typeof loreEntrySchema>;
export type Treasure = z.infer<typeof treasureSchema>;
export type FamousTemplate = z.infer<typeof famousTemplateSchema>;
export type AdversaryAttack = Adversary["attacks"][number];
