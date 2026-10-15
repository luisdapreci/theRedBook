import { z } from "zod";
import { CRAFTSMANSHIPS, type Adversary, type CoreContent, type EnchantedReward, type Reward } from "@/content/schemas";
import { ATTRIBUTES, SKILLS, type Attribute, type SkillId } from "./constants";
import { cryptoRng, EYE, GANDALF, validFaces, type AskDice, type DiceFaces, type Rng } from "./dice";

// Core Rulebook p. 158-169: Hoards, Magical Treasure, Famous Weapons and Armour, Curses.

export const BANES = ["orcs", "trolls", "wolves", "evil-men", "undead", "spiders", "servants-of-the-enemy"] as const;
/** p. 163: Númenórean blades pick two, Elven ones a single type; some ancient blades are banes of all the Enemy's servants. */
export const BANES_BY_CRAFT = {
  numenorean: ["orcs", "trolls", "wolves", "evil-men", "undead", "servants-of-the-enemy"],
  elven: ["orcs", "wolves", "spiders", "servants-of-the-enemy"],
  dwarven: [],
} as const satisfies Record<(typeof CRAFTSMANSHIPS)[number], readonly (typeof BANES)[number][]>;
export const MAX_BANES = { numenorean: 2, elven: 1, dwarven: 0 } as const;

export function matchesBane(banes: readonly string[], adversary: Adversary): boolean {
  return banes.includes(adversary.family) || adversary.baneTypes.some((kind) => banes.includes(kind)) || (banes.includes("servants-of-the-enemy") && adversary.hateType === "hate");
}

export function luminescenceGuards(content: CoreContent, heroes: { magicalItems: MagicalItem[] }[], adversaries: Adversary[]): boolean {
  return heroes.some((hero) => hero.magicalItems.some((item) => item.kind === "famous" && item.slot === "weapon" && isCarried(item) && item.equipped &&
    !content.weapons.find((weapon) => weapon.id === item.baseId)?.ranged && item.qualities.some((quality) => quality.id === "luminescence" && quality.active) &&
    adversaries.some((adversary) => matchesBane(item.banes, adversary))));
}

export const CURSE_IDS = ["weakness", "darken", "hunted", "ill-luck", "ill-omen", "malice", "owned", "shadow-taint", "weakening"] as const;
export const SLOTS = ["weapon", "armour", "helm", "shield"] as const;
export const FAMOUS_PREFIX = "famous:";
export const MAX_QUALITIES = 3;

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);
const uid = z.string().regex(/^[a-z0-9]{6,16}$/);
const itemName = z.string().trim().min(1).max(80);
const notes = z.string().max(1000).default("");

export const itemCurseSchema = z
  .object({
    id: z.enum(CURSE_IDS),
    /** Weakening: the Attribute whose TN rises by 2. */
    attribute: z.enum(ATTRIBUTES).optional(),
    /** Curses may lie dormant until triggered (p. 167). */
    active: z.boolean().default(true),
  })
  .nullable()
  .default(null);

/** Marvellous Artefact (1 Blessing) or Wondrous Item (2 Blessings), p. 161. */
export const artefactSchema = z.object({
  uid,
  kind: z.literal("artefact"),
  name: itemName,
  blessings: z.array(skillId).min(1).max(2),
  curse: itemCurseSchema,
  /** Left at home: no Load, no Blessing, no Curse. */
  carried: z.boolean().default(true),
  notes,
});

export const famousItemSchema = z.object({
  uid,
  kind: z.literal("famous"),
  name: itemName,
  slot: z.enum(SLOTS),
  /** Base weapon, armour or shield id from the gear tables. */
  baseId: z.string(),
  craftsmanship: z.enum(CRAFTSMANSHIPS),
  banes: z.array(z.enum(BANES)).max(2).default([]),
  /** In Treasure Index order; dormant ones awaken in order (p. 164). */
  qualities: z.array(z.object({ id: z.string(), active: z.boolean() })).min(1).max(MAX_QUALITIES),
  curse: itemCurseSchema,
  carried: z.boolean().optional(),
  equipped: z.boolean().default(true),
  notes,
});

export const magicalItemSchema = z.discriminatedUnion("kind", [artefactSchema, famousItemSchema]);

export type Artefact = z.infer<typeof artefactSchema>;
export type FamousItem = z.infer<typeof famousItemSchema>;
export type MagicalItem = z.infer<typeof magicalItemSchema>;
export type CurseId = (typeof CURSE_IDS)[number];
export type Slot = (typeof SLOTS)[number];

type WithItems = { magicalItems: MagicalItem[] };

export const isCarried = (item: MagicalItem) => item.kind === "artefact" ? item.carried : item.carried ?? item.equipped;
export const carriedItems = (character: WithItems) => character.magicalItems.filter(isCarried);
export const carriedFamous = (character: WithItems, slot?: FamousItem["slot"]) => character.magicalItems.filter((item): item is FamousItem => item.kind === "famous" && isCarried(item) && (!slot || item.slot === slot));

export const famousRef = (uid: string) => `${FAMOUS_PREFIX}${uid}`;

export function famousByRef(c: WithItems, ref: string): FamousItem | undefined {
  if (!ref.startsWith(FAMOUS_PREFIX)) return undefined;
  const uid = ref.slice(FAMOUS_PREFIX.length);
  return c.magicalItems.find((i): i is FamousItem => i.kind === "famous" && i.uid === uid);
}

/** Items whose effects currently apply: carried artefacts and equipped famous gear. */
export function itemsInUse(c: WithItems): MagicalItem[] {
  return carriedItems(c).filter((item) => item.kind === "artefact" || item.equipped);
}

export function equippedFamous(c: WithItems, slot: Slot): FamousItem[] {
  return carriedFamous(c, slot).filter((item) => item.equipped);
}

export const activeQualities = (item: FamousItem) => item.qualities.filter((q) => q.active).map((q) => q.id);

/** Awaken the next `count` dormant qualities, in Treasure Index order (p. 164). Mutates the item. */
export function awaken(item: FamousItem, count: number) {
  let left = count;
  for (const q of item.qualities) {
    if (left > 0 && !q.active) {
      q.active = true;
      left -= 1;
    }
  }
}

export function activeCurses(c: WithItems): { item: MagicalItem; curse: NonNullable<MagicalItem["curse"]> }[] {
  return carriedItems(c).flatMap((item) => (item.curse?.active ? [{ item, curse: item.curse }] : []));
}

export const hasCurse = (c: WithItems, id: CurseId) => activeCurses(c).some((x) => x.curse.id === id);

/** Shadow Taint (p. 169): 1 per Blessing, or twice the Enchanted Rewards of famous gear. */
export function curseShadow(content: CoreContent, c: WithItems): number {
  let total = 0;
  for (const { item, curse } of activeCurses(c)) {
    if (curse.id !== "shadow-taint") continue;
    if (item.kind === "artefact") total += item.blessings.length;
    else total += 2 * item.qualities.filter((q) => content.enchantedRewards.some((e) => e.id === q.id)).length;
  }
  return total;
}

/** Weakening (p. 169): +2 TN per cursed Attribute. */
export function curseTnPenalty(c: WithItems): Partial<Record<Attribute, number>> {
  const out: Partial<Record<Attribute, number>> = {};
  for (const { curse } of activeCurses(c)) {
    if (curse.id === "weakening" && curse.attribute) out[curse.attribute] = (out[curse.attribute] ?? 0) + 2;
  }
  return out;
}

export type QualityDef = { kind: "reward"; def: Reward } | { kind: "enchanted"; def: EnchantedReward };

export function qualityDef(content: CoreContent, id: string): QualityDef | undefined {
  const enchanted = content.enchantedRewards.find((e) => e.id === id);
  if (enchanted) return { kind: "enchanted", def: enchanted };
  const reward = content.rewards.find((r) => r.id === id);
  return reward ? { kind: "reward", def: reward } : undefined;
}

export function baseOf(content: CoreContent, item: Pick<FamousItem, "slot" | "baseId">) {
  if (item.slot === "weapon") return content.weapons.find((w) => w.id === item.baseId && w.proficiency !== "brawling");
  if (item.slot === "shield") return content.shields.find((s) => s.id === item.baseId);
  return content.armour.find((a) => a.id === item.baseId && a.kind === (item.slot === "helm" ? "helm" : "armour"));
}

/** Can this quality be given to this item (craftsmanship and item type, p. 165-167)? */
export function qualityFits(content: CoreContent, item: Pick<FamousItem, "slot" | "baseId" | "craftsmanship">, q: QualityDef): boolean {
  if (q.kind === "reward") return q.def.appliesTo.includes(item.slot);
  if (!q.def.craftsmanship.includes(item.craftsmanship)) return false;
  const base = baseOf(content, item);
  return q.def.appliesTo.some((kind) => {
    switch (kind) {
      case "weapon":
      case "armour":
      case "helm":
      case "shield":
        return kind === item.slot;
      case "ranged":
        return item.slot === "weapon" && base !== undefined && "ranged" in base && (base.ranged || base.thrown);
      case "bow":
        return item.slot === "weapon" && base !== undefined && "proficiency" in base && base.proficiency === "bows";
      case "close":
        return item.slot === "weapon" && base !== undefined && "ranged" in base && !base.ranged;
      case "mail":
        return item.slot === "armour" && base !== undefined && "type" in base && base.type === "mail";
    }
  });
}

/** Design checks for a Famous Weapon or Armour (p. 162-165). Returns an issue code or null. */
export function validateFamousItem(content: CoreContent, item: FamousItem): string | null {
  if (!baseOf(content, item)) return "unknownBase";
  const ids = item.qualities.map((q) => q.id);
  if (new Set(ids).size !== ids.length) return "duplicateQuality";
  const defs = ids.map((id) => qualityDef(content, id));
  if (defs.some((d) => !d)) return "unknownQuality";
  const known = defs as QualityDef[];
  if (known.some((d) => !qualityFits(content, item, d))) return "qualityNotAllowed";
  if (!known.some((d) => d.kind === "enchanted")) return "needsEnchanted";
  // Qualities sharing a descriptor (Grievous / Superior Grievous) cannot both be on one item.
  if (known.some((d) => d.kind === "enchanted" && d.def.replaces && ids.includes(d.def.replaces))) return "conflictingQuality";
  const allowed: readonly string[] = BANES_BY_CRAFT[item.craftsmanship];
  const requiresBane = known.some((quality) => quality.kind === "enchanted" &&
    (quality.def.bane === "required" || quality.def.bane.split("-").includes(item.craftsmanship)));
  if ((requiresBane && item.banes.length === 0) || new Set(item.banes).size !== item.banes.length || item.banes.length > MAX_BANES[item.craftsmanship] || item.banes.some((b) => !allowed.includes(b))) return "invalidBanes";
  return null;
}

// ---- Hoards (p. 158-159) ----

export const HOARDS = {
  lesser: { successDice: 1, featRolls: 2 },
  greater: { successDice: 2, featRolls: 4 },
  marvellous: { successDice: 3, featRolls: 6 },
} as const;
export type HoardRating = keyof typeof HOARDS;
export type FindNature = "artefact" | "wondrous" | "famous";

const d = (sides: number, rng: Rng) => Math.floor(rng() * sides) + 1;

/** Magical Treasure table (p. 159): Success die 1-3 Artefact, 4-5 Wondrous Item, 6 Famous gear. */
export function findNature(successDie: number): FindNature {
  return successDie <= 3 ? "artefact" : successDie <= 5 ? "wondrous" : "famous";
}

export const GREED_SHADOW: Record<FindNature, number> = { artefact: 1, wondrous: 2, famous: 3 };

export type HoardRoll = {
  rating: HoardRating;
  successDice: number[];
  heroes: number;
  value: number;
  featDice: number[];
  finds: { onEye: boolean; die: number; nature: FindNature; greedShadow: number }[];
};

export function rollHoard(rating: HoardRating, heroes: number, rng: Rng = cryptoRng): HoardRoll {
  const h = HOARDS[rating];
  const successDice = Array.from({ length: h.successDice }, () => d(6, rng));
  const featDice = Array.from({ length: h.featRolls }, () => d(12, rng));
  const discoveries = featDice.filter((f) => f === EYE || f === GANDALF).map(() => d(6, rng));
  return evaluateHoard(rating, heroes, { successDice, featDice }, discoveries);
}

export function evaluateHoard(rating: HoardRating, heroes: number, dice: DiceFaces, discoveries: number[]): HoardRoll {
  const { successDice, featDice } = dice;
  const symbols = featDice.filter((f) => f === EYE || f === GANDALF);
  if (!validFaces(successDice, HOARDS[rating].successDice, 6) || !validFaces(featDice, HOARDS[rating].featRolls, 12) || !validFaces(discoveries, symbols.length, 6)) throw new RangeError("Invalid hoard dice");
  const finds = symbols.map((f, i) => {
      const die = discoveries[i];
      const nature = findNature(die);
      // Found on an Eye: the finder gains Greed Shadow.
      return { onEye: f === EYE, die, nature, greedShadow: f === EYE ? GREED_SHADOW[nature] : 0 };
    });
  return { rating, successDice, heroes, value: successDice.reduce((a, b) => a + b, 0) * heroes, featDice, finds };
}

export async function enterHoard(rating: HoardRating, heroes: number, ask: AskDice): Promise<HoardRoll> {
  const dice = await ask({ feat: HOARDS[rating].featRolls, success: HOARDS[rating].successDice });
  const count = dice.featDice.filter((f) => f === EYE || f === GANDALF).length;
  const discoveries = count ? (await ask({ success: count })).successDice : [];
  return evaluateHoard(rating, heroes, dice, discoveries);
}

// ---- Blessings tables (p. 162) ----

export const BLESSING_GROUPS = [
  ["personality", ["awe", "enhearten", "persuade"]],
  ["movement", ["athletics", "travel", "stealth"]],
  ["perception", ["awareness", "insight", "scan"]],
  ["survival", ["hunting", "healing", "explore"]],
  ["custom", ["courtesy", "song", "riddle"]],
  ["vocation", ["craft", "battle", "lore"]],
] as const satisfies readonly (readonly [string, readonly SkillId[]])[];

export function blessingFor(groupDie: number, skillDie: number): SkillId {
  if (!validFaces([groupDie, skillDie], 2, 6)) throw new RangeError("Invalid blessing dice");
  const [, skills] = BLESSING_GROUPS[groupDie - 1];
  return skills[Math.ceil(skillDie / 2) - 1];
}

export function rollBlessing(rng: Rng = cryptoRng): SkillId {
  return blessingFor(d(6, rng), d(6, rng));
}

export function newUid(rng: Rng = cryptoRng): string {
  return Array.from({ length: 10 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(rng() * 36)]).join("");
}
