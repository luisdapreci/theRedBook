import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, type Character } from "./character";
import type { Creation } from "./creation";
import { EYE, GANDALF, type Rng } from "./dice";
import { buildRoll } from "./rolls";
import {
  applyActivityAction,
  councilDice,
  councilSchema,
  endeavourSchema,
  endeavourTimeLimit,
  coversRole,
  eventConsequences,
  journeyDays,
  journeyEvent,
  journeySchema,
  marchDistance,
  rollEvent,
  type ActivityAction,
  type ActivityData,
  type ActivityKind,
  type PartyHero,
} from "./activities";

const content = getCoreContent();
const base: Creation = {
  name: "Test",
  cultureId: "hobbits",
  attributeSet: 0,
  cultureFavouredSkill: "stealth",
  cultureProficiency: "bows",
  extraProficiency: "swords",
  distinctiveFeatures: ["merry", "rustic"],
  callingId: "warden",
  callingFavouredSkills: ["healing", "insight"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["bow", "short-sword"],
  armour: "leather-corslet",
  helm: true,
  shield: "buckler",
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "close-fitting", target: "armour" },
};
const make = (virtue?: string): Character => {
  const c = createCharacter(content, base);
  if (virtue) c.virtues = [...c.virtues, { id: virtue }];
  return c;
};
const hero = (id: string, c: Character, armourType: string | null = "leather"): PartyHero => ({ id, name: id, character: c, armourType });
/** Raw random values: a Success die face d is (d - 0.5) / 6, a Feat die face f is (f - 0.5) / 12. */
const seq = (...values: number[]): Rng => {
  let i = 0;
  return () => values[i++];
};
const s = (d: number) => (d - 0.5) / 6;
const f = (d: number) => (d - 0.5) / 12;
const act = <K extends ActivityKind>(kind: K, data: ActivityData[K], a: ActivityAction) => {
  const r = applyActivityAction(kind, data, a);
  if ("error" in r) throw new Error(r.error);
  return r;
};

describe("journeys (p. 108-118)", () => {
  it("Marching rolls cover 3 hexes plus 1 per icon, or 2 (1 in Autumn and Winter) on a failure", () => {
    expect(marchDistance(true, 2, "summer")).toBe(5);
    expect(marchDistance(false, 0, "summer")).toBe(2);
    expect(marchDistance(false, 0, "winter")).toBe(1);
  });

  it("maps Feat die results to the Journey Events table", () => {
    expect(journeyEvent(EYE)).toBe("terribleMisfortune");
    expect(journeyEvent(1)).toBe("despair");
    expect(journeyEvent(3)).toBe("illChoices");
    expect(journeyEvent(7)).toBe("mishap");
    expect(journeyEvent(9)).toBe("shortCut");
    expect(journeyEvent(10)).toBe("chanceMeeting");
    expect(journeyEvent(GANDALF)).toBe("joyfulSight");
  });

  it("rolls Favoured in Border Lands and Ill-favoured in Dark Lands; Memory of Ancient Days shifts the region one step (errata)", () => {
    expect(rollEvent("border", undefined, seq(s(1), f(1), f(10)))).toMatchObject({ role: "scout", face: 10, event: "chanceMeeting" });
    expect(rollEvent("dark", undefined, seq(s(3), f(1), f(10)))).toMatchObject({ role: "look-out", face: 1, event: "despair" });
    expect(rollEvent("wild", (role) => role === "hunter", seq(s(6), f(1), f(10)))).toMatchObject({ role: "hunter", face: 10, region: "border" });
    expect(rollEvent("dark", (role) => role === "hunter", seq(s(6), f(1), f(10)))).toMatchObject({ role: "hunter", face: 1, region: "wild" });
    const elf = make("memory-of-ancient-days");
    expect([coversRole(elf, "scout"), coversRole(elf, "hunter")]).toEqual([true, false]);
  });

  it("runs march, event and arrival", () => {
    let j = journeySchema.parse({ hexes: 5 });
    expect(applyActivityAction("journey", j, { type: "eventRoll", passed: true, icons: 0, by: "" })).toEqual({ error: "wrongPhase" });
    let r = act("journey", j, { type: "march", passed: true, icons: 0, by: "" });
    expect(r.events).toEqual(["eventAhead"]);
    j = r.data;
    expect(j).toMatchObject({ position: 3, phase: "event" });
    j = act("journey", j, { type: "setEvent", role: "scout", face: 8, terrain: "road" }).data;
    expect(j.event).toMatchObject({ kind: "shortCut", terrain: "road", result: null });
    j = act("journey", j, { type: "eventRoll", passed: true, icons: 0, by: "a" }).data;
    j = act("journey", j, { type: "eventDone", fatigue: { a: 1 }, days: -1 }).data;
    expect(j).toMatchObject({ phase: "march", event: null, extraDays: -1, fatigue: { a: 1 } });
    expect(j.log).toHaveLength(1);
    r = act("journey", j, { type: "march", passed: true, icons: 1, by: "" });
    expect(r.events).toEqual(["arrived"]);
    expect(r.data).toMatchObject({ position: 5, phase: "arrived" });
  });

  it("a Perilous Area holds the Company for as many events as its Peril rating", () => {
    let j = act("journey", journeySchema.parse({ hexes: 9 }), { type: "enterPeril", events: 2 }).data;
    for (let i = 0; i < 2; i++) {
      expect(j.phase).toBe("event");
      j = act("journey", j, { type: "setEvent", role: "hunter", face: 5, terrain: "normal" }).data;
      j = act("journey", j, { type: "eventRoll", passed: true, icons: 0, by: "a" }).data;
      j = act("journey", j, { type: "eventDone", fatigue: {}, days: 0 }).data;
    }
    expect(j.phase).toBe("march");
  });

  it("requires and preserves a target when the Loremaster records a journey result", () => {
    let journey = journeySchema.parse({ hexes: 9, phase: "event" });
    journey = act("journey", journey, { type: "setEvent", role: "scout", face: EYE, terrain: "normal" }).data;
    expect(applyActivityAction("journey", journey, { type: "eventRoll", passed: false, icons: 0, by: "" })).toEqual({ error: "invalid" });
    expect(applyActivityAction("journey", journey, { type: "eventDone", fatigue: {}, days: 0 })).toEqual({ error: "wrongPhase" });
    journey = act("journey", journey, { type: "eventTarget", targetId: "a" }).data;
    expect(applyActivityAction("journey", journey, { type: "eventRoll", passed: false, icons: 0, by: "other" })).toEqual({ error: "invalid" });
    journey = act("journey", journey, { type: "eventRoll", passed: false, icons: 0, by: "" }).data;
    expect(journey.event).toMatchObject({ targetId: "a", result: { by: "a" } });
    const consequences = eventConsequences(journey, [hero("a", make())], journey.event!.targetId, { type: "wound", severity: { kind: "moderate" } });
    expect(consequences.ops).toContainEqual({ characterId: "a", op: { type: "wound", severity: { kind: "moderate" } } });
    journey = act("journey", journey, { type: "eventDone", fatigue: consequences.fatigue, days: 0 }).data;
    expect(journey.log[0].by).toBe("a");
  });

  it("applies event consequences with Cram and Endurance of the Ranger", () => {
    const party = [hero("a", make()), hero("cram", make("cram")), hero("ranger", { ...make("endurance-of-the-ranger"), gear: { ...make().gear, shield: null, helm: false } })];
    const j = journeySchema.parse({ hexes: 9, phase: "event", event: { role: "scout", kind: "mishap", face: 5, result: { passed: false, icons: 0, by: "a" } } });
    const out = eventConsequences(j, party, "a");
    expect(out.fatigue).toEqual({ a: 3, cram: 1, ranger: 0 });
    expect(out.days).toBe(1);

    const despair = { ...j, event: { ...j.event!, kind: "despair" as const } };
    expect(eventConsequences(despair, party, "a").ops.map((o) => o.op.type)).toEqual(["queueTest", "queueTest", "queueTest"]);

    const joy = { ...j, event: { ...j.event!, kind: "joyfulSight" as const, result: { passed: true, icons: 0, by: "a" } } };
    const joyOut = eventConsequences(joy, party, "a");
    expect(joyOut.ops.every((o) => o.op.type === "gainHope")).toBe(true);
    expect(joyOut.fatigue.a).toBe(0);

    const meeting = { ...j, event: { ...j.event!, kind: "chanceMeeting" as const, result: { passed: true, icons: 0, by: "a" } } };
    expect(eventConsequences(meeting, party, "a").fatigue.a).toBe(0);
  });

  it("counts journey length in days; riding halves it", () => {
    const j = journeySchema.parse({ hexes: 8, extraDays: 1 });
    expect(journeyDays(j)).toBe(9);
    expect(journeyDays({ ...j, mounted: true })).toBe(5);
  });

  it("road and hard terrain add or remove a die", () => {
    const c = make();
    expect(buildRoll(content, c, { kind: "skill", skill: "explore" }, { terrain: 1 }).options.bonusDice).toBe(1);
    expect(buildRoll(content, c, { kind: "skill", skill: "explore" }, { terrain: -1 }).options.penaltyDice).toBe(1);
  });
});

describe("councils (p. 104-108)", () => {
  const council = (patch = {}) => councilSchema.parse({ resistance: 3, ...patch });
  const roll = (passed: boolean, icons = 0): ActivityAction => ({ type: "councilRoll", passed, icons, by: "" });

  it("the introduction sets the time limit: 4 plus icons, or 3 on a failure (errata)", () => {
    let c = act("council", council(), roll(true, 2)).data;
    expect(c.timeLimit).toBe(6);
    expect(act("council", council(), roll(false)).data.timeLimit).toBe(3);
    c = act("council", c, roll(true)).data;
    c = act("council", c, roll(false)).data;
    const r = act("council", c, roll(true, 1));
    expect(r.data.outcome).toBe("success");
    expect(r.events).toEqual(["council_success"]);
  });

  it("fails at the time limit, and a failed introduction turns failure into disaster", () => {
    let c = act("council", council(), roll(true)).data;
    for (const p of [true, false, false, false]) c = act("council", c, roll(p)).data;
    expect(c.outcome).toBe("failure");

    let d = act("council", council(), roll(false)).data;
    for (const p of [true, true, false]) d = act("council", d, roll(p)).data;
    expect(d.outcome).toBe("disaster");
    expect(applyActivityAction("council", d, roll(true))).toEqual({ error: "ended" });
  });

  it("Friendly and Familiar heroes and Dwarf-friends always face a Friendly audience", () => {
    const c = council({ attitude: "reluctant", introduction: { passed: true, icons: 0 } });
    expect(councilDice(council(), make())).toBe(0);
    expect(councilDice(c, make())).toBe(-1);
    expect(councilDice(c, make("friendly-and-familiar"))).toBe(1);
    expect(councilDice({ ...c, dwarves: true }, make("dwarf-friend"))).toBe(1);
    expect(buildRoll(content, make(), { kind: "skill", skill: "courtesy" }, { attitude: -1 }).options.penaltyDice).toBe(1);
  });
});

describe("skill endeavours (p. 131-133)", () => {
  it("sets the time limit by the time available (errata)", () => {
    expect(endeavourTimeLimit("scarce")).toBe(3);
    expect(endeavourTimeLimit("short")).toBe(4);
    expect(endeavourTimeLimit("enough")).toBe(5);
    expect(endeavourTimeLimit("plenty")).toBe(6);
    expect(endeavourTimeLimit("none")).toBeNull();
  });

  it("succeeds on reaching the Resistance and fails when time runs out", () => {
    const roll = (passed: boolean, icons = 0): ActivityAction => ({ type: "endeavourRoll", passed, icons, by: "" });
    let e = endeavourSchema.parse({ resistance: 3, timeLimit: 2 });
    e = act("endeavour", e, roll(true, 1)).data;
    expect(act("endeavour", e, roll(true)).data.outcome).toBe("success");
    expect(act("endeavour", e, roll(false)).data.outcome).toBe("failure");
    expect(act("endeavour", endeavourSchema.parse({ resistance: 3 }), roll(false)).data.outcome).toBe("");
  });
});
