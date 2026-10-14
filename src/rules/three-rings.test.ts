import { describe, expect, it } from "vitest";
import { getCoreContent, getLore, getTables } from "@/content";
import { createCharacter, type Character } from "./character";
import { usefulItemAllowance, validateCreation, type Creation } from "./creation";
import { EYE, GANDALF, rollTest, type Rng } from "./dice";
import { buildRoll } from "./rolls";
import { applyOperation, type Operation } from "./operations";
import { availableVirtues } from "./advancement";
import { phaseEffects } from "./fellowship";
import { applyEncounterAction, encounterSchema, thickHideDice, type Encounter } from "./combat";

// Realms of the Three Rings: Elves of Lórien, Galadriel, Elf-lands and adversaries.
const content = getCoreContent();

const lorien: Creation = {
  name: "Hallas",
  cultureId: "lorien",
  attributeSet: 0, // STR 5 HEART 2 WITS 7
  cultureFavouredSkill: "song",
  cultureProficiency: "bows",
  extraProficiency: "spears",
  distinctiveFeatures: ["swift", "wary"],
  callingId: "scholar",
  callingFavouredSkills: ["lore", "riddle"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["great-bow"],
  armour: null,
  helm: false,
  shield: null,
  usefulItems: [
    { name: "Elven rope", skill: "athletics" },
    { name: "Grey cloak", skill: "stealth" },
  ],
  virtue: { id: "confidence" },
  reward: { id: "keen", target: "great-bow" },
};

const make = (patch: Partial<Creation> = {}) => createCharacter(content, { ...lorien, ...patch });
const withVirtue = (c: Character, id: string): Character => ({ ...c, virtues: [...c.virtues, { id }] as Character["virtues"] });
const op = (c: Character, o: Operation) => {
  const r = applyOperation(content, c, o);
  if ("error" in r) throw new Error(r.error);
  return r;
};
const fixed = (feat: number[], success: number[] = []): Rng => {
  const values = [...feat.map((f) => (f - 0.5) / 12), ...success.map((s) => (s - 0.5) / 6)];
  let i = 0;
  return () => values[i++];
};
const adversary = (id: string) => content.adversaries.find((a) => a.id === id)!;

describe("Elves of Lórien", () => {
  it("loads the culture, Galadriel, adversaries, tables and lore", () => {
    const culture = content.cultures.find((c) => c.id === "lorien")!;
    expect(culture.source).toMatchObject({ book: "three-rings", page: 127, documentId: "realms-of-the-three-rings", pageKind: "printed", pdfPage: 131 });
    expect(content.patrons.find((p) => p.id === "galadriel")?.advantage).toBe("meetMirror");
    expect(content.adversaries.filter((a) => a.source.book === "three-rings")).toHaveLength(13);
    expect(getTables().rolls.some((t) => t.id === "elf-minstrel-songs")).toBe(true);
    expect(getLore().find((l) => l.id === "miruvor")?.source.book).toBe("three-rings");
  });

  it("Tree-people: one more useful item at creation", () => {
    const culture = content.cultures.find((c) => c.id === "lorien")!;
    expect(usefulItemAllowance(culture, 1)).toBe(2);
    expect(validateCreation(content, lorien)).toEqual([]);
    const tooMany = { ...lorien, usefulItems: [...lorien.usefulItems, { name: "Lamp", skill: "explore" as const }] };
    expect(validateCreation(content, tooMany).map((i) => i.field)).toContain("usefulItems");
  });

  it("Tree-people: a Magical success in a forest or with a useful item's Skill", () => {
    const c = make();
    expect(buildRoll(content, c, { kind: "skill", skill: "stealth" }, { magical: true }).magicalSource).toBe("treePeople");
    expect(buildRoll(content, c, { kind: "skill", skill: "scan" }, { magical: true }).magicalSource).toBeUndefined();
    expect(buildRoll(content, c, { kind: "skill", skill: "scan" }, { magical: true, inForest: true }).options.magical).toBe(true);
  });

  it("chooses Elf Virtues minus the excluded ones, plus the Lórien Virtues", () => {
    const ids = availableVirtues(content, make(), 2).map((v) => v.id);
    expect(ids).toEqual(expect.arrayContaining(["shots-in-the-dark", "lembas", "favour-of-the-lady", "bow-of-the-galadhrim"]));
    expect(ids).not.toContain("elbereth-gilthoniel");
    expect(ids).not.toContain("gleam-of-wrath");
    expect(ids).not.toContain("memory-of-ancient-days");
    expect(ids.some((id) => content.virtues.find((v) => v.id === id)?.culture === "high-elves")).toBe(false);
  });

  it("Shots in the Dark: combat rolls are Inspired in a forest or at night", () => {
    const c = withVirtue(make(), "shots-in-the-dark");
    const attack = { kind: "attack" as const, weaponId: "great-bow", parry: 0 };
    expect(buildRoll(content, c, attack, { atNight: true }).options.inspired).toBe(true);
    expect(buildRoll(content, c, attack, {}).options.inspired).toBeFalsy();
    expect(buildRoll(content, c, { kind: "skill", skill: "scan", task: "prepareShot" }, { inForest: true }).options.inspired).toBe(true);
    expect(buildRoll(content, c, { kind: "skill", skill: "scan" }, { inForest: true }).options.inspired).toBeFalsy();
  });

  it("Bow of the Galadhrim: (1d) and a Magical success on Prepare Shot with a Great Bow", () => {
    const c = withVirtue(make({ usefulItems: [] }), "bow-of-the-galadhrim");
    const r = buildRoll(content, c, { kind: "skill", skill: "scan", task: "prepareShot" }, { magical: true });
    expect(r.options.bonusDice).toBe(1);
    expect(r.magicalSource).toBe("bowOfTheGaladhrim");
    const noBow = { ...c, gear: { ...c.gear, weapons: ["spear"] } };
    expect(buildRoll(content, noBow, { kind: "skill", skill: "scan", task: "prepareShot" }).options.bonusDice ?? 0).toBe(0);
  });

  it("Lembas: 2 Fatigue per Prolonged Rest, anywhere", () => {
    const c = make();
    const tired = { ...c, state: { ...c.state, fatigue: 4 } };
    expect(op(tired, { type: "prolongedRest", safe: false, lembas: true }).character.state.fatigue).toBe(2);
    expect(op(tired, { type: "prolongedRest", safe: false }).character.state.fatigue).toBe(4);
  });

  it("Living Memories: a Fellowship Phase in Lórien adds Hope for each earlier visit; Favour of the Lady doubles HEART", () => {
    const c = { ...make(), state: { ...make().state, hope: 0 } };
    const once = op(c, { type: "fellowshipPhase", shadowRemoved: 0, yule: false, elfLand: "lorien" }).character;
    expect(once.state.hope).toBe(2);
    expect(once.lorienVisits).toBe(1);
    const closed = op(once, { type: "endFellowshipPhase", phaseId: once.fellowship!.id }).character;
    const twice = op({ ...closed, state: { ...closed.state, hope: 0 } }, { type: "fellowshipPhase", shadowRemoved: 0, yule: false, elfLand: "lorien" }).character;
    expect(twice.state.hope).toBe(3);
    const closedAgain = op(twice, { type: "endFellowshipPhase", phaseId: twice.fellowship!.id }).character;
    const favoured = withVirtue({ ...closedAgain, state: { ...closedAgain.state, hope: 0 } }, "favour-of-the-lady");
    expect(op(favoured, { type: "fellowshipPhase", shadowRemoved: 0, yule: false, elfLand: "lorien" }).character.state.hope).toBe(2 * 2 + 2);
    expect(op(favoured, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character.state.hope).toBe(2);
  });

  it("Favour of the Lady: once per Fellowship Phase, 1 Shadow to recover the usual Hope again", () => {
    const c = withVirtue({ ...make(), state: { ...make().state, hope: 0 } }, "favour-of-the-lady");
    const after = op(c, { type: "favourOfTheLady" }).character;
    expect(after.state).toMatchObject({ shadow: 1, hope: 2 });
    expect(applyOperation(content, after, { type: "favourOfTheLady" })).toEqual({ error: "noUsesLeft" });
    const reset = op(after, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character;
    expect("error" in applyOperation(content, reset, { type: "favourOfTheLady" })).toBe(false);
  });
});

describe("Galadriel and the Elf-lands", () => {
  it("the Mirror: an Eye brings unresisted Shadow, the rune an automatic Gandalf rune, a number a reroll", () => {
    const c = make();
    expect(op(c, { type: "gazeMirror", face: EYE }).character.state).toMatchObject({ shadow: 1, mirror: "" });
    expect(op(c, { type: "gazeMirror", face: 6 }).character.state.mirror).toBe("reroll");
    const seer = op(c, { type: "gazeMirror", face: GANDALF }).character;
    expect(seer.state.mirror).toBe("rune");
    const r = buildRoll(content, seer, { kind: "skill", skill: "riddle" }, { mirrorRune: true });
    expect(r.options.forceFeat).toBe(GANDALF);
    expect(rollTest({ ...r.options, tn: 30 }, fixed([1], [1, 1])).passed).toBe(true);
    expect(buildRoll(content, c, { kind: "skill", skill: "riddle" }, { mirrorRune: true }).options.forceFeat).toBeUndefined();
    expect(op(seer, { type: "useMirror" }).character.state.mirror).toBe("");
    expect(op(seer, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character.state.mirror).toBe("");
  });

  it("Speak No Evil: healing a Scar in an Elf-land costs 5 plus 1 per Flaw", () => {
    const c = op({ ...make(), adventurePoints: 6, flaws: ["arrogant", "spiteful"], state: { ...make().state, shadowScars: 1 } }, { type: "fellowshipPhase", shadowRemoved: 0, yule: true, elfLand: "lorien" }).character;
    expect(applyOperation(content, c, { type: "healScars", elfLand: true })).toEqual({ error: "notEnoughAdventurePoints" });
    expect(op({ ...c, adventurePoints: 7 }, { type: "healScars", elfLand: true }).character).toMatchObject({ adventurePoints: 0, state: { shadowScars: 0 } });
    expect(op(c, { type: "healScars" }).character.adventurePoints).toBe(1);
    const healed = op({ ...c, adventurePoints: 20, state: { ...c.state, shadowScars: 3 } }, { type: "healScars", elfLand: true }).character;
    expect(healed.fellowship?.undertakings).toEqual([]);
    expect(applyOperation(content, healed, { type: "healScars", elfLand: true })).toEqual({ error: "undertakingUsed" });
    expect(op(healed, { type: "healScars" }).character.state.shadowScars).toBe(1);
  });

  it("Círdan's hearth lets each hero remove 1 Shadow", () => {
    const fx = phaseEffects({ yule: false, shadowRemoved: 0, picks: [{ id: "meet-patron", by: "", free: false, patron: "cirdan" }] }, content.patrons);
    expect(fx.everyHero).toEqual([{ type: "loseShadow", points: 1 }]);
    const c = make();
    expect(op({ ...c, state: { ...c.state, shadow: 2 } }, fx.everyHero[0]).character.state.shadow).toBe(1);
  });
});

describe("Realms adversaries", () => {
  it("Thick Hide dice follow the stat block", () => {
    expect(thickHideDice(adversary("vestri"))).toBe(1);
    expect(thickHideDice(adversary("longmaple"))).toBe(2);
  });

  it("a Wavering foe can be swayed to lose Resolve", () => {
    const enc: Encounter = encounterSchema.parse({});
    let e = applyEncounterAction(content, enc, { type: "addFoes", adversaryId: "follower-of-arblaud", count: 1, uids: ["ffff"] });
    if ("error" in e) throw new Error(e.error);
    const before = e.encounter.foes[0].hate;
    e = applyEncounterAction(content, e.encounter, { type: "riddle", uid: "ffff", points: 2 });
    if ("error" in e) throw new Error(e.error);
    expect(e.encounter.foes[0].hate).toBe(Math.max(0, before - 2));
  });
});
