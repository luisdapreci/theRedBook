import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { createCharacter, deriveStats, type Character } from "./character";
import { validateCreation, type Creation } from "./creation";
import { EYE, GANDALF, rollTest, type Rng } from "./dice";
import { analyzeAttack, buildRoll } from "./rolls";
import { applyOperation, type Operation } from "./operations";
import { applyAdvancement, validateAdvancement } from "./advancement";
import { applyHeirlooms, heirContext, validateInheritedGear } from "./heir";
import { blessingFor, findNature, rollHoard, validateFamousItem, type FamousItem } from "./treasure";
import { featTableEntry, fortuneFor, loreEntry, oracleEyeDelta, patronQuestEntry, striderStartingEye, tellingAnswer } from "./strider";

const content = getCoreContent();

const base: Creation = {
  name: "Test",
  cultureId: "hobbits",
  attributeSet: 0, // STR 3 HEART 6 WITS 5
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
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "close-fitting", target: "armour" },
};

const make = (patch: Partial<Creation> = {}) => createCharacter(content, { ...base, ...patch });
const op = (c: Character, o: Operation) => {
  const r = applyOperation(content, c, o);
  if ("error" in r) throw new Error(r.error);
  return r;
};
const fail = (c: Character, o: Operation) => applyOperation(content, c, o);
function fixed(feat: number[], success: number[] = []): Rng {
  const values = [...feat.map((f) => (f - 0.5) / 12), ...success.map((s) => (s - 0.5) / 6)];
  let i = 0;
  return () => values[i++];
}

const famous = (patch: Partial<FamousItem> = {}): FamousItem => ({
  uid: "item000001",
  kind: "famous",
  name: "Glimmer",
  slot: "weapon",
  baseId: "short-sword",
  craftsmanship: "elven",
  banes: ["orcs"],
  qualities: [
    { id: "superior-keen", active: true },
    { id: "superior-fell", active: false },
    { id: "rune-scored-weapon", active: false },
  ],
  curse: null,
  equipped: true,
  notes: "",
  ...patch,
});

describe("gear changes after creation (p. 49, 79, 100)", () => {
  it("adds weapons the culture allows and rejects forbidden ones", () => {
    const c = op(make(), { type: "addWeapon", id: "spear" }).character;
    expect(c.gear.weapons).toContain("spear");
    expect(fail(c, { type: "addWeapon", id: "great-axe" })).toEqual({ error: "forbiddenItem" });
    expect(fail(c, { type: "addWeapon", id: "spear" })).toEqual({ error: "alreadyCarried" });
  });

  it("never loses gear upgraded with a Reward", () => {
    const c = make({ reward: { id: "keen", target: "short-sword" } });
    expect(fail(c, { type: "removeWeapon", id: "short-sword" })).toEqual({ error: "itemHasReward" });
    expect(op(c, { type: "removeWeapon", id: "bow" }).character.gear.weapons).toEqual(["short-sword"]);
    expect(fail(make(), { type: "setArmour", id: "mail-shirt" })).toEqual({ error: "itemHasReward" });
  });

  it("requires the Standard of Living for better armour and shields", () => {
    const c = make({ reward: { id: "keen", target: "bow" } });
    expect(fail(c, { type: "setArmour", id: "coat-of-mail" })).toEqual({ error: "standardTooLow" });
    expect(op(c, { type: "setArmour", id: "mail-shirt" }).character.gear.armour).toBe("mail-shirt");
    expect(fail(c, { type: "setShield", id: "great-shield" })).toEqual({ error: "forbiddenItem" });
    c.treasure = 90; // Prosperous
    expect(op(c, { type: "setArmour", id: "coat-of-mail" }).character.gear.armour).toBe("coat-of-mail");
  });
});

describe("magical treasure (p. 158-169)", () => {
  it("keeps carried famous gear's Load, Eye and curses without granting equipped benefits", () => {
    const hero = make();
    hero.gear.shield = null;
    const before = deriveStats(content, hero);
    hero.magicalItems.push(famous({ slot: "shield", baseId: "shield", craftsmanship: "dwarven", carried: true, equipped: false, qualities: [{ id: "superior-reinforced", active: true }], curse: { id: "shadow-taint", active: true } }));
    expect(deriveStats(content, hero)).toMatchObject({ load: before.load + 4, shieldParry: 0, curseShadow: 2 });
    expect(striderStartingEye(hero)).toBe(1);
    const equipped = op(hero, { type: "updateMagicalItem", uid: "item000001", patch: { equipped: true } }).character;
    expect(deriveStats(content, equipped).shieldParry).toBe(4);
    const packed = op(equipped, { type: "updateMagicalItem", uid: "item000001", patch: { equipped: false } }).character;
    expect(deriveStats(content, packed)).toMatchObject({ load: before.load + 4, shieldParry: 0, curseShadow: 2 });
    const stored = op(packed, { type: "updateMagicalItem", uid: "item000001", patch: { carried: false } }).character;
    expect(deriveStats(content, stored)).toMatchObject({ load: before.load, shieldParry: 0, curseShadow: 0 });
    expect(striderStartingEye(stored)).toBe(0);
    expect(fail(hero, { type: "updateMagicalItem", uid: "item000001", patch: { equipped: true, carried: false } })).toHaveProperty("error", "invalidItem");
    const legacy = famous({ equipped: false });
    hero.magicalItems = [legacy];
    expect(deriveStats(content, hero).load).toBe(before.load);
  });

  it("counts carried Treasure and Artefacts as Load", () => {
    const c = make();
    const before = deriveStats(content, c).load;
    c.state.carriedTreasure = 4;
    c.magicalItems.push({ uid: "ring000001", kind: "artefact", name: "Ring", blessings: ["stealth"], curse: null, carried: true, notes: "" });
    expect(deriveStats(content, c).load).toBe(before + 5);
    c.magicalItems[0] = { ...c.magicalItems[0], carried: false } as Character["magicalItems"][number];
    expect(deriveStats(content, c).load).toBe(before + 4);
  });

  it("a Blessing gives (2d) and allows a Magical success", () => {
    const c = make();
    c.magicalItems.push({ uid: "ring000001", kind: "artefact", name: "Ring", blessings: ["awe"], curse: null, carried: true, notes: "" });
    const r = buildRoll(content, c, { kind: "skill", skill: "awe" }, { magical: true });
    expect(r.options.bonusDice).toBe(2);
    expect(r.magicalSource).toBe("blessing");
    expect(r.options.magical).toBe(true);
  });

  it("curses: Malice blocks Hope, Ill-luck makes an Eye fail, Weakening raises a TN, Shadow Taint adds Shadow", () => {
    const c = make();
    c.magicalItems.push({ uid: "ring000001", kind: "artefact", name: "Ring", blessings: ["awe", "song"], curse: { id: "malice", active: true }, carried: true, notes: "" });
    const malice = buildRoll(content, c, { kind: "skill", skill: "awe" }, { spendHope: true });
    expect(malice.noHope).toBe(true);
    expect(malice.options.spendHope).toBe(false);
    expect(malice.hopeCost).toBe(0);

    c.magicalItems[0].curse = { id: "ill-luck", active: true };
    expect(buildRoll(content, c, { kind: "skill", skill: "lore" }).options.miserable).toBe(true);

    c.magicalItems[0].curse = { id: "weakening", attribute: "wits", active: true };
    expect(deriveStats(content, c).tn.wits).toBe(20 - 5 + 2);

    c.magicalItems[0].curse = { id: "shadow-taint", active: true };
    expect(deriveStats(content, c)).toMatchObject({ curseShadow: 2, totalShadow: 2 });
    c.magicalItems[0].curse = { id: "shadow-taint", active: false };
    expect(deriveStats(content, c).curseShadow).toBe(0);
  });

  it("validates Famous Weapon designs", () => {
    expect(validateFamousItem(content, famous())).toBeNull();
    expect(validateFamousItem(content, famous({ qualities: [{ id: "keen", active: true }] }))).toBe("needsEnchanted");
    expect(validateFamousItem(content, famous({ qualities: [{ id: "keen", active: true }, { id: "superior-keen", active: false }] }))).toBe("conflictingQuality");
    expect(validateFamousItem(content, famous({ qualities: [{ id: "flame-of-hope", active: true }] }))).toBe("qualityNotAllowed");
    expect(validateFamousItem(content, famous({ banes: ["orcs", "wolves"] }))).toBe("invalidBanes");
    expect(validateFamousItem(content, famous({ slot: "armour", baseId: "mail-shirt", craftsmanship: "dwarven", banes: [], qualities: [{ id: "mithril-armour", active: true }] }))).toBeNull();
  });

  it("only the first quality is awake on discovery", () => {
    const c = op(make(), { type: "addMagicalItem", item: famous({ qualities: famous().qualities.map((q) => ({ ...q, active: true })) }), shadow: 3 }).character;
    expect(c.magicalItems[0]).toMatchObject({ qualities: [{ active: true }, { active: false }, { active: false }] });
    expect(c.state.shadow).toBe(3);
  });

  it("applies Superior Keen and Fell, with Bane bonuses based on VALOUR", () => {
    const c = make();
    c.valour = 3;
    c.magicalItems.push(famous({ qualities: [{ id: "superior-keen", active: true }, { id: "superior-fell", active: true }] }));
    const roll = rollTest({ rating: 2, tn: 5 }, fixed([7], [4, 4]));
    const plain = analyzeAttack(content, c, "famous:item000001", false, roll);
    expect(plain).toMatchObject({ piercingAt: 9, injury: 16 + 4, piercingBlow: false });
    const bane = analyzeAttack(content, c, "famous:item000001", false, roll, true);
    expect(bane).toMatchObject({ piercingAt: 7, piercingBlow: true });
  });

  it("Dwarven Superior Grievous and Rune-scored weapons", () => {
    const c = make();
    c.state.endurance = 1; // Weary
    c.magicalItems.push(famous({ craftsmanship: "dwarven", banes: [], baseId: "axe", qualities: [{ id: "superior-grievous", active: true }, { id: "rune-scored-weapon", active: true }] }));
    expect(analyzeAttack(content, c, "famous:item000001", false, rollTest({ rating: 1, tn: 5 }, fixed([5], [5]))).damage).toBe(5 + 2);
    const r = buildRoll(content, c, { kind: "attack", weaponId: "famous:item000001", parry: 0 });
    expect(r.options.weary).toBe(false);
    expect(buildRoll(content, c, { kind: "attack", weaponId: "bow", parry: 0 }).options.weary).toBe(true);
  });

  it("Ancient Cunning Make, Mithril and Ancient Close Fitting on famous armour", () => {
    const c = make({ armour: null, reward: { id: "keen", target: "bow" } });
    c.valour = 4;
    c.magicalItems.push(
      famous({ slot: "armour", baseId: "coat-of-mail", craftsmanship: "dwarven", banes: [], qualities: [{ id: "mithril-armour", active: true }, { id: "ancient-cunning-make", active: true }, { id: "ancient-close-fitting", active: true }] }),
    );
    const d = deriveStats(content, c);
    const helmLoad = 4;
    expect(d.protection).toBe(4 + 1);
    expect(d.load - helmLoad - 2 - 1).toBe(Math.max(0, 6 - 4)); // weapons bow 2 + short sword 1
    expect(buildRoll(content, c, { kind: "protection", injury: 16 }).options.modifier).toBe(4);
  });

  it("refuses to wear famous armour over ordinary armour", () => {
    const added = op(make(), { type: "addMagicalItem", item: famous({ slot: "armour", baseId: "mail-shirt", craftsmanship: "dwarven", banes: [], qualities: [{ id: "rune-scored-armour", active: true }] }), shadow: 0 }).character;
    expect(added.magicalItems[0]).toMatchObject({ equipped: false });
    expect(fail(added, { type: "updateMagicalItem", uid: "item000001", patch: { equipped: true } })).toEqual({ error: "slotOccupied" });
  });

  it("Treasury visit trades rewarded gear for awakened qualities; a Valour rank can awaken one", () => {
    let c = make({ reward: { id: "keen", target: "short-sword" } });
    c = op(c, { type: "addMagicalItem", item: famous(), shadow: 0 }).character;
    c = op(c, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character;
    const visit = op(c, { type: "treasury", uid: "item000001", target: "short-sword" });
    expect(visit.character.gear.weapons).toEqual(["bow"]);
    expect(visit.character.rewards).toEqual([]);
    expect(visit.character.magicalItems[0]).toMatchObject({ qualities: [{ active: true }, { active: true }, { active: false }] });

    c = visit.character;
    c.adventurePoints = 10;
    const adv = { skills: [], proficiencies: [], rank: { kind: "valourQuality" as const, uid: "item000001" } };
    expect(validateAdvancement(content, c, adv)).toEqual([]);
    const next = applyAdvancement(c, adv);
    expect(next.valour).toBe(2);
    expect(next.magicalItems[0]).toMatchObject({ qualities: [{ active: true }, { active: true }, { active: true }] });
    expect(validateAdvancement(content, next, adv).map((i) => i.code)).toContain("nothingDormant");
  });

  it("hoards: value × heroes, Eye/rune finds and Greed Shadow", () => {
    const values = [(4 - 0.5) / 6, (EYE - 0.5) / 12, (GANDALF - 0.5) / 12, (2 - 0.5) / 6, (6 - 0.5) / 6];
    let i = 0;
    const h = rollHoard("lesser", 3, () => values[i++]);
    expect(h.value).toBe(12);
    expect(h.finds).toEqual([
      { onEye: true, die: 2, nature: "artefact", greedShadow: 1 },
      { onEye: false, die: 6, nature: "famous", greedShadow: 0 },
    ]);
    expect(findNature(5)).toBe("wondrous");
    expect(blessingFor(2, 6)).toBe("stealth");
    expect(blessingFor(6, 1)).toBe("craft");
  });

  it("Fellowship Phase leaves carried Treasure at home", () => {
    const c = op(make(), { type: "addTreasure", points: 6, carried: true }).character;
    expect(c.state.carriedTreasure).toBe(6);
    const after = op(c, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character;
    expect(after).toMatchObject({ treasure: c.treasure, state: { carriedTreasure: 0 } });
  });
});

describe("High Destiny (p. 82) and Fellowship Focus (p. 55)", () => {
  const barding = () =>
    make({
      cultureId: "bardings",
      cultureFavouredSkill: "enhearten",
      cultureProficiency: "swords",
      extraProficiency: "bows",
      distinctiveFeatures: ["bold", "eager"],
      weapons: ["sword", "bow"],
      reward: { id: "keen", target: "sword" },
    });

  it("the first deadly wound leaves the hero Wounded but alive with +1 maximum Hope (errata)", () => {
    const c = barding();
    c.virtues.push({ id: "high-destiny" });
    const max = deriveStats(content, c).maxHope;
    const saved = op(c, { type: "wound", severity: { kind: "grievous" } });
    expect(saved.events.map((e) => e.code)).toEqual(["highDestiny"]);
    expect(saved.character.state).toMatchObject({ wounded: true, dying: false });
    expect(deriveStats(content, saved.character).maxHope).toBe(max + 1);
    const again = op(saved.character, { type: "wound", severity: { kind: "moderate" } });
    expect(again.character.state.dying).toBe(true);
  });

  it("support from a hero whose Focus you are gives (2d)", () => {
    const r = buildRoll(content, barding(), { kind: "skill", skill: "song" }, { supportedByFocus: true });
    expect(r.options.supported).toBe(true);
    expect(r.options.bonusDice).toBe(1);
    expect(r.notes.map((n) => n.code)).toContain("bonus.supportedFocus");
  });
});

describe("Strider Mode", () => {
  const strider = () => make({ striderMode: true });

  it("tracks actual Shadow gains outside combat and suppresses automatic Eye during Fellowship", () => {
    const hero = strider();
    hero.state.eyeAwareness = 4;
    expect(op(hero, { type: "gainShadow", points: 2, scars: 0 }).character.state.eyeAwareness).toBe(6);
    expect(applyOperation(content, hero, { type: "gainShadow", points: 2, scars: 0 }, { combat: true })).toMatchObject({ character: { state: { eyeAwareness: 4 } } });
    const resting = op(hero, { type: "fellowshipPhase", yule: false, shadowRemoved: 0 }).character;
    expect(op(resting, { type: "gainShadow", points: 2, scars: 0 }).character.state.eyeAwareness).toBe(4);
    expect(op(resting, { type: "striderEye", delta: 2, source: "oracle" }).character.state.eyeAwareness).toBe(4);
    expect(op(resting, { type: "endFellowshipPhase", phaseId: resting.fellowship!.id }).character.state.eyeAwareness).toBe(striderStartingEye(hero));
    expect(op(hero, { type: "striderEye", delta: 0, source: "manual" }).character.state.eyeAwareness).toBe(4);
    const highShadow = { ...hero, state: { ...hero.state, shadow: deriveStats(content, hero).maxHope - 1 } };
    expect(op(highShadow, { type: "gainShadow", points: 5, scars: 0 }).character.state.eyeAwareness).toBe(5);
    expect(oracleEyeDelta("fortune", EYE)).toBe(-1);
    expect(oracleEyeDelta("illFortune", EYE)).toBe(2);
    expect(oracleEyeDelta("fortune", GANDALF)).toBe(0);
    expect(applyOperation(content, hero, { type: "striderEye", delta: 3, source: "magic" }, { combat: true })).toMatchObject({ character: { state: { eyeAwareness: 7 } } });
  });

  it("provides all six Patron quest tables with six Success-die outcomes each", () => {
    expect(content.strider.patronQuests.map((table) => table.patronId)).toEqual(["balin", "bilbo", "cirdan", "gandalf", "gilraen", "tom-and-goldberry"]);
    for (const table of content.strider.patronQuests) {
      expect(content.patrons.some((patron) => patron.id === table.patronId)).toBe(true);
      expect(table.rows).toHaveLength(6);
      for (const die of [1, 2, 3, 4, 5, 6]) expect(patronQuestEntry(content.strider, table.patronId, die)).toBe(table.rows[die - 1]);
    }
    expect(patronQuestEntry(content.strider, "gandalf", 6)).toMatch(/imprisoned ally/);
    expect(patronQuestEntry(content.strider, "unknown", 1)).toBeNull();
    expect(patronQuestEntry(content.strider, "balin", 0)).toBeNull();
    expect(patronQuestEntry(content.strider, "balin", 7)).toBeNull();
  });

  it("TN 18 − Attribute, the Strider feature and 15 points of Previous Experience", () => {
    const c = strider();
    expect(deriveStats(content, c).tn).toEqual({ strength: 15, heart: 12, wits: 13 });
    expect(c.distinctiveFeatures).toContain("strider");
    const spend = { ...base, striderMode: true, skillRaises: { stealth: 4 }, proficiencyRaises: { bows: 3 } };
    expect(validateCreation(content, spend)).toEqual([]);
    expect(validateCreation(content, { ...spend, striderMode: false }).map((i) => i.code)).toContain("overspent");
  });

  it("journeying makes skill rolls Inspired; the Skirmish stance costs (1d) on ranged attacks", () => {
    const c = strider();
    const r = buildRoll(content, c, { kind: "skill", skill: "travel" }, { journeying: true, spendHope: true });
    expect(r.options.inspired).toBe(true);
    expect(r.offers.journeying).toBe(true);
    expect(buildRoll(content, make(), { kind: "skill", skill: "travel" }).offers.journeying).toBe(false);
    expect(buildRoll(content, c, { kind: "attack", weaponId: "bow", parry: 0, skirmish: true }).options.penaltyDice).toBe(1);
    expect(buildRoll(content, c, { kind: "attack", weaponId: "short-sword", parry: 0, skirmish: true }).options.penaltyDice).toBe(0);
  });

  it("reads the Telling, Lore, Fortune tables and the Feat die", () => {
    const t = content.strider;
    expect(tellingAnswer(t, "likely", 4)).toEqual({ yes: true, extreme: false });
    expect(tellingAnswer(t, "doubtful", 7)).toEqual({ yes: false, extreme: false });
    expect(tellingAnswer(t, "certain", EYE)).toEqual({ yes: false, extreme: true });
    expect(tellingAnswer(t, "unthinkable", GANDALF)).toEqual({ yes: true, extreme: true });
    expect(loreEntry(t, 1, 5)).toEqual(["Break", "Broken", "Court"]);
    expect(loreEntry(t, EYE, 1)).toEqual(["Abandon", "Corrupted", "Curse"]);
    expect(featTableEntry(t.illFortune, EYE)).toMatch(/Increase Eye Awareness by 2/);
    expect(featTableEntry(t.fortune, 4)).toBe("You gain favoured ground");
    expect(fortuneFor(rollTest({ rating: 0, tn: 30 }, fixed([GANDALF])))).toBe("fortune");
    expect(fortuneFor(rollTest({ rating: 0, tn: 5 }, fixed([EYE])))).toBe("illFortune");
    expect(fortuneFor(rollTest({ rating: 0, tn: 5 }, fixed([8])))).toBeNull();
  });

  it("starting Eye Awareness and its reset in the Fellowship Phase", () => {
    const elf = make({ cultureId: "elves", cultureFavouredSkill: "lore", distinctiveFeatures: ["fair", "wary"], helm: false, striderMode: true });
    elf.valour = 4;
    elf.magicalItems.push(famous());
    expect(striderStartingEye(elf)).toBe(1 + 2 + 1);
    elf.state.eyeAwareness = 12;
    const resting = op(elf, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character;
    expect(resting.state.eyeAwareness).toBe(12);
    expect(op(resting, { type: "endFellowshipPhase", phaseId: resting.fellowship!.id }).character.state.eyeAwareness).toBe(4);
    elf.majorEvent = { id: "favoured-by-gandalf" };
    expect(striderStartingEye(elf)).toBe(6);
    const rested = op(elf, { type: "fellowshipPhase", shadowRemoved: 0, yule: false }).character;
    expect(op(rested, { type: "endFellowshipPhase", phaseId: rested.fellowship!.id }).character.state.eyeAwareness).toBe(6);
  });
});

describe("heirs (p. 56-57)", () => {
  it("carries both inherited famous shields but equips only one", () => {
    const parent = make();
    parent.magicalItems = [famous({ uid: "shield001", slot: "shield", baseId: "buckler" }), famous({ uid: "shield002", slot: "shield", baseId: "buckler" })];
    const heir = applyHeirlooms(make(), parent, ["famous:shield001", "famous:shield002"]);
    expect(heir.magicalItems).toMatchObject([{ carried: true, equipped: true }, { carried: true, equipped: false }]);
    expect(validateInheritedGear(content, heir)).toEqual([]);
  });

  it("checks inherited ordinary and famous gear against the heir's culture", () => {
    const parent = structuredClone(make());
    parent.gear.weapons.push("great-axe");
    parent.rewards.push({ id: "keen", target: "great-axe" });
    parent.magicalItems.push(famous({ baseId: "great-axe" }));
    expect(validateInheritedGear(content, applyHeirlooms(make(), parent, ["great-axe"]))).toContainEqual({ field: "heir", code: "forbidden", params: { id: "great-axe" } });
    expect(validateInheritedGear(content, applyHeirlooms(make(), parent, ["famous:item000001"]))).toContainEqual({ field: "heir", code: "forbidden", params: { id: "great-axe" } });
    expect(validateInheritedGear(content, applyHeirlooms(make(), parent, ["armour"]))).toEqual([]);
  });

  it("raises the reserve with Treasure and Adventure points, up to 20", () => {
    const c = make();
    c.treasure = 30;
    c.adventurePoints = 30;
    expect(fail(c, { type: "raiseHeir", name: "", points: 5 })).toEqual({ error: "heirNeedsName" });
    const opened = op(c, { type: "fellowshipPhase", shadowRemoved: 0, yule: true }).character;
    let r = op(opened, { type: "raiseHeir", name: "Frodo", points: 5 });
    expect(r.character).toMatchObject({ treasure: 25, adventurePoints: 25, heir: { name: "Frodo", reserve: 5 } });
    for (let i = 0; i < 3; i++) {
      const closed = op(r.character, { type: "endFellowshipPhase", phaseId: r.character.fellowship!.id }).character;
      const next = op(closed, { type: "fellowshipPhase", shadowRemoved: 0, yule: true }).character;
      r = op(next, { type: "raiseHeir", name: "", points: 5 });
    }
    expect(r.character.heir.reserve).toBe(20);
    expect(fail(r.character, { type: "raiseHeir", name: "", points: 1 })).toEqual({ error: "heirReserveFull" });
  });

  it("creates the heir with the reserve, heritage skill, Standard of Living and heirlooms", () => {
    const parent = make({ reward: { id: "keen", target: "bow" } });
    parent.treasure = 90; // Prosperous
    parent.heir = { name: "Frodo", reserve: 15 };
    parent.magicalItems.push(famous({ qualities: famous().qualities.map((q) => ({ ...q, active: true })) }));
    const ctx = heirContext(content, parent);
    expect(ctx).toMatchObject({ reserve: 15, standard: "prosperous", heirlooms: ["bow", "famous:item000001"] });

    const creation: Creation = {
      ...base,
      name: "Frodo",
      skillRaises: { stealth: 4, scan: 2 },
      proficiencyRaises: { bows: 3 },
      armour: "mail-shirt",
      usefulItems: [
        { name: "a", skill: "craft" },
        { name: "b", skill: "craft" },
        { name: "c", skill: "craft" },
      ],
      heir: { of: "00000000-0000-4000-8000-000000000000", heritageSkill: "insight", heirlooms: ["famous:item000001"] },
    };
    expect(validateCreation(content, creation, ctx)).toEqual([]);
    expect(validateCreation(content, { ...creation, heir: { ...creation.heir!, heirlooms: ["bow", "famous:item000001"] } }, ctx).map((i) => i.code)).toContain("tooManyHeirlooms");
    expect(validateCreation(content, creation, { ...ctx, reserve: 9 }).map((i) => i.code)).toContain("heirNotReady");

    const heir = applyHeirlooms(createCharacter(content, creation, ctx), parent, creation.heir!.heirlooms);
    expect(heir.favouredSkills).toContain("insight");
    expect(deriveStats(content, heir).standardOfLiving).toBe("prosperous");
    expect(heir.magicalItems[0]).toMatchObject({ qualities: [{ active: true }, { active: false }, { active: false }] });
  });
});
