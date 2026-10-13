import { describe, expect, it } from "vitest";
import { getCoreContent } from "@/content";
import { CURSE_IDS, validateFamousItem, type FamousItem } from "./treasure";

// The sample Magical Treasure Indexes: artefacts, wondrous items and famous weapons and armour.
const content = getCoreContent();

describe("Magical Treasure Index samples", () => {
  it("loads 18 artefacts and wondrous items with the right number of Blessings", () => {
    const items = content.treasures.filter((t) => t.source.book === "treasure-index");
    expect(items).toHaveLength(18);
    for (const t of items) expect(t.blessings, t.id).toHaveLength(t.kind === "artefact" ? 1 : 2);
    expect(items.find((t) => t.id === "arkenstone-of-thrain")?.blessings).toEqual(["awe", "persuade"]);
  });

  it("every famous weapon and armour is a valid design", () => {
    expect(content.famousItems).toHaveLength(12);
    for (const x of content.famousItems) {
      const item: FamousItem = {
        uid: "sample01",
        kind: "famous",
        name: x.name,
        slot: x.slot,
        baseId: x.baseId,
        craftsmanship: x.craftsmanship,
        banes: x.banes as FamousItem["banes"],
        qualities: x.qualities.map((id, i) => ({ id, active: i === 0 })),
        curse: null,
        equipped: true,
        notes: "",
      };
      expect(validateFamousItem(content, item), x.id).toBeNull();
      if (x.curse) expect(CURSE_IDS, x.id).toContain(x.curse);
    }
  });
});
