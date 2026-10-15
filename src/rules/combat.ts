import { z } from "zod";
import type { Adversary, AdversaryAttack, CoreContent } from "@/content/schemas";
import { kinOf } from "./constants";
import { cryptoRng, EYE, featValue, GANDALF, validFaces, type AskDice, type FeatFace, type Rng, type RollOptions, type RollResult } from "./dice";
import { resolveShield, type Character, type Derived } from "./character";
import { STANCES, type InjuryLevel, type Stance } from "./combat-state";
import { INJURY_SOURCES, type InjurySource, type Operation } from "./operations";
import { woundSeverity } from "./rolls";
import { injuryLevelFor } from "./virtues";

export * from "./combat-state";

// Core Rulebook p. 94-103 (combat) and p. 142-157 (adversaries).

export const CLOSE_STANCES: Stance[] = ["forward", "open", "defensive"];

// ---- Hero side ----

/** Combat-task outcomes (p. 102-103; Strider p. 15; Dull-witted p. 151; Wavering, Realms p. 72). */
export type CombatTask = "intimidate" | "rally" | "protect" | "prepareShot" | "gainGround" | "riddle" | "waver" | "battle";
export const TASK_SKILL = {
  intimidate: "awe",
  rally: "enhearten",
  // Errata (p. 103): ATHLETICS instead of BATTLE.
  protect: "athletics",
  prepareShot: "scan",
  gainGround: "athletics",
  riddle: "riddle",
  waver: "persuade",
  battle: "battle",
} as const;
export const TASK_STANCE: Record<CombatTask, Stance | null> = {
  intimidate: "forward",
  rally: "open",
  protect: "defensive",
  prepareShot: "rearward",
  gainGround: "skirmish",
  riddle: "forward",
  waver: "defensive",
  battle: null,
};

/** Highest Might affected by a successful Intimidate Foe. */
export const intimidateReach = (icons: number) => (icons >= 2 ? Infinity : icons === 1 ? 2 : 1);
/** Stances whose attacks gain (1d) after a successful Rally Comrades. */
export const rallyStances = (icons: number): Stance[] => (icons >= 2 ? ["forward", "open", "defensive"] : icons === 1 ? ["forward", "open"] : ["forward"]);
/** Bonus dice from Protect Companion, Prepare Shot, Gain Ground, or Hate lost to a riddle. */
export const taskDice = (r: RollResult) => (r.passed ? 1 + r.icons : 0);

// ---- Adversaries ----

const cleavingSource = z.object({ characterId: z.string(), weaponId: z.string(), round: z.number().int() });

export const foeSchema = z.object({
  uid: z.string().regex(/^[a-z0-9]{4,16}$/),
  adversaryId: z.string(),
  name: z.string().trim().min(1).max(60),
  endurance: z.number().int().min(0).max(999),
  hate: z.number().int().min(0).max(99),
  roundHate: z.number().int().min(0).max(99).optional(),
  wounds: z.number().int().min(0).max(9),
  uncancellableWounds: z.number().int().min(0).max(9).optional(),
  /** Deathless cannot undo fatal Bane-of-Undead damage. */
  deathlessBlocked: z.boolean().optional(),
  out: z.boolean().default(false),
  /** Character ids engaged in close combat with this foe. */
  engaged: z.array(z.string()).max(6).default([]),
  /** Intimidated: Weary on all combat rolls this round (errata p. 102). */
  weary: z.boolean().default(false),
  pushed: z.boolean().optional(),
  knockedDown: z.boolean().optional(),
  /** Hate or Resolve spent this round; at most its Might (errata p. 143). */
  spent: z.number().int().min(0).max(99).default(0),
  attacksUsed: z.number().int().min(0).max(20).optional(),
  abilityUses: z.record(z.string(), z.number().int().min(0)).optional(),
  /** Snake-like Speed readied: the next attack against it is Ill-favoured. */
  snakeLike: z.boolean().default(false),
  /** Piercing Blows awaiting a Protection roll; `toughness` marks Hideous Toughness, `illFavoured` Fierce Shot. */
  protection: z
    .array(z.object({ injury: z.number().int().min(1).max(40), toughness: z.boolean().default(false), illFavoured: z.boolean().default(false), undeadBane: z.boolean().optional(), cleaving: cleavingSource.optional() }))
    .max(10)
    .default([]),
  notes: z.string().max(500).default(""),
});
export type Foe = z.infer<typeof foeSchema>;

export const encounterSchema = z.object({
  instanceId: z.uuid().optional(),
  name: z.string().trim().max(80).default(""),
  /** 0 = Opening Volleys, then Close Quarters rounds. */
  round: z.number().int().min(0).max(999).default(0),
  light: z.enum(["normal", "darkness", "sunlight"]).default("normal"),
  /** Underground or cramped quarters (Durin's Way, p. 83). */
  cramped: z.boolean().default(false),
  /** Fighting in a forest (Wood-goer, Folk of the Dusk, Shots in the Dark). */
  forest: z.boolean().default(false),
  /** Heroes whose Hound of Mirkwood already blunted a close combat attack this round. */
  hounds: z.array(z.string()).max(12).default([]),
  /** Surprised enemies lose (1d) on combat rolls in the first Close Quarters round (errata p. 95). */
  surprised: z.boolean().default(false),
  /** Round in which the whole Company is Inspired (Royalty Revealed, p. 89). */
  inspired: z.number().int().nullable().default(null),
  /** Advantage (+) or complication (−) dice for the heroes' rolls (p. 101-102). */
  modifier: z.number().int().min(-2).max(2).default(0),
  rally: z.object({ round: z.number().int(), stances: z.array(z.enum(STANCES)) }).nullable().default(null),
  protect: z.array(z.object({ characterId: z.string(), dice: z.number().int().min(1).max(41) })).max(12).default([]),
  fendOff: z.record(z.string(), z.number().int().min(0).max(60)).default({}),
  battleAttack: z.record(z.string(), z.enum(["advantage", "remove"])).default({}),
  battleDefence: z.array(z.string()).max(30).default([]),
  openingAbilities: z.array(z.string()).max(40).default([]),
  mainActions: z.array(z.string()).max(30).default([]),
  escaped: z.array(z.string()).max(30).default([]),
  secondaryTasks: z.record(z.string(), z.array(z.string())).default({}),
  cleaving: z.record(z.string(), cleavingSource.extend({ defeated: z.string() })).default({}),
  volleys: z.number().int().min(0).max(10).default(1),
  volleysUsed: z.record(z.string(), z.number().int().min(0).max(11)).default({}),
  heroesSurprised: z.boolean().default(false),
  foes: z.array(foeSchema).max(30).default([]),
});
export type Encounter = z.infer<typeof encounterSchema>;

export function openingVolleyError(encounter: Encounter, characterId: string, ranged: boolean, extraVolley = false) {
  if (encounter.round !== 0) return null;
  if (!ranged) return "openingVolleys";
  if (encounter.heroesSurprised) return "heroesSurprised";
  if ((encounter.volleysUsed[characterId] ?? 0) >= encounter.volleys + Number(extraVolley)) return "volleyLimit";
  return null;
}

export const hasAbility = (adv: Adversary, id: string) => adv.abilities.some((a) => a.id === id);
export const abilityValue = (adv: Adversary, id: string) => adv.abilities.find((a) => a.id === id)?.value;

/** Thick Hide and its variants: (2d) on Protection unless the stat block says otherwise (Vestri's Thick Armour is 1d). */
export const thickHideDice = (adv: Adversary) => {
  const v = abilityValue(adv, "thick-hide");
  return typeof v === "number" ? v : 2;
};

/** Flame of Udûn (Moria p. 60, 63): the fire loss suffered by a hero who hits the creature in close combat. */
export function flameOf(adv: Adversary | undefined): InjuryLevel | undefined {
  const v = adv && abilityValue(adv, "flame-of-udun");
  return v === "moderate" || v === "severe" || v === "grievous" ? v : undefined;
}

export function newFoe(adv: Adversary, uid: string, name = adv.name): Foe {
  return { uid, adversaryId: adv.id, name, endurance: adv.endurance, hate: adv.hate, wounds: 0, out: false, engaged: [], weary: false, spent: 0, snakeLike: false, protection: [], notes: "" };
}

export type FoeAttackOptions = {
  /** Spend 1 Hate/Resolve for (1d) (p. 143). */
  spendHate?: boolean;
  /** Fierce Folk: spend 1 Resolve for (1d) and a Favoured roll. */
  fierce?: boolean;
  bonusDice?: number;
  penaltyDice?: number;
};

export type FoeAttackRoll = { options: RollOptions; notes: { code: string; params?: Record<string, string | number> }[]; hateCost: number; reaches: boolean; hound: boolean };

/** Attack by an adversary against a hero (p. 98, 143-144): TN = the hero's Parry plus shield. */
export function foeAttackRoll(
  adv: Adversary,
  foe: Foe,
  attack: AdversaryAttack,
  target: { characterId: string; character: Character; derived: Derived; runeShield: boolean },
  encounter: Pick<Encounter, "round" | "light" | "protect"> & { cramped?: boolean; surprised?: boolean; forest?: boolean; hounds?: string[]; fendOff?: Record<string, number>; battleDefence?: string[] },
  opt: FoeAttackOptions = {},
): FoeAttackRoll {
  const notes: FoeAttackRoll["notes"] = [];
  const { character: hero, derived: d } = target;
  const stance = hero.state.stance;
  // p. 94: a shield's Parry bonus doubles against opening volleys.
  const shield = encounter.round === 0 && attack.ranged ? d.shieldParry * 2 : d.shieldParry;
  const o: RollOptions = { rating: attack.rating, tn: d.parry + shield + (encounter.fendOff?.[target.characterId] ?? 0), side: "shadow" };
  notes.push({ code: "foe.tn", params: { parry: d.parry, shield } });
  const virtue = (id: string) => hero.virtues.some((v) => v.id === id);
  // Small Folk (p. 85): +2 Parry in close combat against a bigger creature.
  if (!attack.ranged && adv.size !== "small" && virtue("small-folk")) {
    o.tn = (o.tn ?? 0) + 2;
    notes.push({ code: "foe.smallFolk" });
  }
  // Durin's Way (p. 83): +2 Parry underground or in cramped quarters.
  if (encounter.cramped && virtue("durins-way")) {
    o.tn = (o.tn ?? 0) + 2;
    notes.push({ code: "foe.durinsWay" });
  }
  // Wood-goer (Peoples of Wilderland p. 8): +2 Parry in a forest.
  if (encounter.forest && hero.cultureId === "woodmen") {
    o.tn = (o.tn ?? 0) + 2;
    notes.push({ code: "foe.woodGoer" });
  }
  let bonus = opt.bonusDice ?? 0;
  let penalty = (opt.penaltyDice ?? 0) + (foe.pushed ? 1 : 0) + (encounter.battleDefence?.includes(target.characterId) ? 1 : 0);
  let hateCost = 0;

  // p. 96: Forward heroes are easier to hit in close combat, Defensive ones harder; Rearward only by ranged attacks.
  let reaches = true;
  if (!attack.ranged && stance === "forward") {
    bonus += 1;
    notes.push({ code: "foe.forward" });
  }
  if (!attack.ranged && stance === "defensive") {
    penalty += 1;
    notes.push({ code: "foe.defensive" });
  }
  // Ghastly Wings (Moria) and Wooden Stilts (Ruins of the Lost Realm p. 95) reach Rearward heroes for free.
  const freeReach = hasAbility(adv, "ghastly-wings") || hasAbility(adv, "wooden-stilts");
  if (!attack.ranged && stance === "rearward" && !hasAbility(adv, "great-leap") && !freeReach) {
    reaches = false;
    notes.push({ code: "foe.rearward" });
  }
  if (!attack.ranged && stance === "rearward" && freeReach) {
    notes.push({ code: "foe.ghastlyWings" });
  } else if (!attack.ranged && stance === "rearward" && hasAbility(adv, "great-leap")) {
    hateCost += 1;
    notes.push({ code: "foe.greatLeap" });
  }
  // Strider p. 15: melee attacks against a hero in Skirmish stance lose (1d).
  if (!attack.ranged && stance === "skirmish") {
    penalty += 1;
    notes.push({ code: "foe.skirmish" });
  }
  const protect = encounter.protect.find((p) => p.characterId === target.characterId);
  if (protect) {
    penalty += protect.dice;
    notes.push({ code: "foe.protected", params: { dice: protect.dice } });
  }
  if (encounter.surprised && encounter.round === 1) {
    penalty += 1;
    notes.push({ code: "foe.surprised" });
  }
  // Hound of Mirkwood (Peoples of Wilderland p. 10): the first close combat attack at its master each round loses (1d).
  const hound = reaches && !attack.ranged && virtue("hound-of-mirkwood") && !hero.state.houndWounded && !(encounter.hounds ?? []).includes(target.characterId);
  if (hound) {
    penalty += 1;
    notes.push({ code: "foe.hound" });
  }
  if (opt.spendHate) {
    bonus += 1;
    hateCost += 1;
    notes.push({ code: "foe.hate" });
  }
  if (opt.fierce && hasAbility(adv, "fierce-folk")) {
    // Hobbit Tales p. 21: value "favoured" makes the roll Favoured without the (1d).
    if (abilityValue(adv, "fierce-folk") !== "favoured") bonus += 1;
    hateCost += 1;
    o.favoured = true;
    notes.push({ code: "foe.fierce" });
  }
  const hatred = abilityValue(adv, "hatred");
  if (typeof hatred === "string" && hatred.split(",").some((h) => h === hero.cultureId || h === kinOf(hero.cultureId))) {
    o.favoured = true;
    notes.push({ code: "foe.hatred" });
  }
  if (encounter.light === "darkness" && hasAbility(adv, "denizen-of-the-dark")) {
    o.favoured = true;
    notes.push({ code: "foe.denizen" });
  }
  // p. 143: no Hate left at the start of the round, or intimidated; Rune-scored Shield (p. 166).
  if ((foe.roundHate ?? foe.hate) === 0 || foe.weary || target.runeShield) {
    o.weary = true;
    notes.push({ code: foe.weary ? "foe.intimidated" : (foe.roundHate ?? foe.hate) === 0 ? "foe.noHate" : "foe.runeShield" });
  }
  o.bonusDice = bonus;
  o.penaltyDice = penalty;
  return { options: o, notes, hateCost, reaches, hound };
}

export const heroHasRuneShield = (content: CoreContent, c: Character) => Boolean(resolveShield(content, c)?.enchanted.includes("rune-scored-shield"));

export type FoeAttackOutcome = {
  hit: boolean;
  damage: number;
  piercing: boolean;
  /** Injury TN of the attack. */
  injury: number;
  icons: number;
  /** Extra Endurance per Heavy Blow (Attribute Level). */
  heavyBlow: number;
  /** Icons needed to turn the hit into a Piercing Blow with Pierce (+2 each). */
  pierceIcons: number | null;
  breakShield: boolean;
  seize: boolean;
  fire?: AdversaryAttack["fire"];
};

/** p. 144: the Eye is the adversary's best result; Piercing Blow on 10 or the Eye. */
export function analyzeFoeAttack(adv: Adversary, attack: AdversaryAttack, r: RollResult): FoeAttackOutcome {
  const value = r.featKept === null ? 0 : featValue(r.featKept, "shadow");
  const piercing = Boolean(r.passed) && (r.featKept === EYE || value >= 10);
  const needed = attack.special.includes("pierce") && !piercing && r.passed ? Math.ceil((10 - value) / 2) : null;
  return {
    hit: Boolean(r.passed),
    damage: attack.damage,
    piercing,
    injury: attack.injury,
    icons: r.passed ? r.icons : 0,
    heavyBlow: adv.attributeLevel,
    pierceIcons: needed !== null && needed <= r.icons ? needed : null,
    breakShield: attack.special.includes("break-shield"),
    seize: attack.special.includes("seize"),
    fire: attack.fire,
  };
}

/** Endurance loss on a foe; a Piercing Blow queues its Protection roll (p. 99, 143; Hideous Toughness p. 151). */
export function damageFoe(
  adv: Adversary,
  foe: Foe,
  damage: number,
  injury: number | null,
  illFavoured = false,
  context: { weaponInjury?: number | null; source?: "ordinary" | "magical" | "fire"; undeadBane?: boolean; cleaving?: z.infer<typeof cleavingSource> } = {},
): { foe: Foe; events: string[]; error?: string } {
  const next = structuredClone(foe);
  const events: string[] = [];
  if (next.out) return { foe: next, events };
  const dwimmerlaik = hasAbility(adv, "dwimmerlaik");
  if (dwimmerlaik && (!context.source || context.source === "ordinary")) return { foe: next, events: ["unaffected"] };
  const bane = { ...(context.undeadBane ? { undeadBane: true } : {}), ...(context.cleaving ? { cleaving: context.cleaving } : {}) };
  if (next.endurance - damage <= 0 && (hasAbility(adv, "hideous-toughness") || dwimmerlaik)) {
    const weaponInjury = injury ?? context.weaponInjury;
    if (!weaponInjury) return { foe: next, events, error: "invalid" };
    next.protection.push({ injury: weaponInjury, toughness: true, illFavoured, ...bane });
    events.push("hideousToughness");
    return { foe: next, events };
  }
  next.endurance = Math.max(0, next.endurance - damage);
  if (next.endurance === 0) {
    if (context.undeadBane) next.deathlessBlocked = true;
    else delete next.deathlessBlocked;
    next.out = true;
    events.push("foeDown");
    return { foe: next, events };
  }
  if (injury !== null) {
    next.protection.push({ injury, toughness: false, illFavoured, ...bane });
    events.push("foeProtection");
  }
  return { foe: next, events };
}

/** The adversary's Protection roll against a queued Piercing Blow; an intimidated foe is Weary on it too (errata p. 102). */
export function foeProtectionRoll(
  adv: Adversary,
  foe: Foe,
  injury: number,
  opt: { thickHide?: boolean; illFavoured?: boolean; surprised?: boolean; dark?: boolean } = {},
): RollOptions {
  return {
    rating: adv.armour,
    tn: injury,
    side: "shadow",
    bonusDice: opt.thickHide ? thickHideDice(adv) : 0,
    penaltyDice: (opt.surprised ? 1 : 0) + (foe.pushed ? 1 : 0),
    illFavoured: opt.illFavoured,
    ...(opt.dark && abilityValue(adv, "denizen-of-the-dark") === "all-rolls" ? { favoured: true } : {}),
    weary: (foe.roundHate ?? foe.hate) === 0 || foe.weary,
  };
}

/** Failed Protection = a Wound; Might Wounds slay the foe (p. 143). Hideous Toughness sets Endurance to half if it survives (errata). */
export function resolveFoeProtection(adv: Adversary, foe: Foe, index: number, passed: boolean): { foe: Foe; events: string[] } {
  const next = structuredClone(foe);
  const [test] = next.protection.splice(index, 1);
  if (!test) return { foe: next, events: [] };
  const events: string[] = [];
  if (!passed) {
    next.wounds += 1;
    if (test.undeadBane) next.uncancellableWounds = (next.uncancellableWounds ?? 0) + 1;
    events.push("foeWounded");
    if (next.wounds >= adv.might) {
      next.out = true;
      events.push("foeSlain");
    }
  }
  if (test.toughness && !next.out) {
    next.endurance = Math.ceil(adv.endurance / 2);
    events.push("toughnessRestored");
  }
  return { foe: next, events };
}

// ---- Encounter reducer ----

export const encounterActionSchema = z.discriminatedUnion("type", [
  // Loremaster
  z.object({ type: z.literal("addFoes"), adversaryId: z.string(), count: z.number().int().min(1).max(12), uids: z.array(z.string().regex(/^[a-z0-9]{4,16}$/)).max(12) }),
  z.object({ type: z.literal("removeFoe"), uid: z.string() }),
  z.object({
    type: z.literal("setFoe"),
    uid: z.string(),
    patch: foeSchema.pick({ name: true, endurance: true, hate: true, wounds: true, out: true, engaged: true, weary: true, snakeLike: true, notes: true }).partial(),
  }),
  z.object({ type: z.literal("settings"), patch: encounterSchema.pick({ name: true, light: true, modifier: true, cramped: true, surprised: true, forest: true, volleys: true, heroesSurprised: true }).partial() }),
  z.object({ type: z.literal("nextRound") }),
  z.object({ type: z.literal("hound"), characterId: z.string() }),
  z.object({ type: z.literal("foeProtection"), uid: z.string(), index: z.number().int().min(0), passed: z.boolean() }),
  z.object({ type: z.literal("deathless"), uid: z.string() }),
  z.object({ type: z.literal("yell"), uid: z.string() }),
  /** `loss`: Hate lost (sunlight, fire), not spent by the creature, so not counted against its Might. */
  z.object({ type: z.literal("spendHate"), uid: z.string(), points: z.number().int().min(1).max(5), loss: z.boolean().default(false) }),
  // Any member
  z.object({
    type: z.literal("hitFoe"),
    uid: z.string(),
    damage: z.number().int().min(0).max(99),
    injury: z.number().int().min(1).max(40).nullable(),
    weaponInjury: z.number().int().min(1).max(40).nullable().optional(),
    source: z.enum(["ordinary", "magical", "fire"]).default("ordinary"),
    undeadBane: z.boolean().default(false),
    cleaving: cleavingSource.optional(),
    /** Fierce Shot (p. 81): the foe's Protection roll is Ill-favoured. */
    illFavoured: z.boolean().default(false),
    /** Gleam of Wrath (p. 85): Hate or Resolve lost. */
    hate: z.number().int().min(0).max(20).default(0),
    /** Hideous Toughness ignores unarmed attacks (errata). */
    unarmed: z.boolean().default(false),
  }),
  z.object({ type: z.literal("royalty") }),
  z.object({ type: z.literal("intimidate"), icons: z.number().int().min(0).max(12), magical: z.boolean().default(false) }),
  z.object({ type: z.literal("rally"), icons: z.number().int().min(0).max(12) }),
  z.object({ type: z.literal("protect"), characterId: z.string(), dice: z.number().int().min(1).max(41) }),
  z.object({ type: z.literal("riddle"), uid: z.string(), points: z.number().int().min(1).max(12) }),
  z.object({ type: z.literal("consumeProtect"), characterId: z.string() }),
  z.object({ type: z.literal("consumeSnakeLike"), uid: z.string() }),
  z.object({ type: z.literal("specialDamage"), characterId: z.string(), parry: z.number().int().min(0).max(60), pushed: z.array(z.string()).max(20) }),
  z.object({ type: z.literal("standUp"), uid: z.string() }),
]);
/** What callers build; optional fields get their schema defaults inside the reducer. */
export type EncounterAction = z.input<typeof encounterActionSchema>;
export const LM_ACTIONS = new Set(["addFoes", "removeFoe", "setFoe", "settings", "nextRound", "hound", "foeProtection", "deathless", "yell", "spendHate", "specialDamage", "standUp"]);

export type EncounterEvent = { code: string; params?: Record<string, string | number> };
export type EncounterResult = { encounter: Encounter; events: EncounterEvent[] } | { error: string };

export function applyEncounterAction(content: CoreContent, input: Encounter, raw: EncounterAction): EncounterResult {
  const action = encounterActionSchema.parse(raw);
  const enc = structuredClone(input);
  for (const foe of enc.foes) foe.roundHate ??= foe.hate;
  const events: EncounterEvent[] = [];
  const adversaryOf = (foe: Foe) => content.adversaries.find((a) => a.id === foe.adversaryId);
  const find = (uid: string) => enc.foes.find((f) => f.uid === uid);
  const replace = (foe: Foe) => (enc.foes = enc.foes.map((f) => (f.uid === foe.uid ? foe : f)));
  const withFoe = (uid: string, fn: (adv: Adversary, foe: Foe) => EncounterResult | void): EncounterResult | void => {
    const foe = find(uid);
    const adv = foe && adversaryOf(foe);
    if (!foe || !adv) return { error: "unknownFoe" };
    return fn(adv, foe);
  };

  switch (action.type) {
    case "addFoes": {
      const adv = content.adversaries.find((a) => a.id === action.adversaryId);
      if (!adv || action.uids.length < action.count) return { error: "unknownFoe" };
      if (enc.foes.length + action.count > 30) return { error: "tooManyFoes" };
      const same = enc.foes.filter((f) => f.adversaryId === adv.id).length;
      for (let i = 0; i < action.count; i++) {
        const n = same + i + 1;
        enc.foes.push(newFoe(adv, action.uids[i], same + action.count > 1 ? `${adv.name} ${n}` : adv.name));
      }
      break;
    }
    case "removeFoe":
      enc.foes = enc.foes.filter((f) => f.uid !== action.uid);
      break;
    case "setFoe": {
      const foe = find(action.uid);
      if (!foe) return { error: "unknownFoe" };
      replace({ ...foe, ...action.patch });
      break;
    }
    case "settings":
      Object.assign(enc, action.patch);
      break;
    case "hound":
      if (!enc.hounds.includes(action.characterId)) enc.hounds.push(action.characterId);
      break;
    case "nextRound": {
      enc.round += 1;
      enc.protect = [];
      enc.hounds = [];
      enc.fendOff = {};
      enc.mainActions = [];
      enc.secondaryTasks = {};
      enc.cleaving = {};
      for (const foe of enc.foes) {
        foe.weary = false;
        foe.pushed = false;
        foe.roundHate = foe.hate;
        foe.snakeLike = false;
        foe.spent = 0;
        foe.attacksUsed = 0;
        const adv = adversaryOf(foe);
        // Legacy flee variants remain distinct from errata-corrected Craven.
        if (adv && !foe.out && foe.hate === 0 && foe.engaged.length === 0 && hasAbility(adv, "craven-flee")) {
          foe.out = true;
          events.push({ code: "foeFled", params: { name: foe.name } });
        }
      }
      events.push({ code: "newRound", params: { round: enc.round } });
      break;
    }
    case "foeProtection": {
      const r = withFoe(action.uid, (adv, foe) => {
        const source = foe.protection[action.index]?.cleaving;
        const out = resolveFoeProtection(adv, foe, action.index, action.passed);
        if (source && !foe.out && out.foe.out && out.foe.wounds >= adv.might && source.round === enc.round) enc.cleaving[source.characterId] = { ...source, defeated: foe.uid };
        replace(out.foe);
        events.push(...out.events.map((code) => ({ code, params: { name: foe.name } })));
      });
      if (r) return r;
      break;
    }
    case "deathless": {
      const r = withFoe(action.uid, (adv, foe) => {
        const dwimmerlaik = hasAbility(adv, "dwimmerlaik");
        const deathless = hasAbility(adv, "deathless");
        if ((!deathless && !dwimmerlaik) || foe.hate < 1) return { error: "notAllowed" };
        const restoreEndurance = deathless && foe.endurance === 0;
        if (restoreEndurance ? foe.deathlessBlocked : foe.wounds <= (foe.uncancellableWounds ?? 0)) return { error: "notAllowed" };
        if (foe.spent + 1 > adv.might) return { error: "hateLimit" };
        if (restoreEndurance) foe.endurance = adv.endurance;
        else foe.wounds -= 1;
        foe.roundHate ??= foe.hate;
        foe.hate -= 1;
        foe.spent += 1;
        foe.out = foe.endurance === 0 || foe.wounds >= adv.might;
        replace(foe);
        events.push({ code: "deathless", params: { name: foe.name } });
      });
      if (r) return r;
      break;
    }
    case "yell": {
      const r = withFoe(action.uid, (adv, foe) => {
        if (foe.hate < 1) return { error: "notAllowed" };
        if (foe.spent + 1 > adv.might) return { error: "hateLimit" };
        foe.hate -= 1;
        foe.spent += 1;
        for (const other of enc.foes) {
          const o = adversaryOf(other);
          if (other.uid !== foe.uid && !other.out && o?.family === adv.family) other.hate = Math.min(o.hate, other.hate + 1);
        }
        replace(foe);
        events.push({ code: "yell", params: { name: foe.name } });
      });
      if (r) return r;
      break;
    }
    case "spendHate": {
      const r = withFoe(action.uid, (adv, foe) => {
        if (!action.loss && foe.spent + action.points > adv.might) return { error: "hateLimit" };
        foe.hate = Math.max(0, foe.hate - action.points);
        if (!action.loss) foe.spent += action.points;
        replace(foe);
      });
      if (r) return r;
      break;
    }
    case "hitFoe": {
      const r = withFoe(action.uid, (adv, foe) => {
        if (action.unarmed && hasAbility(adv, "hideous-toughness")) {
          events.push({ code: "unaffected", params: { name: foe.name } });
          return;
        }
        const out = damageFoe(adv, foe, action.damage, action.injury, action.illFavoured, action);
        if (out.error) return { error: out.error };
        if (action.hate > 0 && !out.foe.out) {
          out.foe.hate = Math.max(0, out.foe.hate - action.hate);
          events.push({ code: "gleamOfWrath", params: { name: foe.name, points: action.hate } });
        }
        replace(out.foe);
        events.push(...out.events.map((code) => ({ code, params: { name: foe.name } })));
      });
      if (r) return r;
      break;
    }
    case "royalty":
      enc.inspired = enc.round + 1;
      events.push({ code: "royaltyRevealed" });
      break;
    case "intimidate": {
      const reach = intimidateReach(action.icons);
      for (const foe of enc.foes) {
        const adv = adversaryOf(foe);
        if (!adv || foe.out || adv.might > reach) continue;
        if (hasAbility(adv, "heartless") && !action.magical) continue;
        foe.weary = true;
        if (hasAbility(adv, "craven")) foe.hate = Math.max(0, foe.hate - 1);
      }
      events.push({ code: "intimidated" });
      break;
    }
    case "rally":
      enc.rally = { round: enc.round + 1, stances: rallyStances(action.icons) };
      events.push({ code: "rallied" });
      break;
    case "protect":
      enc.protect = [...enc.protect.filter((p) => p.characterId !== action.characterId), { characterId: action.characterId, dice: action.dice }];
      break;
    case "riddle": {
      const r = withFoe(action.uid, (adv, foe) => {
        if (!hasAbility(adv, "dull-witted") && !hasAbility(adv, "wavering")) return { error: "notAllowed" };
        foe.hate = Math.max(0, foe.hate - action.points);
        replace(foe);
        events.push({ code: "riddled", params: { name: foe.name, points: action.points } });
      });
      if (r) return r;
      break;
    }
    case "standUp": {
      const error = withFoe(action.uid, (adversary, foe) => {
        if (foe.out || !foe.knockedDown || (foe.attacksUsed ?? 0) >= adversary.might) return { error: "notAllowed" };
        foe.knockedDown = false;
        foe.attacksUsed = (foe.attacksUsed ?? 0) + 1;
      });
      if (error) return error;
      break;
    }
    case "specialDamage":
      enc.fendOff[action.characterId] = (enc.fendOff[action.characterId] ?? 0) + action.parry;
      for (const uid of action.pushed) {
        const foe = find(uid);
        if (!foe || foe.out) return { error: "unknownFoe" };
        foe.pushed = true;
      }
      break;
    case "consumeProtect":
      enc.protect = enc.protect.filter((p) => p.characterId !== action.characterId);
      break;
    case "consumeSnakeLike": {
      const foe = find(action.uid);
      if (foe) foe.snakeLike = false;
      break;
    }
  }
  return { encounter: enc, events };
}

/** Number of foes engaging a hero (Defensive stance penalty, p. 96). */
export const engagedBy = (enc: Encounter | null, characterId: string) =>
  enc ? enc.foes.filter((f) => !f.out && f.engaged.includes(characterId)).length : 0;

/** Rally Comrades bonus applies in the following round to the listed stances. */
export const rallied = (enc: Encounter | null, stance: Stance | "") =>
  Boolean(enc?.rally && enc.rally.round === enc.round && stance && enc.rally.stances.includes(stance));

/**
 * Endurance-loss Feat die for sources of injury (p. 134): moderate is Favoured, grievous Ill-favoured.
 * "Better" means less harm: the rune (unscathed), then lower numbers; the Eye (knocked out) is worst.
 */
export function injuryRoll(level: InjuryLevel, rng: Rng = cryptoRng): FeatFace {
  const d = () => Math.floor(rng() * 12) + 1;
  return injuryFace(level, Array.from({ length: level === "severe" ? 1 : 2 }, d));
}

export function injuryFace(level: InjuryLevel, faces: number[]): FeatFace {
  if (!validFaces(faces, level === "severe" ? 1 : 2, 12)) throw new RangeError("Invalid injury dice");
  if (level === "severe") return faces[0];
  const rank = (f: FeatFace) => (f === GANDALF ? 100 : f === EYE ? -1 : 11 - f);
  const [a, b] = faces;
  const [better, worse] = rank(a) >= rank(b) ? [a, b] : [b, a];
  return level === "moderate" ? better : worse;
}

export const woundDiceCount = (favoured = false, illFavoured = false) => favoured === illFavoured ? 1 : 2;

export function woundFromDice(faces: number[], favoured = false, illFavoured = false) {
  return woundSeverity(injuryFace(favoured === illFavoured ? "severe" : favoured ? "moderate" : "grievous", faces));
}

export async function enterWound(ask: AskDice, favoured = false, illFavoured = false) {
  const { featDice } = await ask({ feat: woundDiceCount(favoured, illFavoured) });
  return { faces: featDice, severity: woundFromDice(featDice, favoured, illFavoured) };
}

export function rollWoundSeverity(favoured = false, illFavoured = false, rng: Rng = cryptoRng) {
  const level = favoured === illFavoured ? "severe" : favoured ? "moderate" : "grievous";
  return woundSeverity(injuryRoll(level, rng));
}

/**
 * A sheet operation for Endurance loss from a source of injury (p. 134), rolling the Feat die (lightened by Ancient
 * Fire) and, when a fall or fire knocks the hero out, the Wound severity.
 */
export function injuryOperation(c: Character, source: InjurySource, level: InjuryLevel, rng: Rng = cryptoRng): Operation {
  const felt = injuryLevelFor(c, source, level);
  if (!felt) return { type: "injury", source, level, roll: GANDALF };
  const roll = injuryRoll(felt, rng);
  const knockedOut = roll === EYE || (roll <= 10 && c.state.endurance - roll <= 0);
  const tough = c.virtues.some((v) => v.id === "tough-as-old-tree-roots");
  const severity = knockedOut && INJURY_SOURCES[source] === "wounded" ? rollWoundSeverity(tough, false, rng) : undefined;
  return { type: "injury", source, level, roll, severity };
}

export type InjuryDice = { faces: number[]; wound?: number[] };

export function injuryNeedsWound(c: Character, source: InjurySource, roll: FeatFace) {
  return INJURY_SOURCES[source] === "wounded" && (roll === EYE || (roll <= 10 && c.state.endurance - roll <= 0));
}

export function injuryFromDice(c: Character, source: InjurySource, level: InjuryLevel, dice: InjuryDice): Operation {
  const felt = injuryLevelFor(c, source, level);
  if (!felt) {
    if (dice.faces.length || dice.wound !== undefined) throw new RangeError("Unexpected injury dice");
    return { type: "injury", source, level, roll: GANDALF };
  }
  const roll = injuryFace(felt, dice.faces);
  const needsWound = injuryNeedsWound(c, source, roll);
  if (needsWound !== (dice.wound !== undefined)) throw new RangeError("Invalid wound evidence");
  const severity = needsWound ? woundFromDice(dice.wound!, c.virtues.some((v) => v.id === "tough-as-old-tree-roots")) : undefined;
  return { type: "injury", source, level, roll, severity };
}

export async function enterInjury(c: Character, source: InjurySource, level: InjuryLevel, ask: AskDice): Promise<{ operation: Operation; dice: InjuryDice }> {
  const felt = injuryLevelFor(c, source, level);
  const faces = felt ? (await ask({ feat: felt === "severe" ? 1 : 2 })).featDice : [];
  const roll = felt ? injuryFace(felt, faces) : GANDALF;
  const wound = felt && injuryNeedsWound(c, source, roll) ? (await enterWound(ask, c.virtues.some((v) => v.id === "tough-as-old-tree-roots"))).faces : undefined;
  const dice = { faces, wound };
  return { operation: injuryFromDice(c, source, level, dice), dice };
}
