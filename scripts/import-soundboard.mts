import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import { CatalogSchema } from "../src/lib/soundboard/catalog.ts";

export async function importCatalog(databasePath: string, revision: string) {
  const db = new DatabaseSync(databasePath, { readOnly: true });
  try {
    const tracks = db.prepare("SELECT * FROM Tracks ORDER BY film_number, disc_number, track_number, track_id").all();
    const tags = db.prepare("SELECT * FROM Tags ORDER BY tag_id").all();
    const links = db.prepare("SELECT track_id, tag_id FROM TrackTags ORDER BY track_id, tag_id").all();
    const trackIds = new Set(tracks.map((track) => track.track_id));
    for (const link of links) {
      if (!trackIds.has(link.track_id)) throw new Error(`Orphan tag association for track ${link.track_id}`);
    }
    return CatalogSchema.parse({
      source: {
        repository: "https://github.com/luisdapreci/TheOneRingSoundBoard",
        revision,
        sha256: createHash("sha256").update(await readFile(databasePath)).digest("hex"),
      },
      tracks: tracks.map((track) => ({
        ...track,
        path: typeof track.path === "string" ? track.path.replace(/\\/g, "/").replace(/^\/+/, "").normalize("NFC") : track.path,
        tags: links.filter((link) => link.track_id === track.track_id).map((link) => link.tag_id),
      })),
      tags,
    });
  } finally {
    db.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const [, , database, revision] = process.argv;
  if (!database || !revision) throw new Error("Usage: node scripts\\import-soundboard.mts <SQLite path> <upstream commit SHA>");
  const catalog = await importCatalog(database, revision);
  const destination = path.resolve(import.meta.dirname, "..", "content", "soundboard", "catalog.json");
  await mkdir(path.dirname(destination), { recursive: true });
  await writeFile(destination, `${JSON.stringify(catalog, null, 2)}\n`);
  console.log(`Imported ${catalog.tracks.length} tracks, ${catalog.tags.length} tags and ${catalog.tracks.reduce((n, track) => n + track.tags.length, 0)} associations.`);
  const incomplete = catalog.tracks.filter((track) => track.film_number === null || track.disc_number === null || track.track_number === null).length;
  if (incomplete) console.warn(`Preserved ${incomplete} tracks with incomplete source ordering metadata (NULL sorts first).`);
}
