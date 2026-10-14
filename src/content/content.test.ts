import { describe, expect, it } from "vitest";
import { getCoreContent, getGuides, getLore, getTables, mergeParts } from "./index";
import { SKILLS } from "@/rules/constants";
import { tableFaces, tableRow } from "@/rules/tools";
import { getMaps, mapSchema } from "./maps";
import { getPregens, instantiatePregen } from "./pregens";
import { deriveStats } from "@/rules/character";
import { analyzeAttack } from "@/rules/rolls";
import { rollTest } from "@/rules/dice";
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

  it("includes the named core adversaries without replacing their ability variants", () => {
    expect(content.adversaries.find((entry) => entry.id === "wight-king")).toMatchObject({ endurance: 45, might: 2, parry: 0, source: { book: "core", page: 195 } });
    expect(content.adversaries.find((entry) => entry.id === "burzgul")).toMatchObject({ name: "Búrzgul", endurance: 22, abilities: expect.arrayContaining([expect.objectContaining({ id: "orc-poison-icons" })]) });
    expect(content.adversaries.find((entry) => entry.id === "ash")).toMatchObject({ endurance: 20, attacks: [expect.objectContaining({ name: "Fangs", rating: 3 }), expect.objectContaining({ name: "Claws", damage: 5 })] });
    expect(content.adversaries.find((entry) => entry.id === "elwen")).toMatchObject({ endurance: 24, abilities: expect.arrayContaining([expect.objectContaining({ id: "strike-fear-elwen", shadow: expect.objectContaining({ onFail: "" }) })]) });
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
