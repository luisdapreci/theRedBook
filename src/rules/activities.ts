import { z } from "zod";
import { cryptoRng, EYE, GANDALF, rollTest, type FeatFace, type Rng } from "./dice";
import type { Character } from "./character";
import type { Operation } from "./operations";
import { ponderFace } from "./fellowship";

// Journeys (p. 108-118), councils (p. 104-108) and skill endeavours (p. 131-133).

export const ACTIVITY_KINDS = ["journey", "council", "endeavour"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export const EVENT_ROLES = ["scout", "look-out", "hunter"] as const;
export type EventRole = (typeof EVENT_ROLES)[number];
export const ROLE_SKILL = { scout: "explore", "look-out": "awareness", hunter: "hunting" } as const;
/** Underground, Hunters are replaced by Delvers, whose Skill is CRAFT (Moria p. 34). */
export const roleSkill = (role: EventRole, underground: boolean) => (underground && role === "hunter" ? "craft" : ROLE_SKILL[role]);

export const MORIA_EVENTS = ["deadlyDark", "longDark", "watchfulEyes", "branchingPaths", "rightWay", "dreadAndWonder"] as const;
export const JOURNEY_EVENTS = ["terribleMisfortune", "despair", "illChoices", "mishap", "shortCut", "chanceMeeting", "joyfulSight", ...MORIA_EVENTS] as const;
export type JourneyEvent = (typeof JOURNEY_EVENTS)[number];
/** Fatigue every hero gains from each event (p. 112; Moria p. 37). */
export const EVENT_FATIGUE: Record<JourneyEvent, number> = {
  terribleMisfortune: 3,
  despair: 2,
  illChoices: 2,
  mishap: 2,
  shortCut: 1,
  chanceMeeting: 1,
  joyfulSight: 0,
  deadlyDark: 3,
  longDark: 2,
  watchfulEyes: 2,
  branchingPaths: 2,
  rightWay: 1,
  dreadAndWonder: 0,
};

/** Moria Journey Events table (Moria p. 37). */
export function moriaEvent(face: FeatFace): JourneyEvent {
  if (face === EYE) return "deadlyDark";
  if (face === GANDALF) return "dreadAndWonder";
  if (face <= 2) return "longDark";
  if (face <= 5) return "watchfulEyes";
  if (face <= 9) return "branchingPaths";
  return "rightWay";
}

/** Event Target table (p. 112): Success die 1-2 Scouts, 3-4 Look-outs, 5-6 Hunters. */
export const eventRole = (successDie: number): EventRole => (successDie <= 2 ? "scout" : successDie <= 4 ? "look-out" : "hunter");

/** Journey Events table (p. 112). */
export function journeyEvent(face: FeatFace): JourneyEvent {
  if (face === EYE) return "terribleMisfortune";
  if (face === GANDALF) return "joyfulSight";
  if (face === 1) return "despair";
  if (face <= 3) return "illChoices";
  if (face <= 7) return "mishap";
  if (face <= 9) return "shortCut";
  return "chanceMeeting";
}

export const REGIONS = ["border", "wild", "dark"] as const;
export type Region = (typeof REGIONS)[number];

/**
 * Border Lands roll Favoured, Dark Lands Ill-favoured (p. 113). Memory of Ancient Days (errata p. 85) shifts the
 * region one step safer (Wild as Border, Dark as Wild) when an Elf with the Virtue faces the event.
 */
export function rollEvent(
  region: Region,
  memoryOfAncientDays: (role: EventRole) => boolean = () => false,
  rng: Rng = cryptoRng,
  pondered: boolean | number = false,
  underground = false,
): { role: EventRole; face: FeatFace; event: JourneyEvent; targetDie: number; region: Region } {
  const targetDie = Math.floor(rng() * 6) + 1;
  const role = eventRole(targetDie);
  const effective = memoryOfAncientDays(role) ? (region === "dark" ? "wild" : "border") : region;
  const rolled = rollTest({ rating: 0, favoured: effective === "border", illFavoured: effective === "dark" }, rng).featKept!;
  const face = ponderFace(rolled, Number(pondered));
  return { role, face, event: underground ? moriaEvent(face) : journeyEvent(face), targetDie, region: effective };
}

/**
 * Marching test (p. 110): success 3 hexes + 1 per icon; failure 2 hexes (1 in Autumn or Winter). Underground
 * (Moria p. 36, 2 miles a hex): success 6 miles + 2 per icon, failure 2 miles.
 */
export const marchDistance = (passed: boolean, icons: number, season: string, underground = false) =>
  passed ? 3 + icons : underground || season === "autumn" || season === "winter" ? 1 : 2;

const name = z.string().trim().max(80).default("");
const rollRecord = z.object({ passed: z.boolean(), icons: z.number().int().min(0).max(20), by: z.string().max(60).default("") });

export const journeySchema = z.object({
  instanceId: z.uuid().optional(),
  from: name,
  to: name,
  hexes: z.number().int().min(1).max(99),
  position: z.number().int().min(0).max(99).default(0),
  season: z.enum(["spring", "summer", "autumn", "winter"]).default("spring"),
  region: z.enum(REGIONS).default("wild"),
  forced: z.boolean().default(false),
  mounted: z.boolean().default(false),
  /** Underground in Moria (Moria p. 34-37): the Upper levels, or the Deeps and Mines where TRAVEL loses (1d). */
  moria: z.enum(["", "upper", "deep"]).default(""),
  /** Days added by Mishaps, removed by Short Cuts. */
  extraDays: z.number().int().min(-99).max(99).default(0),
  /** Fatigue gained so far, per character id; applied at the end of the journey (p. 111). */
  fatigue: z.record(z.string(), z.number().int().min(0).max(99)).default({}),
  phase: z.enum(["march", "event", "arrived"]).default("march"),
  /** Events still to face inside a Perilous Area (p. 111). */
  peril: z.number().int().min(0).max(9).default(0),
  event: z
    .object({
      role: z.enum(EVENT_ROLES),
      kind: z.enum(JOURNEY_EVENTS),
      targetId: z.string().max(60).default(""),
      face: z.number().int().min(1).max(12),
      terrain: z.enum(["normal", "road", "hard"]).default("normal"),
      result: rollRecord.nullable().default(null),
    })
    .nullable()
    .default(null),
  log: z
    .array(z.object({ position: z.number().int(), kind: z.enum(JOURNEY_EVENTS), passed: z.boolean().nullable(), by: z.string().max(60).default("") }))
    .max(40)
    .default([]),
});
export type Journey = z.infer<typeof journeySchema>;

export const councilSchema = z.object({
  instanceId: z.uuid().optional(),
  goal: name,
  resistance: z.union([z.literal(3), z.literal(6), z.literal(9)]),
  attitude: z.enum(["reluctant", "open", "friendly"]).default("open"),
  /** The audience are Dwarves (Dwarf-friend). */
  dwarves: z.boolean().default(false),
  /** Friendly and Familiar heroes in the Company each add 1 attempt. */
  extraTime: z.number().int().min(0).max(6).default(0),
  introduction: rollRecord.nullable().default(null),
  timeLimit: z.number().int().min(0).max(30).default(0),
  attempts: z.number().int().min(0).max(30).default(0),
  successes: z.number().int().min(0).max(60).default(0),
  outcome: z.enum(["", "success", "failure", "disaster"]).default(""),
});
export type Council = z.infer<typeof councilSchema>;

export const endeavourSchema = z.object({
  instanceId: z.uuid().optional(),
  goal: name,
  resistance: z.union([z.literal(3), z.literal(6), z.literal(9)]),
  /** null = no time limit. */
  timeLimit: z.number().int().min(1).max(30).nullable().default(null),
  attempts: z.number().int().min(0).max(60).default(0),
  successes: z.number().int().min(0).max(60).default(0),
  risk: z.enum(["standard", "hazardous", "foolish"]).default("standard"),
  outcome: z.enum(["", "success", "failure"]).default(""),
});
export type Endeavour = z.infer<typeof endeavourSchema>;

export const activityDataSchema = { journey: journeySchema, council: councilSchema, endeavour: endeavourSchema } as const;
export type ActivityData = { journey: Journey; council: Council; endeavour: Endeavour };

export const activityActionSchema = z.discriminatedUnion("type", [
  // Any member: roll results.
  z.object({ type: z.literal("march"), passed: z.boolean(), icons: z.number().int().min(0).max(20), by: z.string().max(60).default("") }),
  z.object({ type: z.literal("eventRoll"), passed: z.boolean(), icons: z.number().int().min(0).max(20), by: z.string().max(60).default("") }),
  z.object({ type: z.literal("councilRoll"), passed: z.boolean(), icons: z.number().int().min(0).max(20), by: z.string().max(60).default("") }),
  z.object({ type: z.literal("endeavourRoll"), passed: z.boolean(), icons: z.number().int().min(0).max(20), by: z.string().max(60).default("") }),
  // Loremaster.
  z.object({ type: z.literal("setEvent"), role: z.enum(EVENT_ROLES), face: z.number().int().min(1).max(12), terrain: z.enum(["normal", "road", "hard"]) }),
  z.object({ type: z.literal("eventTarget"), targetId: z.string().min(1).max(60) }),
  z.object({ type: z.literal("eventDone"), fatigue: z.record(z.string(), z.number().int().min(0).max(9)), days: z.number().int().min(-1).max(1) }),
  z.object({ type: z.literal("enterPeril"), events: z.number().int().min(1).max(9) }),
  z.object({ type: z.literal("journeySettings"), patch: journeySchema.pick({ region: true, season: true, forced: true, mounted: true, hexes: true, moria: true }).partial() }),
  z.object({ type: z.literal("councilSettings"), patch: councilSchema.pick({ attitude: true, dwarves: true, extraTime: true, resistance: true }).partial() }),
  z.object({ type: z.literal("adjust"), successes: z.number().int().min(-5).max(5), attempts: z.number().int().min(-5).max(5) }),
]);
export type ActivityAction = z.infer<typeof activityActionSchema>;
export const LM_ACTIVITY_ACTIONS = new Set(["setEvent", "eventTarget", "eventDone", "enterPeril", "journeySettings", "councilSettings", "adjust"]);

type Out<K extends ActivityKind> = { data: ActivityData[K]; events: string[] } | { error: string };

/** Council end conditions (p. 108). */
function settleCouncil(c: Council) {
  if (c.successes >= c.resistance) c.outcome = "success";
  else if (c.introduction && c.attempts >= c.timeLimit) c.outcome = c.successes === 0 || !c.introduction.passed ? "disaster" : "failure";
}

export function applyActivityAction<K extends ActivityKind>(kind: K, input: ActivityData[K], action: ActivityAction): Out<K> {
  const events: string[] = [];
  if (kind === "journey") {
    const j = structuredClone(input as Journey);
    switch (action.type) {
      case "march": {
        if (j.phase !== "march") return { error: "wrongPhase" };
        const distance = marchDistance(action.passed, action.icons, j.season, j.moria !== "");
        if (j.position + distance >= j.hexes) {
          j.position = j.hexes;
          j.phase = "arrived";
          events.push("arrived");
        } else {
          j.position += distance;
          j.phase = "event";
          events.push("eventAhead");
        }
        break;
      }
      case "setEvent":
        if (j.phase !== "event") return { error: "wrongPhase" };
        j.event = { role: action.role, kind: j.moria ? moriaEvent(action.face) : journeyEvent(action.face), face: action.face, terrain: action.terrain, result: null, targetId: "" };
        break;
      case "eventTarget":
        if (!j.event || j.phase !== "event") return { error: "wrongPhase" };
        if (j.event.result?.by && j.event.result.by !== action.targetId) return { error: "invalid" };
        j.event.targetId = action.targetId;
        break;
      case "eventRoll":
        if (!j.event || j.event.result || j.phase !== "event") return { error: "wrongPhase" };
        if (!action.by && !j.event.targetId) return { error: "invalid" };
        if (action.by && j.event.targetId && action.by !== j.event.targetId) return { error: "invalid" };
        j.event.targetId ||= action.by;
        j.event.result = { passed: action.passed, icons: action.icons, by: action.by || j.event.targetId };
        break;
      case "eventDone": {
        if (!j.event?.result || j.phase !== "event") return { error: "wrongPhase" };
        if (!j.event.targetId && !j.event.result.by) return { error: "invalid" };
        for (const [id, n] of Object.entries(action.fatigue)) j.fatigue[id] = (j.fatigue[id] ?? 0) + n;
        j.extraDays += action.days;
        j.log = [...j.log, { position: j.position, kind: j.event.kind, passed: j.event.result.passed, by: j.event.targetId || j.event.result.by }].slice(-40);
        j.event = null;
        if (j.peril > 0) j.peril -= 1;
        j.phase = j.peril > 0 ? "event" : "march";
        break;
      }
      case "enterPeril":
        j.peril = action.events;
        j.phase = "event";
        break;
      case "journeySettings":
        Object.assign(j, action.patch);
        break;
      default:
        return { error: "invalid" };
    }
    return { data: j as ActivityData[K], events };
  }
  if (kind === "council") {
    const c = structuredClone(input as Council);
    switch (action.type) {
      case "councilRoll":
        if (c.outcome) return { error: "ended" };
        if (!c.introduction) {
          // Introduction (errata p. 106): time limit 3 on a failure, 4 + icons on a success.
          c.introduction = { passed: action.passed, icons: action.icons, by: action.by };
          c.timeLimit = (action.passed ? 4 + action.icons : 3) + c.extraTime;
          events.push("introduced");
        } else {
          c.attempts += 1;
          // Each Success icon counts as an extra success (p. 106).
          if (action.passed) c.successes += 1 + action.icons;
        }
        settleCouncil(c);
        if (c.outcome) events.push(`council_${c.outcome}`);
        break;
      case "councilSettings":
        Object.assign(c, action.patch);
        break;
      case "adjust":
        c.successes = Math.max(0, c.successes + action.successes);
        c.attempts = Math.max(0, c.attempts + action.attempts);
        c.outcome = "";
        settleCouncil(c);
        break;
      default:
        return { error: "invalid" };
    }
    return { data: c as ActivityData[K], events };
  }
  const e = structuredClone(input as Endeavour);
  switch (action.type) {
    case "endeavourRoll":
      if (e.outcome) return { error: "ended" };
      e.attempts += 1;
      if (action.passed) e.successes += 1 + action.icons;
      if (e.successes >= e.resistance) e.outcome = "success";
      else if (e.timeLimit !== null && e.attempts >= e.timeLimit) e.outcome = "failure";
      if (e.outcome) events.push(`endeavour_${e.outcome}`);
      break;
    case "adjust":
      e.successes = Math.max(0, e.successes + action.successes);
      e.attempts = Math.max(0, e.attempts + action.attempts);
      e.outcome = e.successes >= e.resistance ? "success" : e.timeLimit !== null && e.attempts >= e.timeLimit ? "failure" : "";
      break;
    default:
      return { error: "invalid" };
  }
  return { data: e as ActivityData[K], events };
}

export const ENDEAVOUR_TIMES = ["none", "scarce", "short", "enough", "plenty"] as const;
export type EndeavourTime = (typeof ENDEAVOUR_TIMES)[number];

/** Time limit for an endeavour (errata p. 132): not enough time 3, short 4, enough 5, plenty 6. */
export const endeavourTimeLimit = (time: EndeavourTime) => ({ none: null, scarce: 3, short: 4, enough: 5, plenty: 6 })[time];

/** Attitude dice for a council roll (p. 106); Friendly and Familiar and Dwarf-friend make the audience Friendly. */
export function councilDice(c: Council, hero: Pick<Character, "virtues">): number {
  if (!c.introduction) return 0;
  const has = (id: string) => hero.virtues.some((v) => v.id === id);
  if (has("friendly-and-familiar") || (c.dwarves && has("dwarf-friend"))) return 1;
  return c.attitude === "friendly" ? 1 : c.attitude === "reluctant" ? -1 : 0;
}

/** Endurance of the Ranger (errata p. 88): Leather armour without a helm, or no armour, and no shield: no journey Fatigue. */
export function rangerExempt(c: Character, armourType: string | null): boolean {
  return c.virtues.some((v) => v.id === "endurance-of-the-ranger") && !c.gear.shield && !c.gear.helm && (armourType === null || armourType === "leather");
}

/** Heroes who may face an event for a role: Memory of Ancient Days also covers Scout (errata p. 85), Natural Watchfulness Look-out. */
export const coversRole = (c: Pick<Character, "journeyRole" | "virtues">, role: EventRole) =>
  c.journeyRole === role ||
  (role === "scout" && c.virtues.some((v) => v.id === "memory-of-ancient-days")) ||
  (role === "look-out" && c.virtues.some((v) => v.id === "natural-watchfulness"));

export type PartyHero = { id: string; name: string; character: Character; armourType: string | null };

/**
 * Consequences of a resolved journey event (p. 112): Fatigue for everyone (Cram −1, Endurance of the Ranger none),
 * plus effects on the target or the whole Company, returned as hero operations for the Loremaster to apply.
 */
export function eventConsequences(j: Journey, party: PartyHero[], targetId: string | null, severity?: Operation & { type: "wound" }) {
  const event = j.event!;
  const passed = event.result?.passed ?? false;
  const ops: { characterId: string; op: Operation }[] = [];
  let days = 0;
  /** Eye Awareness the Loremaster should add (Moria p. 37). */
  let eye = 0;
  let base = EVENT_FATIGUE[event.kind];
  if (event.kind === "chanceMeeting" && passed) base = 0;
  const fatigue: Record<string, number> = {};
  for (const h of party) {
    // Cram (p. 81), Lembas (Realms p. 129) and Twice-baked Honey-cakes (Peoples of Wilderland p. 4): 1 less Fatigue each.
    const less = ["cram", "lembas", "twice-baked-honey-cakes"].filter((id) => h.character.virtues.some((v) => v.id === id)).length;
    fatigue[h.id] = rangerExempt(h.character, h.armourType) ? 0 : Math.max(0, base - less);
  }
  const shadow = (characterId: string, points: number) =>
    ops.push({ characterId, op: { type: "queueTest", test: { kind: "shadow", source: "dread", points, onFail: "", from: "" } } });
  if (!passed) {
    if ((event.kind === "terribleMisfortune" || event.kind === "deadlyDark") && targetId && severity) ops.push({ characterId: targetId, op: severity });
    if (event.kind === "despair") for (const h of party) shadow(h.id, 1);
    if (event.kind === "longDark") for (const h of party) shadow(h.id, 2);
    if ((event.kind === "illChoices" || event.kind === "watchfulEyes" || event.kind === "dreadAndWonder") && targetId) shadow(targetId, 1);
    if (event.kind === "deadlyDark" || event.kind === "watchfulEyes") eye = 1;
    if (event.kind === "mishap" || event.kind === "branchingPaths") {
      days = 1;
      if (targetId && fatigue[targetId] !== undefined) fatigue[targetId] += 1;
    }
  } else {
    if (event.kind === "shortCut" || event.kind === "rightWay") days = -1;
    if (event.kind === "joyfulSight" || event.kind === "dreadAndWonder") for (const h of party) ops.push({ characterId: h.id, op: { type: "gainHope", points: 1 } });
  }
  return { fatigue, days, ops, eye };
}

/**
 * Journey length in days (p. 111): one per hex plus extra days; riding halves it, a forced march counts one day per
 * two hexes. Underground (Moria p. 37): miles / 10, or / 20 on a forced march, with 2 miles to a hex.
 */
export function journeyDays(j: Journey, hardHexes = 0): number {
  if (j.moria) return Math.max(1, Math.ceil(((j.hexes + hardHexes) * 2) / (j.forced ? 20 : 10)) + j.extraDays);
  let days = j.hexes + hardHexes + j.extraDays;
  if (j.mounted || j.forced) days = Math.ceil(days / 2);
  return Math.max(1, days);
}
