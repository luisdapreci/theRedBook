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
  finalJourneyFatigue,
  rangerExempt,
  prepareJourney,
  hobbitEventCount,
  journeySkill,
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
import { applyOperation } from "./operations";
import { famousItemSchema } from "./treasure";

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
  it("resolves two long Hobbit Walk events with seasonal Fatigue and individual TRAVEL rolls", () => {
    const prepared = prepareJourney(journeySchema.parse({ mode: "hobbit", hexes: 3, miles: 50, season: "winter" }), [{ id: "a", character: make() }, { id: "b", character: make() }]);
    if ("error" in prepared) throw new Error(prepared.error);
    let journey: ActivityData["journey"] = prepared.journey;
    expect(hobbitEventCount(journey)).toBe(2);
    for (let step = 0; step < 2; step++) {
      journey = act("journey", journey, { type: "setEvent", role: "scout", face: 5, terrain: "normal" }).data;
      journey = act("journey", journey, { type: "eventRoll", by: "a", passed: true, icons: 1 }).data;
      expect(journey.event?.result).toBeNull();
      journey = act("journey", journey, { type: "eventRoll", by: "b", passed: false, icons: 0 }).data;
      const consequences = eventConsequences(journey, [hero("a", make()), hero("b", make())], null);
      expect(consequences.fatigue).toEqual({ a: 1, b: 3 });
      journey = act("journey", journey, { type: "eventDone", fatigue: consequences.fatigue, days: 0 }).data;
    }
    expect(journey.phase).toBe("arrived");
    expect(journey.fatigue).toEqual({ a: 2, b: 6 });
    expect(hobbitEventCount(journeySchema.parse({ mode: "hobbit", hexes: 3, miles: 49 }))).toBe(1);
  });

  it("uses Strider event skills without rolling a target and applies two Shadow for Despair", () => {
    const prepared = prepareJourney(journeySchema.parse({ mode: "strider", hexes: 6 }), [{ id: "solo", character: make() }]);
    if ("error" in prepared) throw new Error(prepared.error);
    const started = act("journey", prepared.journey, { type: "march", by: "solo", passed: true, icons: 0 }).data;
    const selected = applyActivityAction("journey", started, { type: "setEvent", role: "scout", face: 1, terrain: "normal", detail: 4 }, content.strider.journeyEvents);
    if ("error" in selected) throw new Error(selected.error);
    expect(journeySkill(selected.data)).toBe("hunting");
    expect(selected.data.event?.targetId).toBe("solo");
    const failed = act("journey", selected.data, { type: "eventRoll", by: "solo", passed: false, icons: 0 }).data;
    expect(eventConsequences(failed, [hero("solo", make())], "solo").ops[0].op).toMatchObject({ type: "queueTest", test: { points: 2 } });
    expect(rollEvent("wild", undefined, seq(f(1)), false, false, true).targetDie).toBe(0);
    expect(prepareJourney(journeySchema.parse({ mode: "strider", hexes: 6 }), [{ id: "a", character: make() }, { id: "b", character: make() }])).toHaveProperty("error", "invalid");
  });

  it("lets Hobbit Walk Fatigue recover at an ordinary Prolonged Rest, without a second arrival TRAVEL", () => {
    const finished = applyOperation(content, make(), { type: "finishJourney", fatigue: 3, mountVigour: 0, hobbit: true });
    if ("error" in finished) throw new Error(finished.error);
    expect(applyOperation(content, finished.character, { type: "arrival", travelReduction: 2 })).toHaveProperty("error", "invalid");
    const rested = applyOperation(content, finished.character, { type: "prolongedRest", safe: false });
    expect(rested).toMatchObject({ character: { state: { fatigue: 2, shireFatigue: 2 } } });
  });

  it("checks famous shields for Ranger exemption and exempts forced-march Fatigue", () => {
    const ranger = make("endurance-of-the-ranger");
    ranger.gear.helm = false;
    ranger.gear.shield = null;
    const journey = journeySchema.parse({ hexes: 8, forced: true, fatigue: { ranger: 3 } });
    expect(finalJourneyFatigue(journey, hero("ranger", ranger))).toBe(0);
    ranger.magicalItems.push(famousItemSchema.parse({ uid: "testshield", kind: "famous", name: "Shield", slot: "shield", baseId: "shield", craftsmanship: "dwarven", qualities: [{ id: "superior-reinforced", active: true }] }));
    expect(rangerExempt(ranger, "leather")).toBe(false);
    ranger.magicalItems[0] = { ...ranger.magicalItems[0], carried: true, equipped: false } as typeof ranger.magicalItems[number];
    expect(rangerExempt(ranger, "leather")).toBe(false);
    expect(finalJourneyFatigue(journey, hero("ranger", ranger))).toBe(7);
  });

  it("applies explicit mount Vigour once and does not remove older Fatigue on arrival", () => {
    const character = make();
    character.state.fatigue = 5;
    const finished = applyOperation(content, character, { type: "finishJourney", fatigue: 4, mountVigour: 2 });
    if ("error" in finished) throw new Error(finished.error);
    expect(finished.character.state.fatigue).toBe(7);
    const arrival = applyOperation(content, finished.character, { type: "arrival", travelReduction: 3 });
    if ("error" in arrival) throw new Error(arrival.error);
    expect(arrival.character.state.fatigue).toBe(5);
    expect(applyOperation(content, arrival.character, { type: "arrival", travelReduction: 3 })).toHaveProperty("error", "invalid");
    expect(applyOperation(content, character, { type: "arrival", travelReduction: 1 })).toMatchObject({ character: { state: { fatigue: 4 } } });
  });

  it("keeps arrival and Hobbit recovery budgets in step with rests and herbal recovery", () => {
    const character = make("herbal-remedies");
    character.state.fatigue = 5;
    const finished = applyOperation(content, character, { type: "finishJourney", fatigue: 1, mountVigour: 0 });
    if ("error" in finished) throw new Error(finished.error);
    const rested = applyOperation(content, finished.character, { type: "prolongedRest", safe: true });
    if ("error" in rested) throw new Error(rested.error);
    expect(applyOperation(content, rested.character, { type: "arrival", travelReduction: 3 })).toMatchObject({ character: { state: { fatigue: 5 } } });
    const walked = applyOperation(content, character, { type: "finishJourney", fatigue: 3, mountVigour: 0, hobbit: true });
    if ("error" in walked) throw new Error(walked.error);
    const herbal = applyOperation(content, walked.character, { type: "arrival", herbal: true, travelReduction: 3 });
    if ("error" in herbal) throw new Error(herbal.error);
    expect(applyOperation(content, herbal.character, { type: "prolongedRest", safe: false })).toMatchObject({ character: { state: { fatigue: 5, shireFatigue: 0 } } });
  });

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

  it("uses stored hard-terrain distance and rejects more hard hexes than the route contains", () => {
    const journey = journeySchema.parse({ hexes: 8, hardHexes: 3 });
    expect(journeyDays(journey)).toBe(11);
    expect(journeyDays({ ...journey, mounted: true })).toBe(6);
    expect(journeyDays({ ...journey, forced: true })).toBe(6);
    expect(applyActivityAction("journey", journey, { type: "journeySettings", patch: { hardHexes: 9 } })).toEqual({ error: "invalid" });
    expect(journeyDays(journeySchema.parse({ hexes: 8 }))).toBe(8);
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
