import { z } from "zod";
import type { CoreContent } from "@/content/schemas";
import { ATTRIBUTES, kinOf, SKILLS, STANDARDS_OF_LIVING, type SkillId } from "./constants";
import { deriveStats, gearNotesSchema, portraitPathSchema, type Character } from "./character";
import { HEIR_MAX_RESERVE, HEIR_READY, weaponAllowed } from "./creation";
import { awaken, CURSE_IDS, equippedFamous, isCarried, magicalItemSchema, newUid, validateFamousItem, type FamousItem } from "./treasure";
import { striderStartingEye } from "./strider";
import { CONDITIONS, INJURY_LEVELS, pendingTestSchema, STANCES, type Condition } from "./combat-state";
import { EYE, GANDALF } from "./dice";
import { injuryLevelFor, LIMITED_VIRTUE_IDS, LIMITED_VIRTUES, virtueUsesLeft, type LimitedVirtue } from "./virtues";

/** Heal Scars (p. 121): Adventure points per Shadow Scar removed. */
export const HEAL_SCARS_COST = 5;

const skillId = z.enum(SKILLS as [SkillId, ...SkillId[]]);
const small = z.number().int().min(0).max(30);
const gearId = z.string().regex(/^[a-z0-9-]+$/);
const severitySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("moderate") }),
  z.object({ kind: z.literal("severe"), days: z.number().int().min(1).max(10) }),
  z.object({ kind: z.literal("grievous") }),
]);
const featFace = z.number().int().min(1).max(12);

/** Sources of injury (p. 134): what happens at zero Endurance. */
export const INJURY_SOURCES = { cold: "dying", falling: "wounded", fire: "wounded", suffocation: "dying", poison: "dying" } as const;
export type InjurySource = keyof typeof INJURY_SOURCES;

export const DWARF_CULTURES = ["dwarves", "nogrod-belegost"];
export const ELF_LANDS = ["lindon", "rivendell", "lorien"] as const;
export const MORIA_FLAW_PREFIX = "moria:";
/** Moria-madness Flaws, one per Bout of Madness in order (Moria p. 43). */
export const MORIA_MADNESS = [
  { id: "distracted", name: "Distracted" },
  { id: "mistrustful", name: "Mistrustful" },
  { id: "blinded", name: "Blinded" },
  { id: "jealous", name: "Jealous" },
] as const;

export const operationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("striderEye"), delta: z.number().int().min(-99).max(99), source: z.enum(["roll", "oracle", "magic", "manual"]) }),
  z.object({ type: z.literal("endFellowshipPhase"), phaseId: z.string().min(1).max(60) }),
  z.object({ type: z.literal("striderRevelation") }),
  z.object({ type: z.literal("shortRest"), cram: z.number().int().min(0).max(6).optional() }),
  /** `lembas`: someone in the Company has the Lembas Virtue (Realms p. 129). */
  z.object({ type: z.literal("prolongedRest"), safe: z.boolean().default(false), lembas: z.boolean().optional() }),
  z.object({
    type: z.literal("fellowshipPhase"),
    shadowRemoved: z.number().int().min(0).max(3),
    yule: z.boolean(),
    /** Spent in an Elf-land (Realms p. 8): Lórien adds Living Memories and Favour of the Lady. */
    elfLand: z.enum(["", ...ELF_LANDS]).optional(),
  }),
  z.object({ type: z.literal("awardPoints"), skill: z.number().int().min(0).max(50), adventure: z.number().int().min(0).max(50) }),
  z.object({ type: z.literal("gainShadow"), points: small, scars: z.number().int().min(0).max(1).default(0) }),
  z.object({ type: z.literal("hardenWill") }),
  /** `moria`: a Dwarf in Moria may take the Moria-madness Flaws instead (Moria p. 43). */
  z.object({ type: z.literal("boutOfMadness"), moria: z.boolean().optional() }),
  z.object({
    type: z.literal("wound"),
    severity: severitySchema,
  }),
  z.object({ type: z.literal("firstAid"), days: small }),
  // Miruvor Medicinal Tonic (Realms p. 39): all lost Endurance back, and a Wound needs 1 day less to heal.
  z.object({ type: z.literal("medicinalTonic") }),
  // Círdan's Hearth (Realms p. 21).
  z.object({ type: z.literal("loseShadow"), points: small }),
  // The Mirror of Galadriel (Realms p. 51): the Feat die rolled by the hero.
  z.object({ type: z.literal("gazeMirror"), face: z.number().int().min(1).max(12) }),
  z.object({ type: z.literal("useMirror") }),
  // Favour of the Lady (Realms p. 129): 1 Shadow for twice the usual Hope, once per Fellowship Phase.
  z.object({ type: z.literal("favourOfTheLady") }),
  z.object({ type: z.literal("saveFromDying") }),
  z.object({ type: z.literal("healWound") }),
  z.object({ type: z.literal("spendRoll"), hope: small, shadow: small }),
  /** `herbal`: the Herbal Remedies HEALING roll, made in addition to TRAVEL (Peoples of Wilderland p. 10). */
  z.object({ type: z.literal("arrival"), travelReduction: small, herbal: z.boolean().optional() }),
  z.object({ type: z.literal("finishJourney"), fatigue: z.number().int().min(0).max(999), mountVigour: z.number().int().min(0).max(4), hobbit: z.boolean().optional() }),
  // Peoples of Wilderland p. 10: A Hunter's Resolve, Hound of Mirkwood.
  z.object({ type: z.literal("huntersResolve") }),
  z.object({ type: z.literal("houndTakesBlow"), index: z.number().int().min(0) }),
  z.object({ type: z.literal("houndRecovered") }),
  // The Black Shadow (Hands of the White Wizard p. 136): a day passes, or a cure.
  z.object({ type: z.literal("blackShadowDay") }),
  z.object({ type: z.literal("blackShadowCured") }),
  // Journey to the Stone of the Hapless (Tales from the Lone-lands p. 40).
  z.object({ type: z.literal("scarHope") }),
  z.object({
    type: z.literal("details"),
    patch: z
      .object({
        name: z.string().trim().min(1).max(60),
        age: z.number().int().min(1).max(999).nullable(),
        treasure: z.number().int().min(0).max(100000),
        notes: z.string().max(5000),
        travellingGear: z.string().max(2000),
        fellowshipFocus: z.string().max(80),
        patron: z.string().max(80),
        gearNotes: gearNotesSchema,
        portrait: portraitPathSchema.nullable(),
        journeyRole: z.enum(["", "guide", "hunter", "look-out", "scout"]),
        usefulItems: z.array(z.object({ name: z.string().trim().min(1).max(80), skill: skillId })).max(12),
        striderMode: z.boolean(),
        tnBase: z.union([z.literal(18), z.literal(20)]),
        retired: z.boolean(),
      })
      .partial(),
  }),
  // War gear found, bought or lost after creation (p. 49, 79).
  z.object({ type: z.literal("addWeapon"), id: gearId }),
  z.object({ type: z.literal("removeWeapon"), id: gearId }),
  z.object({ type: z.literal("setArmour"), id: gearId.nullable() }),
  z.object({ type: z.literal("setHelm"), value: z.boolean() }),
  z.object({ type: z.literal("setShield"), id: gearId.nullable() }),
  // Treasure (p. 158-169).
  z.object({ type: z.literal("addTreasure"), points: z.number().int().min(1).max(1000), carried: z.boolean(), claimId: z.uuid().optional() }),
  z.object({ type: z.literal("addMagicalItem"), item: magicalItemSchema, shadow: z.number().int().min(0).max(3).default(0) }),
  z.object({
    type: z.literal("updateMagicalItem"),
    uid: z.string(),
    patch: z
      .object({
        name: z.string().trim().min(1).max(80),
        notes: z.string().max(1000),
        carried: z.boolean(),
        equipped: z.boolean(),
        blessings: z.array(skillId).min(1).max(2),
        curse: z.object({ id: z.enum(CURSE_IDS), attribute: z.enum(ATTRIBUTES).optional(), active: z.boolean() }).nullable(),
      })
      .partial(),
  }),
  z.object({ type: z.literal("removeMagicalItem"), uid: z.string() }),
  /** Visit the Treasury: gift rewarded gear to awaken as many qualities (p. 164). */
  z.object({ type: z.literal("treasury"), uid: z.string(), target: z.string() }),
  // Raise an Heir (Yule undertaking, p. 56, 121).
  z.object({ type: z.literal("raiseHeir"), name: z.string().trim().max(60).default(""), points: z.number().int().min(1).max(5) }),
  // Yule undertakings (p. 121-122).
  /** Speak No Evil (Realms p. 8): in an Elf-land, outside Yule, for 5 Adventure points plus 1 per Flaw. */
  z.object({ type: z.literal("healScars"), elfLand: z.boolean().optional() }),
  z.object({ type: z.literal("recountStory"), from: gearId, to: gearId }),
  // Combat (p. 94-103).
  z.object({
    type: z.literal("setCombat"),
    stance: z.enum(["", ...STANCES]).optional(),
    conditions: z.array(z.enum(CONDITIONS)).optional(),
    attackBonus: z.number().int().min(0).max(12).optional(),
  }),
  z.object({
    type: z.literal("takeHit"),
    damage: z.number().int().min(0).max(99),
    test: pendingTestSchema.optional(),
    conditions: z.array(z.enum(CONDITIONS)).max(5).default([]),
  }),
  z.object({ type: z.literal("queueTest"), test: pendingTestSchema }),
  z.object({
    type: z.literal("resolveTest"),
    index: z.number().int().min(0).max(11),
    passed: z.boolean(),
    /** Rolled by the client for a failed Protection test. */
    severity: severitySchema.optional(),
    /** Shadow points left after the Shadow test. */
    shadow: small.optional(),
    /** The Shadow test failed on an Eye. */
    eye: z.boolean().optional(),
  }),
  z.object({ type: z.literal("knockback") }),
  z.object({ type: z.literal("endCombat") }),
  z.object({ type: z.literal("useVirtue"), id: z.enum(LIMITED_VIRTUE_IDS as [LimitedVirtue, ...LimitedVirtue[]]) }),
  z.object({ type: z.literal("resetVirtue"), id: z.enum(LIMITED_VIRTUE_IDS as [LimitedVirtue, ...LimitedVirtue[]]) }),
  // Sources of injury and poison (p. 134).
  z.object({
    type: z.literal("injury"),
    source: z.enum(Object.keys(INJURY_SOURCES) as [InjurySource, ...InjurySource[]]),
    level: z.enum(INJURY_LEVELS),
    roll: featFace,
    severity: severitySchema.optional(),
  }),
  z.object({ type: z.literal("curePoison") }),
  // Journeys (p. 111-112).
  z.object({ type: z.literal("gainHope"), points: z.number().int().min(1).max(10) }),
  z.object({ type: z.literal("addFatigue"), points: z.number().int().min(0).max(99) }),
]);

export type Operation = z.infer<typeof operationSchema>;
export type OperationResult = { character: Character; events: { code: string; params?: Record<string, string | number> }[] } | { error: string };

export function companyRestOperation(heroes: Character[], rest: "short" | "prolonged", safe = false): Operation {
  const present = heroes.filter((hero) => !hero.retired && !hero.succumbed);
  if (rest === "short") {
    const cram = Math.max(0, ...present.filter((hero) => hero.virtues.some((virtue) => virtue.id === "cram")).map((hero) => hero.wisdom));
    return { type: "shortRest", cram };
  }
  return { type: "prolongedRest", safe, lembas: present.some((hero) => hero.virtues.some((virtue) => virtue.id === "lembas")) };
}

const has = (c: Character, id: string) => c.virtues.some((v) => v.id === id);
const standardRank = (s: string) => (STANDARDS_OF_LIVING as readonly string[]).indexOf(s);
const hasRewards = (c: Character, target: string) => c.rewards.some((r) => r.target === target);

/** Can this famous item be worn or wielded without doubling up a slot? */
function slotFree(c: Character, item: FamousItem): boolean {
  if (item.slot === "weapon") return true;
  const ordinary = item.slot === "armour" ? c.gear.armour : item.slot === "helm" ? c.gear.helm : c.gear.shield;
  return !ordinary && equippedFamous(c, item.slot).every((i) => i.uid === item.uid);
}

export function knockbackRecovery(character: Character): number {
  const damage = character.state.lastDamage;
  const before = character.state.lastHitEndurance ?? character.state.endurance + damage;
  return Math.max(0, before - Math.ceil(damage / 2)) - Math.max(0, before - damage);
}

export function applyOperation(content: CoreContent, input: Character, op: Operation, context: { combat: boolean; fellowship?: { id: string; campaignId: string; undertakings: string[] } } = { combat: Boolean(input.state.stance) }): OperationResult {
  const c: Character = structuredClone(input);
  if (c.state.shireFatigue !== undefined) c.state.shireFatigue = Math.min(c.state.shireFatigue, c.state.fatigue);
  const d = deriveStats(content, c);
  const events: { code: string; params?: Record<string, string | number> }[] = [];
  const culture = content.cultures.find((x) => x.id === c.cultureId);
  const smoking = has(c, "the-art-of-smoking");
  // Tough as Old Tree-roots doubles STRENGTH for resting recovery (p. 86).
  const restStrength = c.attributes.strength * (has(c, "tough-as-old-tree-roots") ? 2 : 1);

  const gainHope = (n: number, max = d.maxHope) => {
    if (n <= 0) return;
    const before = c.state.hope;
    // The Art of Smoking: +1 whenever Hope is regained (p. 88).
    c.state.hope = Math.min(max, c.state.hope + n + (smoking ? 1 : 0));
    if (c.state.hope > before) events.push({ code: "hopeRegained", params: { points: c.state.hope - before } });
  };

  /** Fellowship Phase Hope (p. 119): HEART, or half for Rangers (p. 42); doubled in Lórien by Favour of the Lady. */
  const usualHope = (inLorien = false) => {
    const heart = c.attributes.heart;
    const base = culture?.limitations.some((l) => l.id === "allegiance-of-the-dunedain") ? Math.ceil(heart / 2) : heart;
    return inLorien && has(c, "favour-of-the-lady") ? base * 2 : base;
  };

  const prolonged = (safe: boolean, lembas = false) => {
    const before = c.state.endurance;
    // p. 71: all Endurance, or STRENGTH if Wounded; one Hope if at zero.
    c.state.endurance = c.state.wounded ? Math.min(d.maxEndurance, c.state.endurance + restStrength) : d.maxEndurance;
    events.push({ code: "enduranceRecovered", params: { points: c.state.endurance - before } });
    if (c.state.hope === 0) gainHope(1);
    // p. 246: remaining Fatigue drops by 1 per Prolonged Rest in a safe refuge; Lembas: 2 per rest, anywhere.
    const recovered = lembas ? 2 : safe || (c.state.shireFatigue ?? 0) > 0 ? 1 : 0;
    if (recovered && c.state.fatigue > 0) {
      const before = c.state.fatigue;
      c.state.fatigue = Math.max(0, before - recovered);
      c.state.shireFatigue = Math.max(0, (c.state.shireFatigue ?? 0) - (before - c.state.fatigue));
      if (c.state.arrival) c.state.arrival.remaining = Math.max(0, c.state.arrival.remaining - (before - c.state.fatigue));
      events.push({ code: "fatigueRecovered", params: { points: before - c.state.fatigue } });
    }
  };

  switch (op.type) {
    case "striderRevelation":
      if (!c.striderMode) return { error: "invalid" };
      c.state.eyeAwareness = striderStartingEye(c);
      break;
    case "striderEye":
      if (!c.striderMode) return { error: "invalid" };
      if (op.source === "manual" || (!c.fellowship?.open && (op.source === "oracle" || op.source === "magic" || !context.combat))) c.state.eyeAwareness = Math.max(0, Math.min(99, c.state.eyeAwareness + op.delta));
      break;
    case "shortRest": {
      // p. 134: a poisoned hero cannot rest.
      if (c.state.poison) return { error: "poisonedNoRest" };
      if (has(c, "elvish-dreams")) {
        events.push({ code: "elvishDreams" });
        prolonged(false);
        break;
      }
      const before = c.state.endurance;
      // p. 71: STRENGTH Endurance, nothing if Wounded. Cram adds WISDOM (p. 81).
      const cram = Math.max(op.cram ?? 0, has(c, "cram") ? c.wisdom : 0);
      const gain = c.state.wounded ? 0 : restStrength + cram;
      c.state.endurance = Math.min(d.maxEndurance, c.state.endurance + gain);
      events.push({ code: "enduranceRecovered", params: { points: c.state.endurance - before } });
      break;
    }
    case "prolongedRest":
      if (c.state.poison) return { error: "poisonedNoRest" };
      prolonged(op.safe, op.lembas);
      break;
    case "fellowshipPhase": {
      if (c.fellowship?.open) return { error: "phaseAlreadyOpen" };
      if (c.retired || c.succumbed) return { error: "phaseRequired" };
      c.fellowship = { id: context.fellowship?.id ?? newUid(), open: true, yule: op.yule, elfLand: op.elfLand,
        campaignId: context.fellowship?.campaignId, skills: [], proficiencies: [], rank: false,
        undertakings: context.fellowship?.undertakings ?? [], completed: [] };
      // p. 119: recover HEART Hope (all at Yule); Rangers at most half HEART (p. 42).
      if (op.yule) gainHope(d.maxHope - c.state.hope);
      else gainHope(usualHope(op.elfLand === "lorien") + (op.elfLand === "lorien" ? c.lorienVisits : 0));
      if (op.elfLand === "lorien") c.lorienVisits += 1;
      c.state.mirror = "";
      c.state.houndWounded = false;
      // Elves remove at most 1 Shadow (The Long Defeat, p. 36); High Elves only at Yule (Beset by Woe, Rivendell p. 10).
      const limits = culture?.limitations ?? [];
      const cap = limits.some((l) => l.id === "beset-by-woe") && !op.yule ? 0 : limits.some((l) => l.id === "the-long-defeat") ? 1 : 3;
      const removed = Math.min(c.state.shadow, op.shadowRemoved, cap);
      c.state.shadow -= removed;
      if (removed) events.push({ code: "shadowRemoved", params: { points: removed } });
      // Weeks pass: Endurance, Fatigue and injuries mend.
      c.state.endurance = d.maxEndurance;
      c.state.fatigue = 0;
      c.state.shireFatigue = 0;
      delete c.state.arrival;
      c.state.wounded = false;
      c.state.injury = "";
      c.state.injuryDays = 0;
      c.state.firstAidUsed = false;
      // Treasure brought home no longer weighs on the hero.
      c.state.carriedTreasure = 0;
      c.state.poison = "";
      c.state.conditions = [];
      c.state.pending = [];
      c.state.stance = "";
      c.state.attackBonus = 0;
      c.state.virtueUses = {};
      if (c.striderMode) {
        c.state.soloPhase = "fellowship";
      }
      if (op.yule) {
        // p. 120: a year passes at Yule.
        if (c.age) c.age += 1;
        c.skillPoints += c.attributes.wits;
        events.push({ code: "yuleSkillPoints", params: { points: c.attributes.wits } });
      }
      break;
    }
    case "endFellowshipPhase":
      if (!c.fellowship?.open || c.fellowship.id !== op.phaseId) return { error: "phaseRequired" };
      c.fellowship.open = false;
      if (c.striderMode) {
        c.state.soloPhase = "adventure";
        c.state.eyeAwareness = striderStartingEye(c);
      }
      break;
    case "gainShadow": {
      // p. 137: Shadow cannot exceed maximum Hope.
      const room = Math.max(0, d.maxHope - d.totalShadow);
      const scars = Math.min(op.scars, room);
      const points = Math.min(op.points, room - scars);
      c.state.shadow += points;
      c.state.shadowScars += scars;
      events.push({ code: "shadowGained", params: { points: points + scars } });
      if (deriveStats(content, c).illFavoured) events.push({ code: "boutOfMadnessLooms" });
      break;
    }
    case "hardenWill": {
      if (c.state.shadow === 0 || d.illFavoured || c.state.blackShadow > 0) return { error: "cannotHardenWill" };
      c.state.shadow = 0;
      c.state.shadowScars += 1;
      events.push({ code: "willHardened" });
      break;
    }
    case "boutOfMadness": {
      if (!d.illFavoured) return { error: "noMadness" };
      if (op.moria && !DWARF_CULTURES.includes(c.cultureId)) return { error: "invalid" };
      const calling = content.callings.find((x) => x.id === c.callingId);
      c.state.shadow = 0;
      const next = op.moria ? MORIA_MADNESS[c.flaws.length] : calling?.flaws[c.flaws.length];
      if (next) {
        c.flaws.push(op.moria ? `${MORIA_FLAW_PREFIX}${next.id}` : next.id);
        events.push({ code: "flawGained", params: { name: next.name } });
      } else {
        // p. 140: a fifth step means succumbing to the Shadow.
        c.succumbed = true;
        events.push({ code: "succumbed" });
      }
      break;
    }
    case "wound":
      applyWound(c, op.severity, events);
      break;
    case "firstAid": {
      if (c.state.firstAidUsed || c.state.injuryDays === 0) return { error: "firstAidNotPossible" };
      if (op.days > 0) {
        c.state.injuryDays = Math.max(1, c.state.injuryDays - op.days);
        c.state.firstAidUsed = true;
        events.push({ code: "firstAid", params: { days: c.state.injuryDays } });
      }
      break;
    }
    case "medicinalTonic": {
      if (!c.state.wounded && c.state.endurance >= d.maxEndurance) return { error: "notWounded" };
      c.state.endurance = d.maxEndurance;
      if (c.state.injuryDays > 0) {
        c.state.injuryDays -= 1;
        if (c.state.injuryDays === 0) {
          c.state.wounded = false;
          c.state.injury = "";
        }
      }
      events.push({ code: "tonic", params: { days: c.state.injuryDays } });
      break;
    }
    case "loseShadow": {
      const removed = Math.min(c.state.shadow, op.points);
      c.state.shadow -= removed;
      if (removed) events.push({ code: "shadowRemoved", params: { points: removed } });
      break;
    }
    case "gazeMirror": {
      if (op.face === EYE) {
        // This Shadow cannot be reduced or cancelled by a Shadow Test.
        if (d.totalShadow < d.maxHope) c.state.shadow += 1;
        events.push({ code: "mirrorEye" });
      } else {
        c.state.mirror = op.face === GANDALF ? "rune" : "reroll";
        events.push({ code: op.face === GANDALF ? "mirrorRune" : "mirrorReroll" });
      }
      break;
    }
    case "useMirror":
      if (!c.state.mirror) return { error: "invalid" };
      c.state.mirror = "";
      break;
    case "favourOfTheLady": {
      if (virtueUsesLeft(c, "favour-of-the-lady") === 0) return { error: "noUsesLeft" };
      c.state.virtueUses["favour-of-the-lady"] = (c.state.virtueUses["favour-of-the-lady"] ?? 0) + 1;
      if (d.totalShadow < d.maxHope) c.state.shadow += 1;
      gainHope(usualHope());
      break;
    }
    case "saveFromDying": {
      if (!c.state.dying) return { error: "notDying" };
      // p. 101: back at 1 Endurance; if Wounded, +10 days to mend.
      c.state.dying = false;
      c.state.endurance = Math.max(1, c.state.endurance);
      if (c.state.wounded) {
        c.state.injury = "severe";
        c.state.injuryDays += 10;
      }
      events.push({ code: "savedFromDying" });
      break;
    }
    case "healWound": {
      c.state.wounded = false;
      c.state.injury = "";
      c.state.injuryDays = 0;
      c.state.firstAidUsed = false;
      events.push({ code: "woundHealed" });
      break;
    }
    case "spendRoll": {
      if (op.hope > c.state.hope) return { error: "notEnoughHope" };
      c.state.hope -= op.hope;
      if (op.shadow) {
        const room = Math.max(0, d.maxHope - d.totalShadow);
        c.state.shadow += Math.min(op.shadow, room);
      }
      break;
    }
    case "finishJourney": {
      const remaining = Math.max(0, op.fatigue - op.mountVigour);
      c.state.fatigue += remaining;
      c.state.arrival = { remaining, travelUsed: Boolean(op.hobbit), herbalUsed: false, hobbit: Boolean(op.hobbit) };
      if (op.hobbit) c.state.shireFatigue = (c.state.shireFatigue ?? 0) + remaining;
      events.push({ code: "fatigueGained", params: { points: remaining } });
      break;
    }
    case "arrival": {
      if (op.herbal && !has(c, "herbal-remedies")) return { error: "invalid" };
      const arrival = c.state.arrival;
      if (arrival && (op.herbal ? arrival.herbalUsed : arrival.travelUsed)) return { error: "invalid" };
      const before = c.state.fatigue;
      const recovered = Math.min(before, arrival?.remaining ?? before, op.travelReduction);
      c.state.fatigue -= recovered;
      if (arrival) {
        arrival.remaining -= recovered;
        if (arrival.hobbit) c.state.shireFatigue = Math.max(0, (c.state.shireFatigue ?? 0) - recovered);
        if (op.herbal) arrival.herbalUsed = true;
        else arrival.travelUsed = true;
      }
      events.push({ code: "fatigueRecovered", params: { points: before - c.state.fatigue } });
      break;
    }
    case "huntersResolve": {
      if (!has(c, "a-hunters-resolve") || c.state.wounded || d.miserable || c.state.hope < 1) return { error: "huntersResolveNotNow" };
      c.state.hope -= 1;
      const before = c.state.endurance;
      c.state.endurance = Math.min(d.maxEndurance, c.state.endurance + Math.max(c.attributes.heart, c.valour));
      events.push({ code: "enduranceRecovered", params: { points: c.state.endurance - before } });
      break;
    }
    case "houndTakesBlow": {
      const test = c.state.pending[op.index];
      if (!has(c, "hound-of-mirkwood") || c.state.houndWounded || test?.kind !== "protection") return { error: "invalid" };
      c.state.pending.splice(op.index, 1);
      c.state.houndWounded = true;
      events.push({ code: "houndWounded" });
      break;
    }
    case "houndRecovered":
      c.state.houndWounded = false;
      events.push({ code: "houndReturned" });
      break;
    case "blackShadowDay": {
      if (c.state.blackShadow === 0) return { error: "invalid" };
      // 3 Shadow (Dread) a day, 2 for Dwarves and Elves; reaching maximum Hope is death.
      const points = ["dwarves", "elves"].includes(kinOf(c.cultureId)) ? 2 : 3;
      const gained = Math.min(points, Math.max(0, d.maxHope - d.totalShadow));
      c.state.shadow += gained;
      events.push({ code: "shadowGained", params: { points: gained } });
      c.state.blackShadow -= 1;
      if (d.totalShadow + gained >= d.maxHope) {
        c.state.blackShadow = 0;
        c.state.dying = true;
        events.push({ code: "blackShadowFatal" });
      } else if (c.state.blackShadow === 0) {
        c.state.conditions = c.state.conditions.filter((x) => x !== "unconscious");
        events.push({ code: "blackShadowOvercome" });
      }
      break;
    }
    case "scarHope":
      gainHope(c.state.shadowScars);
      break;
    case "blackShadowCured":
      if (c.state.blackShadow === 0) return { error: "invalid" };
      c.state.blackShadow = 0;
      c.state.conditions = c.state.conditions.filter((x) => x !== "unconscious");
      events.push({ code: "blackShadowOvercome" });
      break;
    case "details": {
      const { age, portrait, ...rest } = op.patch;
      Object.assign(c, rest);
      if (age !== undefined) c.age = age ?? undefined;
      if (portrait !== undefined) c.portrait = portrait ?? undefined;
      if (op.patch.striderMode !== undefined) {
        const features = c.distinctiveFeatures.filter((f) => f !== "strider");
        c.distinctiveFeatures = op.patch.striderMode ? [...features, "strider"] : features;
      }
      break;
    }
    case "addWeapon": {
      const w = content.weapons.find((x) => x.id === op.id);
      if (!w || w.id === "unarmed") return { error: "unknownItem" };
      if (culture && !weaponAllowed(culture, w.id)) return { error: "forbiddenItem" };
      if (c.gear.weapons.includes(w.id)) return { error: "alreadyCarried" };
      if (c.gear.weapons.length >= 12) return { error: "tooManyItems" };
      c.gear.weapons.push(w.id);
      events.push({ code: "gearChanged" });
      break;
    }
    case "removeWeapon": {
      if (!c.gear.weapons.includes(op.id)) return { error: "unknownItem" };
      // p. 79: items upgraded with Rewards enjoy 'plot immunity'.
      if (hasRewards(c, op.id)) return { error: "itemHasReward" };
      c.gear.weapons = c.gear.weapons.filter((w) => w !== op.id);
      events.push({ code: "gearChanged" });
      break;
    }
    case "setArmour":
    case "setShield": {
      const slot = op.type === "setArmour" ? "armour" : "shield";
      const current = slot === "armour" ? c.gear.armour : c.gear.shield;
      if (current === op.id) break;
      if (current && hasRewards(c, slot)) return { error: "itemHasReward" };
      if (op.id) {
        const def = slot === "armour" ? content.armour.find((a) => a.id === op.id && a.kind === "armour") : content.shields.find((s) => s.id === op.id);
        if (!def) return { error: "unknownItem" };
        if (slot === "shield" && culture?.shieldsForbidden.includes(def.id)) return { error: "forbiddenItem" };
        // p. 100: the better armour and shields need a minimum Standard of Living.
        if (def.minStandard && standardRank(d.standardOfLiving) < standardRank(def.minStandard)) return { error: "standardTooLow" };
        if (equippedFamous(c, slot).length) return { error: "slotOccupied" };
      }
      if (slot === "armour") c.gear.armour = op.id;
      else c.gear.shield = op.id;
      events.push({ code: "gearChanged" });
      break;
    }
    case "setHelm": {
      if (c.gear.helm === op.value) break;
      if (!op.value && hasRewards(c, "helm")) return { error: "itemHasReward" };
      if (op.value && equippedFamous(c, "helm").length) return { error: "slotOccupied" };
      c.gear.helm = op.value;
      events.push({ code: "gearChanged" });
      break;
    }
    case "addTreasure": {
      if (op.claimId && c.treasureClaims.includes(op.claimId)) {
        events.push({ code: "treasureAlreadyCollected" });
        break;
      }
      c.treasure += op.points;
      if (op.carried) c.state.carriedTreasure += op.points;
      if (op.claimId) c.treasureClaims = [...c.treasureClaims, op.claimId].slice(-100);
      events.push({ code: "treasureGained", params: { points: op.points } });
      break;
    }
    case "addMagicalItem": {
      const item = structuredClone(op.item);
      if (c.magicalItems.some((i) => i.uid === item.uid)) return { error: "invalidItem" };
      if (c.magicalItems.length >= 20) return { error: "tooManyItems" };
      if (item.kind === "famous") {
        if (validateFamousItem(content, item)) return { error: "invalidItem" };
        // p. 164: only the first quality shows on discovery.
        item.qualities = item.qualities.map((q, i) => ({ ...q, active: i === 0 }));
        item.carried = isCarried(item);
        item.equipped = item.carried && item.equipped && slotFree(c, item);
      }
      c.magicalItems.push(item);
      events.push({ code: "itemFound", params: { name: item.name } });
      if (op.shadow) {
        // p. 159: treasure found on an Eye brings Greed Shadow.
        const room = Math.max(0, d.maxHope - d.totalShadow);
        const gained = Math.min(op.shadow, room);
        c.state.shadow += gained;
        events.push({ code: "shadowGained", params: { points: gained } });
      }
      break;
    }
    case "updateMagicalItem": {
      const item = c.magicalItems.find((i) => i.uid === op.uid);
      if (!item) return { error: "unknownItem" };
      const { name, notes, carried, equipped, blessings, curse } = op.patch;
      if (name !== undefined) item.name = name;
      if (notes !== undefined) item.notes = notes;
      if (curse !== undefined) item.curse = curse;
      if (item.kind === "artefact") {
        if (carried !== undefined) item.carried = carried;
        if (blessings !== undefined) item.blessings = blessings;
      } else {
        if (carried === false && equipped === true) return { error: "invalidItem" };
        item.carried = carried ?? isCarried(item);
        if (!item.carried) item.equipped = false;
        if (equipped !== undefined) {
          if (equipped && !slotFree(c, item)) return { error: "slotOccupied" };
          item.equipped = equipped;
          if (equipped) item.carried = true;
        }
      }
      events.push({ code: "gearChanged" });
      break;
    }
    case "removeMagicalItem": {
      if (!c.magicalItems.some((i) => i.uid === op.uid)) return { error: "unknownItem" };
      c.magicalItems = c.magicalItems.filter((i) => i.uid !== op.uid);
      events.push({ code: "gearChanged" });
      break;
    }
    case "treasury": {
      const item = c.magicalItems.find((i): i is FamousItem => i.kind === "famous" && i.uid === op.uid);
      if (!item) return { error: "unknownItem" };
      const traded = c.rewards.filter((r) => r.target === op.target).length;
      const dormant = item.qualities.filter((q) => !q.active).length;
      if (!traded) return { error: "noRewardsToTrade" };
      if (!dormant) return { error: "nothingDormant" };
      // The rewarded gear stays behind as a cultural treasure.
      c.rewards = c.rewards.filter((r) => r.target !== op.target);
      if (op.target === "armour") c.gear.armour = null;
      else if (op.target === "helm") c.gear.helm = false;
      else if (op.target === "shield") c.gear.shield = null;
      else c.gear.weapons = c.gear.weapons.filter((w) => w !== op.target);
      const count = Math.min(traded, dormant);
      awaken(item, count);
      events.push({ code: "qualitiesAwakened", params: { name: item.name, count } });
      break;
    }
    case "raiseHeir": {
      if (!c.heir.name && !op.name) return { error: "heirNeedsName" };
      const points = Math.min(op.points, HEIR_MAX_RESERVE - c.heir.reserve);
      if (points <= 0) return { error: "heirReserveFull" };
      if (c.treasure < points) return { error: "notEnoughTreasure" };
      if (c.adventurePoints < points) return { error: "notEnoughAdventurePoints" };
      c.treasure -= points;
      c.state.carriedTreasure = Math.min(c.state.carriedTreasure, c.treasure);
      c.adventurePoints -= points;
      c.heir = { name: op.name || c.heir.name, reserve: c.heir.reserve + points };
      events.push({ code: "heirRaised", params: { name: c.heir.name, reserve: c.heir.reserve } });
      if (c.heir.reserve >= HEIR_READY) events.push({ code: "heirReady" });
      break;
    }
    case "healScars": {
      if (c.state.shadowScars === 0) return { error: "noScars" };
      const cost = HEAL_SCARS_COST + (op.elfLand ? c.flaws.length : 0);
      if (c.adventurePoints < cost) return { error: "notEnoughAdventurePoints" };
      c.adventurePoints -= cost;
      c.state.shadowScars -= 1;
      events.push({ code: "scarHealed" });
      break;
    }
    case "recountStory": {
      const i = c.distinctiveFeatures.indexOf(op.from);
      if (i < 0 || op.from === "strider" || !content.distinctiveFeatures.some((f) => f.id === op.from) || c.distinctiveFeatures.includes(op.to) || !content.distinctiveFeatures.some((f) => f.id === op.to)) return { error: "invalidFeature" };
      c.distinctiveFeatures[i] = op.to;
      events.push({ code: "featureChanged" });
      break;
    }
    case "setCombat": {
      if (op.stance !== undefined) c.state.stance = op.stance;
      if (op.conditions !== undefined) c.state.conditions = [...new Set(op.conditions)];
      if (op.attackBonus !== undefined) c.state.attackBonus = op.attackBonus;
      break;
    }
    case "takeHit": {
      const before = c.state.endurance;
      c.state.endurance = Math.max(0, before - op.damage);
      c.state.lastDamage = op.damage;
      c.state.lastHitEndurance = before;
      events.push({ code: "hitTaken", params: { points: before - c.state.endurance } });
      if (op.test && c.state.pending.length < 12) {
        c.state.pending.push(op.test.kind === "protection" ? { ...op.test, weary: d.weary } : op.test);
        events.push({ code: "testQueued" });
      }
      addConditions(c, op.conditions);
      if (c.state.endurance === 0) events.push({ code: "unconscious" });
      break;
    }
    case "queueTest": {
      if (c.state.pending.length >= 12) return { error: "tooManyTests" };
      c.state.pending.push(op.test);
      events.push({ code: "testQueued" });
      break;
    }
    case "resolveTest": {
      const test = c.state.pending[op.index];
      if (!test) return { error: "noSuchTest" };
      c.state.pending.splice(op.index, 1);
      if (test.kind === "protection") {
        if (op.passed) events.push({ code: "protectionPassed" });
        else {
          if (!op.severity) return { error: "invalid" };
          applyWound(c, op.severity, events);
          // p. 150: Orc-poison is a Severe poison.
          if (test.poison) {
            c.state.poison = "severe";
            events.push({ code: "poisoned" });
          }
        }
      } else {
        const points = op.shadow ?? (op.passed ? 0 : test.points);
        const room = Math.max(0, d.maxHope - d.totalShadow);
        c.state.shadow += Math.min(points, room);
        if (points) events.push({ code: "shadowGained", params: { points: Math.min(points, room) } });
        const miserable = deriveStats(content, c).miserable;
        const consequence = test.deadlyVoice && miserable ? op.passed ? "daunted" : "unconscious" : !op.passed ? test.onFail : "";
        if (consequence) {
          addConditions(c, [consequence]);
          events.push({ code: consequence === "daunted" ? "becameDaunted" : "fellUnconscious" });
        }
        if (!op.passed && op.eye && (test.blackBreath || (test.deadlyVoice && miserable))) {
          c.state.blackShadow = 7;
          addConditions(c, ["unconscious"]);
          events.push({ code: "blackShadow" });
        }
      }
      break;
    }
    case "knockback": {
      // p. 99: once per round, halve the Endurance loss of a hit (rounding up) and lose the next main action.
      if (c.state.lastDamage === 0 || c.state.conditions.includes("knocked-back")) return { error: "noKnockback" };
      const restored = knockbackRecovery(c);
      c.state.endurance = Math.min(d.maxEndurance, c.state.endurance + restored);
      c.state.lastDamage = 0;
      delete c.state.lastHitEndurance;
      addConditions(c, ["knocked-back"]);
      events.push({ code: "knockedBack", params: { points: restored } });
      break;
    }
    case "endCombat": {
      c.state.stance = "";
      c.state.conditions = c.state.conditions.filter((x) => x === "unconscious");
      c.state.pending = c.state.pending.filter((t) => t.kind !== "protection");
      c.state.attackBonus = 0;
      c.state.lastDamage = 0;
      delete c.state.lastHitEndurance;
      for (const id of LIMITED_VIRTUE_IDS) if (LIMITED_VIRTUES[id].reset === "combat") delete c.state.virtueUses[id];
      events.push({ code: "combatEnded" });
      // Defiance (errata p. 87): recover HEART or WISDOM Endurance if neither Wounded nor Miserable.
      if (has(c, "defiance") && !c.state.wounded && !d.miserable) {
        const before = c.state.endurance;
        c.state.endurance = Math.min(d.maxEndurance, before + Math.max(c.attributes.heart, c.wisdom));
        if (c.state.endurance > before) events.push({ code: "defiance", params: { points: c.state.endurance - before } });
      }
      break;
    }
    case "useVirtue":
      if (virtueUsesLeft(c, op.id) === 0) return { error: "noUsesLeft" };
      c.state.virtueUses[op.id] = (c.state.virtueUses[op.id] ?? 0) + 1;
      break;
    case "resetVirtue":
      delete c.state.virtueUses[op.id];
      break;
    case "awardPoints":
      c.skillPoints += op.skill;
      c.adventurePoints += op.adventure;
      events.push({ code: "pointsAwarded", params: { skill: op.skill, adventure: op.adventure } });
      break;
    case "injury": {
      if (!injuryLevelFor(c, op.source, op.level)) {
        events.push({ code: "ancientFire" });
        break;
      }
      // p. 134: rune = unscathed, 1-10 = that much Endurance, Eye = knocked out.
      if (op.roll === GANDALF) {
        events.push({ code: "unscathed" });
        if (op.source === "poison") {
          c.state.poison = "";
          events.push({ code: "poisonCured" });
        }
        break;
      }
      const before = c.state.endurance;
      c.state.endurance = op.roll === EYE ? 0 : Math.max(0, before - op.roll);
      events.push({ code: "enduranceLost", params: { points: before - c.state.endurance } });
      if (c.state.endurance === 0) {
        if (INJURY_SOURCES[op.source] === "dying") {
          c.state.dying = true;
          events.push({ code: "dying" });
        } else {
          if (!op.severity) return { error: "invalid" };
          applyWound(c, op.severity, events);
        }
      }
      break;
    }
    case "curePoison": {
      if (!c.state.poison) return { error: "notPoisoned" };
      c.state.poison = "";
      events.push({ code: "poisonCured" });
      break;
    }
    case "gainHope":
      gainHope(op.points);
      break;
    case "addFatigue":
      c.state.fatigue += op.points;
      if (op.points) events.push({ code: "fatigueGained", params: { points: op.points } });
      break;
  }
  if (c.striderMode && !c.fellowship?.open && !context.combat) {
    const gained = Math.max(0, c.state.shadow + c.state.shadowScars - input.state.shadow - input.state.shadowScars);
    c.state.eyeAwareness = Math.min(99, c.state.eyeAwareness + gained);
  }
  const undertaking = op.type === "raiseHeir" ? "raise-heir" : op.type === "healScars" ? op.elfLand ? "speak-no-evil" : "heal-scars" : op.type === "recountStory" ? "recount-story" : op.type === "treasury" ? "visit-treasury" : null;
  if (undertaking) {
    const issue = undertakingIssue(c, undertaking);
    if (issue) return { error: issue };
    const phase = c.fellowship!;
    if (undertaking !== "speak-no-evil" && !phase.undertakings.includes(undertaking)) {
      phase.undertakings.push(undertaking);
    }
    phase.completed.push(undertaking);
  }
  return { character: c, events };
}

export function undertakingIssue(c: Character, undertaking: "raise-heir" | "heal-scars" | "speak-no-evil" | "recount-story" | "visit-treasury") {
  const phase = c.fellowship;
  if (!phase?.open || c.retired || c.succumbed) return "phaseRequired";
  if (!phase.yule && undertaking !== "visit-treasury" && !(undertaking === "speak-no-evil" && phase.elfLand)) return "yuleOnly";
  if (undertaking === "speak-no-evil" && !phase.elfLand) return "phaseRequired";
  if (phase.completed.includes(undertaking)) return "undertakingUsed";
  if (undertaking !== "speak-no-evil" && !phase.undertakings.includes(undertaking) && (phase.campaignId || phase.undertakings.length)) return "undertakingNotChosen";
  return null;
}

function addConditions(c: Character, conditions: Condition[]) {
  c.state.conditions = [...new Set([...c.state.conditions, ...conditions])];
}

type Severity = z.infer<typeof severitySchema>;

/** p. 101: first Wound rolls severity; a second Wound or a Grievous Injury leaves the hero Dying. */
function applyWound(c: Character, severity: Severity, events: { code: string; params?: Record<string, string | number> }[]) {
  if (c.state.wounded || severity.kind === "grievous") {
    // High Destiny (errata p. 82): the first deadly wound leaves the hero Wounded but alive, +1 maximum Hope.
    if (c.virtues.some((v) => v.id === "high-destiny") && !c.highDestinyUsed) {
      c.highDestinyUsed = true;
      if (!c.state.wounded) {
        c.state.wounded = true;
        c.state.injury = "moderate";
        c.state.injuryDays = 0;
      }
      events.push({ code: "highDestiny" });
      return;
    }
    c.state.endurance = 0;
    c.state.dying = true;
    c.state.wounded = true;
    events.push({ code: "dying" });
    return;
  }
  c.state.wounded = true;
  c.state.firstAidUsed = false;
  if (severity.kind === "moderate") {
    c.state.injury = "moderate";
    c.state.injuryDays = 0;
    events.push({ code: "moderateInjury" });
  } else {
    c.state.injury = "severe";
    c.state.injuryDays = severity.days;
    events.push({ code: "severeInjury", params: { days: severity.days } });
  }
}
