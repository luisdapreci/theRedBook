import { describe, expect, it } from "vitest";
import { getCoreContent, getGuides, getLore, getTables } from "./index";
import { compendiumEntries, guideEntries, parseGuideFilters, searchCompendium, searchGuides } from "./search";

const entries = compendiumEntries(getCoreContent(), getTables(), getLore());

describe("guide search", () => {
  it("searches body text in either locale without displaying the body in a summary", () => {
    const guide = getGuides()[0];
    for (const locale of ["en", "es"]) {
      const indexed = guideEntries([guide], locale);
      const phrase = locale === "es" ? guide.quickReference[0].es.text : guide.quickReference[0].text;
      expect(searchCompendium(indexed, phrase).results).toHaveLength(1);
      expect(indexed[0].text).toBe(locale === "es" ? guide.es.text : guide.text);
      expect(indexed[0].href).toBe(`/guides/${guide.id}`);
    }
    expect(searchCompendium(guideEntries(getGuides(), "es"), "inspiracion").total).toBeGreaterThan(0);
    expect(searchCompendium(guideEntries(getGuides(), "es"), "Favoured").total).toBeGreaterThan(0);
  });

  it("keeps every cited book discoverable without duplicating guide entries or replacing aliases", () => {
    const combined = [...entries, ...guideEntries(getGuides(), "en")];
    expect(new Set(combined.map((entry) => entry.key)).size).toBe(combined.length);
    const screen = searchCompendium(combined, "", { kind: "guide", book: "loremaster-screen" });
    expect(screen.results.map((entry) => entry.key)).toContain("guide:tests-and-success");
    const core = searchCompendium(combined, "", { kind: "guide", book: "core" });
    expect(core.results.map((entry) => entry.key)).toContain("guide:strider-setup");
    expect(searchCompendium(combined, "long sword", { book: "starter-set", kind: "gear" }).total).toBeGreaterThan(0);
  });

  it("normalizes URL filters and combines audience, mode, topic and query", () => {
    expect(parseGuideFilters({ q: "x".repeat(100), mode: "invalid", audience: ["player", "loremaster"], topic: "missing" })).toEqual({ q: "x".repeat(80), mode: undefined, audience: "player", topic: undefined });
    const filters = parseGuideFilters({ audience: "player", mode: "strider", topic: "shadow" });
    expect(searchGuides(getGuides(), "en", filters).results.map((entry) => entry.key)).toEqual(["guide:strider-eye"]);
    expect(searchGuides(getGuides(), "en", parseGuideFilters({ audience: "player" })).results.some((entry) => entry.key === "guide:loremaster-combat")).toBe(false);
    expect(searchGuides(getGuides(), "en", parseGuideFilters({ q: "unfindableword" })).total).toBe(0);
  });
});

describe("compendium search", () => {
  it("retains distinct sample document identities even when book and page match", () => {
    const erebor = entries.find((entry) => entry.key === "item:famous-orcrist")!;
    const loneLands = entries.find((entry) => entry.key === "item:famous-sword-of-tempests")!;
    expect(erebor.source).toMatchObject({ book: "treasure-index", page: 2, documentId: "sample-magical-treasue-index-erebor", document: "The Quest for Erebor sample index", pageKind: "pdf", pdfPage: 2 });
    expect(loneLands.source).toMatchObject({ book: "treasure-index", page: 2, documentId: "sample-magical-treasue-index-lone-lands", document: "Tales from the Lone-lands sample index", pageKind: "pdf", pdfPage: 2 });
  });

  it("retains support status beside each adversary's ability descriptions", () => {
    expect(entries.find((entry) => entry.key === "adversary:burzgul")?.mechanics).toContainEqual({ name: "Orc-poison", support: "calculated" });
    expect(entries.find((entry) => entry.key === "adversary:elwen")?.mechanics).toContainEqual({ name: "Strike Fear", support: "assisted" });
  });

  it("shows the dagger's erratum and Fiery Blow's icon cost in searchable rule entries", () => {
    expect(searchCompendium(entries, "dagger pierce sword").results.map((entry) => entry.key)).toContain("gear:weapon-dagger");
    expect(entries.find((entry) => entry.key === "adversary:zoril")?.text).toContain("severe fire loss per Success icon");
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
