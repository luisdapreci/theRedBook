import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { mkdtemp, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { importCatalog } from "./import-soundboard.mts";

let folder: string;
let database: string;
const revision = "0c1e594677496cbf36c9126c7467c295e17c25e7";
beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "soundboard-import-"));
  database = path.join(folder, "catalog.db");
  const db = new DatabaseSync(database);
  db.exec(`
    CREATE TABLE Tracks(track_id INTEGER, track_name TEXT, film_name TEXT, film_number INTEGER, disc_number INTEGER, track_number INTEGER, path TEXT);
    CREATE TABLE Tags(tag_id INTEGER, tag_name TEXT, tag_category TEXT);
    CREATE TABLE TrackTags(track_id INTEGER, tag_id INTEGER);
    INSERT INTO Tracks VALUES (1, 'Test', NULL, NULL, NULL, NULL, '\\Album\\Test.mp3');
    INSERT INTO Tags VALUES (101, 'Calm & Peaceful', 'Mood');
    INSERT INTO TrackTags VALUES (1, 101);
  `);
  db.close();
});
afterEach(async () => {
  await rm(database);
  await rmdir(folder);
});
describe("metadata importer", () => {
  it("is deterministic and preserves every source value apart from path separators", async () => {
    const catalog = await importCatalog(database, revision);
    expect(catalog).toEqual(await importCatalog(database, revision));
    expect(catalog.tracks).toEqual([{
      track_id: 1, track_name: "Test", film_name: null, film_number: null,
      disc_number: null, track_number: null, path: "Album/Test.mp3", tags: [101],
    }]);
    expect(catalog.source.sha256).toMatch(/^[a-f0-9]{64}$/);
  });
  it.each([
    "INSERT INTO TrackTags VALUES (2, 101)",
    "INSERT INTO TrackTags VALUES (1, 999)",
    "INSERT INTO TrackTags VALUES (1, 101)",
    "UPDATE Tracks SET path = '..\\Test.mp3'",
    "UPDATE Tracks SET track_number = -1",
  ])("rejects malformed data: %s", async (sql) => {
    const db = new DatabaseSync(database);
    db.exec(sql);
    db.close();
    await expect(importCatalog(database, revision)).rejects.toThrow();
  });
});
