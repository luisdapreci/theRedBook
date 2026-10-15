import { describe, expect, it } from "vitest";
import { CatalogSchema, CATEGORIES, filterTracks } from "./catalog";
import { getSoundboardCatalog } from "@/content/soundboard";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";

const catalog = getSoundboardCatalog();

describe("soundboard catalog", () => {
  it("preserves the pinned catalog and nullable upstream metadata", () => {
    expect(catalog.tracks).toHaveLength(219);
    expect(catalog.tags).toHaveLength(44);
    expect(catalog.tracks.reduce((n, track) => n + track.tags.length, 0)).toBe(1134);
    expect(catalog.tracks.filter((track) => track.film_number === null)).toHaveLength(84);
    expect(catalog.source.revision).toBe("0c1e594677496cbf36c9126c7467c295e17c25e7");
    expect(new Set(catalog.tags.map((tag) => tag.tag_category))).toEqual(new Set(CATEGORIES));
    expect(filterTracks(catalog, "", {})).toEqual(catalog.tracks);
  });
  it("searches case-insensitively and intersects tag categories", () => {
    const results = filterTracks(catalog, "shire", { Mood: 101, Region: 301 });
    expect(results.length).toBeGreaterThan(0);
    expect(results).toEqual(catalog.tracks.filter((track) =>
      track.track_name.toLowerCase().includes("shire") && track.tags.includes(101) && track.tags.includes(301),
    ));
    expect(filterTracks(catalog, "no such track", {})).toEqual([]);
  });
  it("rejects duplicate IDs, unsafe paths and invalid associations", () => {
    expect(() => CatalogSchema.parse({ ...catalog, tracks: [...catalog.tracks, catalog.tracks[0]] })).toThrow("Duplicate");
    expect(() => CatalogSchema.parse({ ...catalog, tracks: [{ ...catalog.tracks[0], path: "../audio.mp3" }] })).toThrow("safe relative");
    expect(() => CatalogSchema.parse({ ...catalog, tracks: [{ ...catalog.tracks[0], tags: [999] }] })).toThrow("Invalid tag");
    expect(() => CatalogSchema.parse({ ...catalog, tracks: [{ ...catalog.tracks[0], tags: [101, 101] }] })).toThrow("Invalid tag");
  });
  it("has English and Spanish labels for every source category and tag", () => {
    for (const messages of [en, es]) {
      for (const category of CATEGORIES) expect(messages.soundboard.categories[category]).toBeTruthy();
      for (const tag of catalog.tags) expect(messages.soundboard.tags[tag.tag_id]).toBeTruthy();
    }
  });
});
