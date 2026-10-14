import { describe, expect, it } from "vitest";
import { getCoreContent, getLore, getTables } from "./index";
import { compendiumEntries, searchCompendium } from "./search";

const entries = compendiumEntries(getCoreContent(), getTables(), getLore());

describe("compendium search", () => {
  it("retains support status beside each adversary's ability descriptions", () => {
    expect(entries.find((entry) => entry.key === "adversary:burzgul")?.mechanics).toContainEqual({ name: "Orc-poison", support: "reference" });
    expect(entries.find((entry) => entry.key === "adversary:elwen")?.mechanics).toContainEqual({ name: "Strike Fear", support: "assisted" });
  });

  it("finds canonical reprints through Starter Set references without duplicating entries", () => {
    expect(searchCompendium(entries, "conspiracy most cracked", { book: "starter-set" }).results).toMatchObject([{ key: "lore:conspiracy-most-cracked", source: { book: "hobbit-tales" }, relatedSources: [{ document: "The Adventures", page: 5 }] }]);
    expect(searchCompendium(entries, "long sword", { book: "starter-set", kind: "gear" }).results).toMatchObject([{ key: "gear:weapon-long-sword" }]);
    for (const key of Object.keys(getCoreContent().sourceAliases)) expect(entries.some((entry) => entry.key === key), key).toBe(true);
  });

  it("indexes all six Strider Patron quest tables with their source references", () => {
    const quests = entries.filter((entry) => entry.key.startsWith("table:strider-quests-"));
    expect(quests).toHaveLength(6);
    expect(searchCompendium(entries, "gandalf imprisoned ally", { book: "strider" }).results).toMatchObject([{ key: "table:strider-quests-gandalf", source: { book: "strider", page: 6 } }]);
  });

  it("indexes every kind of content once", () => {
    expect(new Set(entries.map((e) => e.key)).size).toBe(entries.length);
    expect(entries.some((e) => e.kind === "adversary" && e.title === "Barrow-wight")).toBe(true);
    expect(entries.some((e) => e.kind === "table" && e.title === "Travelling in the Chetwood")).toBe(true);
  });

  it("matches every word, ignores accents and case, ranks title matches first", () => {
    const { results } = searchCompendium(entries, "troll");
    expect(results[0].title.toLowerCase()).toContain("troll");
    expect(searchCompendium(entries, "CIRDAN").results.map((e) => e.title)).toContain("Círdan the Shipwright");
    expect(searchCompendium(entries, "barrow wight").results.map((e) => e.title)).toContain("Barrow-wight");
  });

  it("filters by kind and book", () => {
    const virtues = searchCompendium(entries, "", { kind: "virtue" });
    expect(virtues.total).toBe(getCoreContent().virtues.length);
    expect(searchCompendium(entries, "", { book: "strider" }).results.every((e) => e.source.book === "strider")).toBe(true);
  });

  it("includes expansion table rows, lifepaths and numeric stat blocks", () => {
    for (const table of getTables().rolls) {
      const indexed = entries.find((item) => item.key === `table:${table.id}`);
      expect(indexed?.text).toContain(table.rows[0].name);
    }
    for (const story of getCoreContent().lifepaths.backstories) {
      expect(entries.find((item) => item.key === `lore:backstory-${story.id}`)?.text).toBe(story.text);
    }
    expect(entries.find((item) => item.key === "adversary:orc-soldier")?.text).toContain("Endurance");
    expect(entries.find((item) => item.key === "gear:weapon-spear")?.text).toContain("Injury 14 / 16 two-handed");
    expect(entries.find((item) => item.key === "gear:armour-leather-corslet")?.text).toContain("Protection 2d");
    expect(entries.find((item) => item.key === "gear:shield-shield")?.text).toContain("Parry +2");
  });
});
