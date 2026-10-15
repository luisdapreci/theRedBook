// Fails if book text from content/ appears in the public bundle (.next/static). Run after `next build`.
// Usage: node scripts/leak-check.mts
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { CatalogSchema } from "../src/lib/soundboard/catalog.ts";

const ROOT = path.resolve(import.meta.dirname, "..");
const PROSE_KEYS = new Set(["text", "summary", "agenda"]);

async function files(dir: string, keep: (f: string) => boolean): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== "_drafts") out.push(...(await files(full, keep)));
    } else if (keep(entry.name)) out.push(full);
  }
  return out;
}

/** A distinctive 32-character slice from the middle of every long prose field. */
function phrases(value: unknown, key = "", acc: string[] = []): string[] {
  if (typeof value === "string" && PROSE_KEYS.has(key) && value.length >= 60) {
    const mid = Math.floor(value.length / 2) - 16;
    acc.push(value.slice(mid, mid + 32));
  } else if (Array.isArray(value)) for (const v of value) phrases(v, key, acc);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) phrases(v, k, acc);
  return acc;
}

async function main() {
  const sources = await files(path.join(ROOT, "content"), (f) => f.endsWith(".json"));
  const needles = (await Promise.all(sources.map(async (f) => phrases(JSON.parse(await readFile(f, "utf8")))))).flat();
  const soundboard = CatalogSchema.parse(JSON.parse(await readFile(path.join(ROOT, "content", "soundboard", "catalog.json"), "utf8")));
  needles.push(soundboard.source.sha256, ...soundboard.tracks.map((track) => track.path));
  const bundle = await files(path.join(ROOT, ".next", "static"), (f) => /\.(js|css|html|txt|json)$/.test(f));
  let hits = 0;
  for (const f of bundle) {
    const text = await readFile(f, "utf8");
    for (const n of needles)
      if (text.includes(n)) {
        hits++;
        console.error(`LEAK: "${n}" in ${path.relative(ROOT, f)}`);
      }
  }
  console.log(`Checked ${needles.length} phrases from ${sources.length} content files against ${bundle.length} public files: ${hits} leaks.`);
  if (hits) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
