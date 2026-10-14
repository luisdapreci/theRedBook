import { describe, expect, it } from "vitest";
import { getCoreContent, getGuides, getLore, getTables, mergeParts } from "./index";
import { SKILLS } from "@/rules/constants";
import { tableFaces, tableRow } from "@/rules/tools";
import { getMaps, mapSchema } from "./maps";
import { getPregens, instantiatePregen } from "./pregens";
import { deriveStats } from "@/rules/character";
import { analyzeAttack, buildRoll } from "@/rules/rolls";
import { EYE, GANDALF, rollTest } from "@/rules/dice";
import { encounterSchema, foeAttackRoll, newFoe } from "@/rules/combat";
import { EVENT_FATIGUE, eventRole, journeyEvent, marchDistance, roleSkill } from "@/rules/activities";
import { guideCitationSchema, guideSchema, guidesSchema, loreEntrySchema } from "./schemas";

const content = getCoreContent();
const fromCore = <T extends { source: { book: string } }>(list: T[]) => list.filter((x) => x.source.book === "core");

describe("content visibility", () => {
  it("requires an explicit classification on every map, guide and lore entry", () => {
    for (const entries of [getMaps(), getGuides(), getLore()]) {
      for (const entry of entries) expect(entry, entry.id).toMatchObject({ visibility: expect.stringMatching(/^(player|loremaster)$/) });
    }
    for (const [schema, entry] of [[mapSchema, getMaps()[0]], [guideSchema, getGuides()[0]], [loreEntrySchema, getLore()[0]]] as const) {
      for (const visibility of [undefined, null, "public", ""]) expect(schema.safeParse({ ...entry, visibility }).success).toBe(false);
      for (const visibility of ["player", "loremaster"]) expect(schema.safeParse({ ...entry, visibility }).success).toBe(true);
    }
  });

  it("keeps regional maps available to players and adventure maps Loremaster-only", () => {
    expect(getMaps().filter((entry) => entry.visibility === "player").map((entry) => entry.id).sort()).toEqual([
      "eastfarthing", "eriador", "middle-earth", "shire-hobbit-tales", "shire-line", "the-shire", "westfarthing", "white-wizard",
    ]);
    expect(getMaps().filter((entry) => entry.visibility === "loremaster")).toHaveLength(13);
  });

  it("keeps shared and solo guides player-visible without exposing Loremaster guides", () => {
    expect(getGuides().filter((entry) => entry.visibility === "loremaster").map((entry) => entry.id).sort()).toEqual(["loremaster-adjudication", "loremaster-combat"]);
    for (const guide of getGuides()) expect(guide.visibility, guide.id).toBe(guide.audience.includes("player") ? "player" : "loremaster");
    expect(getGuides().filter((entry) => entry.mode === "strider").every((entry) => entry.visibility === "player")).toBe(true);
  });

  it("exposes only reviewed general lore and keeps adventure summaries restricted", () => {
    expect(getLore().filter((entry) => entry.visibility === "player").map((entry) => entry.id).sort()).toEqual(["beornings-folk", "radagast", "wood-elves", "woodmen-folk"]);
    expect(getLore().filter((entry) => entry.visibility === "loremaster")).toHaveLength(251);
    for (const entry of getLore().filter((entry) => entry.kind === "adventure")) expect(entry.visibility, entry.id).toBe("loremaster");
  });
});

describe("mechanics guides", () => {
  it("distinguishes shared Fellowship from personal Hope in both introduction languages", () => {
    const guide = getGuides().find((guide) => guide.id === "fellowship")!;
    expect(guide.text).toContain("shared Fellowship and personal Hope");
    expect(guide.es.text).toContain("Comunidad compartida y la Esperanza personal");
  });

  it("contains the complete bilingual inventory with valid related guides and section types", () => {
    const guides = getGuides();
    expect(guides).toHaveLength(14);
    expect(guides.filter((guide) => guide.mode === "core")).toHaveLength(9);
    expect(guides.filter((guide) => guide.mode === "strider")).toHaveLength(5);
    expect(guidesSchema.safeParse(guides).success).toBe(true);
    for (const guide of guides) expect(guide.sections.map((section) => section.kind), guide.id).toEqual(expect.arrayContaining(["procedure", "pitfalls", "example"]));
  });

  it("rejects missing translations, dangling citations, duplicate IDs and invalid folios", () => {
    const guide = structuredClone(getGuides()[0]);
    expect(guideSchema.safeParse({ ...guide, es: undefined }).success).toBe(false);
    guide.quickReference[0].es.text = "";
    expect(guideSchema.safeParse(guide).success).toBe(false);
    guide.quickReference[0].es.text = "Una traducción";
    guide.quickReference[0].citations = ["missing"];
    expect(guideSchema.safeParse(guide).success).toBe(false);
    expect(guidesSchema.safeParse([getGuides()[0], getGuides()[0]]).success).toBe(false);
    expect(guidesSchema.safeParse([{ ...getGuides()[0], related: ["missing"] }]).success).toBe(false);
    const citation = { id: "test", book: "core", documentId: "core-rulebook", page: 19, pageKind: "printed", pdfPage: 23 };
    expect(guideCitationSchema.safeParse(citation).success).toBe(true);
    for (const invalid of [{ pdfPage: undefined }, { endPage: 18 }, { page: 0 }, { endPage: 20, pdfEndPage: 25 }, { book: "loremaster-screen" }]) expect(guideCitationSchema.safeParse({ ...citation, ...invalid }).success).toBe(false);
  });

  it("loads bilingual guides separately from gameplay content", () => {
    const guide = getGuides().find((item) => item.id === "tests-and-success")!;
    expect(guide.name).toBe("Rolls and Successes");
    expect(guide.es.name).toBeTruthy();
    expect(guide.quickReference.length).toBeGreaterThan(0);
    expect(guide.citations).toContainEqual(expect.objectContaining({ book: "core", page: 19, pdfPage: 23, pageKind: "printed" }));
    expect(guide.citations).toContainEqual(expect.objectContaining({ book: "loremaster-screen", page: 1, pageKind: "pdf" }));
    expect(getCoreContent()).not.toHaveProperty("guides");
    expect(getGuides()).toBe(getGuides());
  });
});

describe("maps", () => {
  it("uses captions matching the rendered regional maps without changing asset identities", () => {
    expect(getMaps().find((map) => map.id === "core-sketch")).toMatchObject({ name: "Lindon (line map)", es: { name: "Lindon (mapa de líneas)" }, width: 4645, height: 6000, source: { documentId: "core-rulebook", pdfPages: [209] } });
    expect(getMaps().find((map) => map.id === "ruins-loremaster")).toMatchObject({ name: "Eriador: Loremaster's map (Lost Realm)", es: { name: "Eriador: mapa del Maestro del Saber (Reino Perdido)" }, width: 6000, height: 3875 });
  });

  it("lists the uploaded maps with unique ids", () => {
    const ids = getMaps().map((m) => m.id);
    expect(ids).toHaveLength(21);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("F20 unresolved follow-up", () => {
  it("preserves the exact gameplay values approved by the user", () => {
    expect(content.standardsOfLiving.find((entry) => entry.id === "poor")?.treasure).toBe(0);
    expect(content.adversaries.find((entry) => entry.id === "wood-wight")?.attacks[0].rating).toBe(3);
    expect(content.adversaries.find((entry) => entry.id === "worm-wight")?.attacks[0].injury).toBe(20);
    expect(content.adversaries.find((entry) => entry.id === "wailing-horror")?.attacks[0].name).toBe("Bite");
    expect(getTables().rolls.find((table) => table.id === "moria-orc-band-leader")?.rows.map((row) => row.roll)).toEqual(["eye", "1-3", "4-6", "7-10", "gandalf"]);
    expect(getTables().rolls.find((table) => table.id === "old-forest-encounters")?.rows.find((row) => row.name === "Tangling Roots")?.text).toContain("−1d ATHLETICS");
  });

  it("removes unsupported assertions rather than silently deciding ambiguous lore", () => {
    const summary = (id: string) => getLore().find((entry) => entry.id === id)!.summary;
    expect(summary("caves-of-thrym")).not.toContain("Stone Toads");
    expect(summary("aragorns-journey")).toContain("different dates and possible explanations");
    expect(summary("ruins-black-numenoreans")).not.toContain("ring-lore");
    expect(summary("ruins-black-numenoreans")).toContain("network of informants");
    expect(summary("npc-gurnow")).not.toContain("loyalties");
    expect(summary("saruman-the-white")).not.toMatch(/2756|2759/);
    expect(summary("treasures-of-isildur")).toContain("Gondor-lore identifies the first two");
    expect(summary("treasures-of-isildur")).toContain("casket has no surviving description");
    expect(summary("blasting-powder")).not.toContain("each round");
    expect(summary("blasting-powder")).toContain("does not specify the interval");
    expect(getTables().rolls.find((table) => table.id === "breredon-songs")?.rows.find((row) => row.roll === "eye")?.text).not.toContain("trees will burn the first");
  });

  it("keeps incomplete source rules explicit without inventing additional powers", () => {
    const power = getTables().rolls.find((table) => table.id === "moria-ghash")?.rows.find((row) => row.roll === "5");
    expect(power?.text).toContain("does not specify the fire severity");
    const staff = content.treasures.find((entry) => entry.id === "staff-of-the-roadwarden")!;
    expect(staff.blessings).toEqual(["explore", "scan"]);
    expect(staff.text).toContain("passage is incomplete");
    expect(content.weapons.find((weapon) => weapon.id === "starter-thrown-rocks")).toMatchObject({ damage: 1, injury: 12, load: 0, proficiency: "brawling", grip: "one-handed", thrown: true, ranged: true });
  });
});

describe("F20 source discrepancy corrections", () => {
  const lore = (id: string) => getLore().find((entry) => entry.id === id)!.summary;
  const table = (id: string) => getTables().rolls.find((entry) => entry.id === id)!;
  const ability = (id: string, name: string) => content.adversaries.find((entry) => entry.id === id)!.abilities.find((entry) => entry.id === name)!.text;

  it("preserves source alternatives, probabilities and reroll restrictions", () => {
    const chetwood = getTables().encounters.find((entry) => entry.id === "chetwood")!;
    for (const row of [chetwood.rows[4], chetwood.rows[5]]) expect(row.text).toContain("likely to attack");
    expect(getTables().encounters.find((entry) => entry.id === "greenway-ruins")?.gandalf.text).toContain("keep shows no sign that anyone lived there");
    expect(table("brandy-hall-talk").rows[7].text).toContain("doubts that paths can close");
    expect(table("moria-orc-assault").rows[1].text).toContain("dead or otherwise makes no sense");
    expect(table("moria-obscure-landmarks").rows[0].text).toContain("rerolling any further Eye or Gandalf");
    expect(table("open-river-encounters").rows[7].text).toContain("1, too decomposed to identify; 2–3, a Dunlending raider; 4–5, a Rohirrim peasant; 6, a Rider of Rohan");
    expect(table("wetwang-encounters").rows[6].text).toContain("at least one rank in Lore");
    expect(table("wetwang-encounters").rows[6].text).toContain("no Lore roll is required");
    expect(table("white-wizard-revelations-east").rows[4].text).toContain("chooses one");
    expect(table("white-wizard-revelations-east").rows[4].text).toContain("but not its costs");
  });

  it("corrects lore claims and restores omitted costs, timing and eligibility", () => {
    expect(lore("ancestor-jack-of-bree")).toContain("third without returning");
    expect(lore("snavas-blades")).toContain("Both have the Curse of Weakness");
    expect(lore("snavas-blades")).toContain("Morgul blade also has Shadow Taint");
    expect(lore("snavas-blades")).toContain("following night");
    expect(lore("snavas-blades")).toContain("always a Misdeed worth 4 Shadow");
    expect(lore("doors-of-durin")).toContain("In 2965 the Sirannon is undammed");
    expect(lore("ruins-tainted-draughts")).toContain("higher of STRENGTH and HEART");
    expect(lore("ruins-tainted-draughts")).toContain("two consecutive Adventuring Phases");
    expect(lore("npc-arcinyas")).toContain("believes Saruman could make a ring");
    expect(lore("npc-frecana")).toContain("captures the most territory");
    expect(lore("staying-in-an-elf-land")).toContain("ruler considers urgent");
    expect(lore("staying-in-an-elf-land")).toContain("Company mission in a time of great peril");
    expect(lore("mirror-of-galadriel")).toContain("chosen before making the roll");
    expect(lore("mirror-of-galadriel")).toContain("during that phase");
    expect(lore("elf-lords-solo")).toContain("halved rounding up");
    expect(lore("elf-lords-solo")).toContain("Wound-severity Endurance loss is not halved");
    expect(lore("command-of-a-host")).toContain("overwhelming odds");
    expect(lore("command-of-a-host")).not.toContain("whenever outnumbered");
  });

  it("makes conditional abilities precise without claiming their ancillary effects are automated", () => {
    expect(content.virtues.find((entry) => entry.id === "bree-pony")?.text).toContain("choose whether it waits for your return or makes its way back to Bree");
    expect(content.cultures.find((entry) => entry.id === "woodmen")?.adventuringAge).toContain("beyond");
    expect(content.virtues.find((entry) => entry.id === "elf-lights")?.text).toContain("Mortals and humanoid creatures");
    expect(ability("ghost-bird", "wooden-stilts")).toContain("on its own turn");
    expect(ability("cauthlin", "dreadful-spells-deception")).toContain("only if the weapon permits it and it would produce a Piercing Blow");
    expect(ability("osklhug", "breath-of-smoke")).toContain("if they use a close combat stance");
    expect(ability("zoril", "magolach")).toContain("special-damage option");
    expect(ability("saruman-revealed", "voice-of-saruman")).toContain("non-enthralled hero");
    expect(ability("saruman-revealed", "voice-of-saruman")).toContain("next main action");
    expect(ability("saruman-revealed", "voice-of-saruman")).toContain("greater of the attacker's Strength TN and defender's Parry");
    expect(ability("saruman-revealed", "voice-of-saruman")).toContain("ignore stance modifiers");
  });
});

describe("core content", () => {
  it("matches the gear cards and screen's journey tables without duplicate rule variants", () => {
    const weapons = [["dagger", 2, 14, 0], ["cudgel", 3, 12, 0], ["short-sword", 3, 16, 1], ["sword", 4, 16, 2], ["long-sword", 5, 16, 3], ["short-spear", 3, 14, 2], ["spear", 4, 14, 3], ["great-spear", 5, 16, 4], ["axe", 5, 18, 2], ["club", 4, 14, 1], ["long-hafted-axe", 6, 18, 3], ["great-axe", 7, 20, 4], ["mattock", 7, 18, 3], ["bow", 3, 14, 2], ["great-bow", 4, 16, 4]] as const;
    for (const [id, damage, injury, load] of weapons) expect(content.weapons.find((weapon) => weapon.id === id)).toMatchObject({ damage, injury, load });
    expect(content.weapons.find((weapon) => weapon.id === "long-sword")?.injury2h).toBe(18);
    expect(content.weapons.find((weapon) => weapon.id === "spear")?.injury2h).toBe(16);
    expect(content.weapons.find((weapon) => weapon.id === "long-hafted-axe")?.injury2h).toBe(20);
    for (const [id, protection, load] of [["leather-shirt", 1, 3], ["leather-corslet", 2, 6], ["mail-shirt", 3, 9], ["coat-of-mail", 4, 12], ["helm", 1, 4]] as const) expect(content.armour.find((armour) => armour.id === id)).toMatchObject({ protection, load });
    for (const [id, parry, load] of [["buckler", 1, 2], ["shield", 2, 4], ["great-shield", 3, 6]] as const) expect(content.shields.find((shield) => shield.id === id)).toMatchObject({ parry, load });
    expect([1, 2, 3, 4, 5, 6].map((die) => roleSkill(eventRole(die), false))).toEqual(["explore", "explore", "awareness", "awareness", "hunting", "hunting"]);
    expect(marchDistance(false, 0, "winter")).toBe(1);
    expect(marchDistance(false, 0, "summer")).toBe(2);
    expect(marchDistance(true, 2, "summer")).toBe(5);
    expect([1, 2, 3, 4, 7, 8, 9, 10].map(journeyEvent)).toEqual(["despair", "illChoices", "illChoices", "mishap", "mishap", "shortCut", "shortCut", "chanceMeeting"]);
    expect(EVENT_FATIGUE).toMatchObject({ terribleMisfortune: 3, despair: 2, illChoices: 2, mishap: 2, shortCut: 1, chanceMeeting: 1, joyfulSight: 0 });
  });

  it("reproduces printed pregen totals without granting Strider benefits or inventing Callings", () => {
    expect(getPregens()).toHaveLength(14);
    for (const template of getPregens()) {
      const hero = instantiatePregen(template.id)!;
      const stats = deriveStats(content, hero);
      expect([stats.tn.strength, stats.tn.heart, stats.tn.wits], template.id).toEqual(template.printed.tn);
      expect({ endurance: stats.maxEndurance, hope: stats.maxHope, parry: stats.parry }, template.id).toEqual({ endurance: template.printed.endurance, hope: template.printed.hope, parry: template.printed.parry });
      if (template.printed.load !== undefined) expect(stats.load, template.id).toBe(template.printed.load);
      expect(hero.striderMode).toBe(false);
      expect(hero.distinctiveFeatures).not.toContain("strider");
      expect(content.cultures.some((culture) => culture.id === hero.cultureId)).toBe(true);
      for (const virtue of hero.virtues) expect(content.virtues.some((entry) => entry.id === virtue.id), `${template.id}:${virtue.id}`).toBe(true);
      for (const reward of hero.rewards) expect(content.rewards.some((entry) => entry.id === reward.id), `${template.id}:${reward.id}`).toBe(true);
      for (const weapon of hero.gear.weapons) expect(content.weapons.some((entry) => entry.id === weapon), `${template.id}:${weapon}`).toBe(true);
    }
    expect(instantiatePregen("starter-drogo")?.callingId).toBe("");
    expect(instantiatePregen("missing")).toBeNull();
    const bilbo = instantiatePregen("starter-bilbo")!;
    expect(analyzeAttack(content, bilbo, "famous:startersting", false, rollTest({ rating: 0, tn: 1 }, () => 0.99), false)).toMatchObject({ damage: 3, injury: 20 });
    expect(content.weapons.find((weapon) => weapon.id === "starter-thrown-rocks")).toMatchObject({ damage: 1, injury: 12, ranged: true, proficiency: "brawling" });
  });

  it("applies official errata and inheritance while retaining Elwen's distinct fog effect", () => {
    expect(content.adversaries.find((entry) => entry.id === "wight-king")).toMatchObject({ endurance: 45, might: 2, parry: 0, source: { book: "core", page: 195 } });
    expect(content.adversaries.find((entry) => entry.id === "burzgul")).toMatchObject({ name: "Búrzgul", endurance: 22, abilities: expect.arrayContaining([expect.objectContaining({ id: "orc-poison" }), expect.objectContaining({ id: "hate-sunlight" })]) });
    expect(content.adversaries.find((entry) => entry.id === "ash")).toMatchObject({ endurance: 20, attacks: [expect.objectContaining({ name: "Fangs", rating: 3 }), expect.objectContaining({ name: "Claws", damage: 5 })] });
    expect(content.adversaries.find((entry) => entry.id === "elwen")).toMatchObject({ endurance: 24, abilities: expect.arrayContaining([expect.objectContaining({ id: "strike-fear-elwen", shadow: expect.objectContaining({ onFail: "" }) })]) });
    for (const id of ["wight-king", "elwen"]) expect(content.adversaries.find((entry) => entry.id === id)?.abilities.map((ability) => ability.id)).toEqual(expect.arrayContaining(["deathless", "heartless", "thing-of-terror"]));
    expect(content.adversaries.find((entry) => entry.id === "elwen")?.abilities.some((ability) => ability.id === "unliving")).toBe(false);
    expect(content.adversaries.find((entry) => entry.id === "ash")?.abilities.map((ability) => ability.id)).toEqual(expect.arrayContaining(["fear-of-fire", "great-leap", "savage-assault"]));
  });

  it("restores Balin and Bilbo's missing virtues using the approved Core versions", () => {
    const balin = instantiatePregen("starter-balin")!;
    const bilbo = instantiatePregen("starter-bilbo")!;
    expect(balin.virtues.map((virtue) => virtue.id)).toEqual(["dark-for-dark-business", "dour-handed", "durins-way"]);
    expect(bilbo.virtues.map((virtue) => virtue.id)).toEqual(["brave-at-a-pinch", "mastery", "sure-at-the-mark"]);
    for (const hero of [balin, bilbo]) expect(hero.notes).toContain("current Core versions");
    expect(bilbo.favouredSkills).toHaveLength(5);
    const hit = rollTest({ rating: 0, tn: 1 }, () => 0.99);
    expect(analyzeAttack(content, balin, "axe", false, hit).heavyBlow).toBe(balin.attributes.strength + 1);
    balin.gear.weapons.push("dagger");
    expect(analyzeAttack(content, balin, "dagger", false, hit).pierceStep).toBe(2);
    const orc = content.adversaries.find((entry) => entry.id === "orc-soldier")!;
    const target = { characterId: "balin", character: balin, derived: deriveStats(content, balin), runeShield: false };
    const normal = foeAttackRoll(orc, newFoe(orc, "testfoe"), orc.attacks[0], target, encounterSchema.parse({ round: 1 }));
    const cramped = foeAttackRoll(orc, newFoe(orc, "testfoe"), orc.attacks[0], target, encounterSchema.parse({ round: 1, cramped: true }));
    expect(cramped.options.tn).toBe(normal.options.tn! + 2);
    expect(buildRoll(content, bilbo, { kind: "attack", weaponId: "starter-thrown-rocks", mode: "thrown", parry: 0 }).options.favoured).toBe(true);
    for (const face of [10, EYE, GANDALF]) {
      const result = rollTest({ rating: 0, tn: 1 }, () => (face - 0.5) / 12);
      expect(analyzeAttack(content, bilbo, "starter-thrown-rocks", false, result, false, "thrown")).toMatchObject({ damage: 1, injury: 12, piercingBlow: face === GANDALF });
    }
  });

  it("parses against the schemas", () => {
    expect(fromCore(content.cultures)).toHaveLength(6);
    expect(fromCore(content.callings)).toHaveLength(6);
    expect(content.distinctiveFeatures.filter((f) => f.source.book === "core")).toHaveLength(24);
    expect(getTables().encounters.length).toBeGreaterThanOrEqual(3);
    expect(Array.isArray(getLore())).toBe(true);
  });

  it("has unique ids per collection", () => {
    for (const list of [...Object.values(content), getTables().encounters, getLore()]) {
      if (!Array.isArray(list)) continue;
      const ids = list.map((x: { id: string }) => x.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("references existing cultures, callings, features, skills and gear", () => {
    const cultures = new Set(content.cultures.map((c) => c.id));
    const callings = new Set(content.callings.map((c) => c.id));
    for (const v of content.virtues) if (v.culture) expect(cultures, `virtue ${v.id}`).toContain(v.culture);
    for (const p of content.patrons) for (const c of p.callings) expect(callings, `patron ${p.id}`).toContain(c);
    const features = new Set(content.distinctiveFeatures.map((f) => f.id));
    const weapons = new Set(content.weapons.map((w) => w.id));
    const shields = new Set(content.shields.map((s) => s.id));
    for (const c of content.cultures) {
      for (const f of c.distinctiveFeatures) expect(features, `${c.id}:${f}`).toContain(f);
      for (const w of [...c.weaponsForbidden, ...(c.weaponsAllowed ?? [])]) expect(weapons, `${c.id}:${w}`).toContain(w);
      for (const s of c.shieldsForbidden) expect(shields, `${c.id}:${s}`).toContain(s);
      expect(Object.keys(c.skills).sort()).toEqual([...SKILLS].sort());
      for (const set of c.attributeSets) expect(set.strength + set.heart + set.wits).toBe(14);
    }
  });

  it("book tables cover every die face exactly once", () => {
    for (const table of getTables().rolls) {
      const hits = tableFaces(table.die).map((face) => table.rows.filter((r) => tableRow({ rows: [r] }, face)).length);
      expect(hits, table.id).toEqual(tableFaces(table.die).map(() => 1));
    }
  });

  it("merges books: arrays concatenate, objects merge, first scalar wins", () => {
    expect(mergeParts([{ a: [1], o: { x: [1], s: "core" } }, { a: [2], o: { x: [2], s: "book" }, b: true }])).toEqual({
      a: [1, 2],
      o: { x: [1, 2], s: "core" },
      b: true,
    });
  });
});
