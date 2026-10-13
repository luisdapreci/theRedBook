import { describe, expect, it } from "vitest";
import { getCoreContent, getLore, getTables, mergeParts } from "./index";
import { SKILLS } from "@/rules/constants";
import { tableFaces, tableRow } from "@/rules/tools";
import { getMaps } from "./maps";

const content = getCoreContent();
const fromCore = <T extends { source: { book: string } }>(list: T[]) => list.filter((x) => x.source.book === "core");

describe("maps", () => {
  it("lists the uploaded maps with unique ids", () => {
    const ids = getMaps().map((m) => m.id);
    expect(ids).toEqual(["eriador", "the-shire", "middle-earth", "landmarks", "landmarks-merp"]);
  });
});

describe("core content", () => {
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
