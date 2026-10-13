// Renders the maps in source/ to WebP (full size + preview) in content/_drafts/maps/ for upload to the private "maps" bucket.
// Usage: node scripts/build-maps.mts [id ...]   then upload content/_drafts/maps/*.webp (see content/maps.json).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, loadImage, type Canvas, type Image } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "content", "_drafts", "maps");
const WASM = new URL("../node_modules/pdfjs-dist/wasm/", import.meta.url).href;
const FULL = 6000;
const PREVIEW = 1600;

/** `pages` is one PDF page, or the left and right halves of a double-page spread. */
const MAPS: { id: string; file: string; pages?: number[] }[] = [
  { id: "eriador", file: "Imprimibles/The One Ring - Map of Eriador (Starter Set).pdf" },
  { id: "the-shire", file: "Imprimibles/The One Ring - Map of The Shire (Starter Set).pdf" },
  { id: "middle-earth", file: "Homebrew/The One Ring - Middle Earth Map.pdf" },
  { id: "landmarks", file: "Homebrew/TOR_Landmark_Loremaster_Map.png" },
  { id: "landmarks-merp", file: "Homebrew/TOR_Landmark_Loremaster_Map_with_MERP_additions.png" },
  { id: "core-loremaster", file: "The One Ring - Core Rulebook .pdf", pages: [246, 247] },
  { id: "core-sketch", file: "The One Ring - Core Rulebook .pdf", pages: [209] },
  { id: "moria", file: "The One Ring - Moria Through The Doors of Durin.pdf", pages: [2, 3] },
  { id: "three-rings-loremaster", file: "The One Ring - Realms of the Three Rings.pdf", pages: [138, 139] },
  { id: "white-wizard", file: "The One Ring - Hands of the White Wizard.pdf", pages: [2, 3] },
  { id: "white-wizard-loremaster", file: "The One Ring - Hands of the White Wizard.pdf", pages: [150, 151] },
  { id: "ruins-endpaper", file: "The One Ring - Ruins of the Lost Realm.pdf", pages: [2, 3] },
  { id: "ruins-loremaster", file: "The One Ring - Ruins of the Lost Realm.pdf", pages: [126, 127] },
  { id: "lone-lands-loremaster", file: "The One Ring - Tales from the Lone-Lands.pdf", pages: [118, 119] },
  { id: "isle-of-the-mother", file: "The One Ring - Tales from the Lone-Lands.pdf", pages: [39] },
  { id: "ruined-tower", file: "The One Ring - Tales from the Lone-Lands.pdf", pages: [55] },
  { id: "amon-guruthos", file: "The One Ring - Tales from the Lone-Lands.pdf", pages: [109] },
  { id: "shire-hobbit-tales", file: "The One Ring - Hobbit Tales.pdf", pages: [2, 3] },
  { id: "shire-line", file: "The One Ring - Hobbit Tales.pdf", pages: [21] },
  { id: "westfarthing", file: "The One Ring - Hobbit Tales.pdf", pages: [22] },
  { id: "eastfarthing", file: "The One Ring - Hobbit Tales.pdf", pages: [40] },
];

async function renderPages(data: Buffer, pages: number[]): Promise<Canvas> {
  const doc = await getDocument({ data: new Uint8Array(data), verbosity: 0, wasmUrl: WASM }).promise;
  const first = (await doc.getPage(pages[0])).getViewport({ scale: 1 });
  const scale = FULL / Math.max(first.width * pages.length, first.height);
  const parts: Canvas[] = [];
  for (const n of pages) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale });
    const c = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
    await page.render({ canvas: c as never, canvasContext: c.getContext("2d") as never, viewport }).promise;
    parts.push(c);
  }
  const out = createCanvas(parts.reduce((w, c) => w + c.width, 0), Math.max(...parts.map((c) => c.height)));
  let x = 0;
  for (const c of parts) {
    out.getContext("2d").drawImage(c, x, 0);
    x += c.width;
  }
  return out;
}

async function source(m: (typeof MAPS)[number]): Promise<Image | Canvas> {
  const data = await readFile(path.join(ROOT, "source", m.file));
  return m.file.endsWith(".pdf") ? renderPages(data, m.pages ?? [1]) : loadImage(data);
}

function scaled(img: Image | Canvas, max: number) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = createCanvas(Math.round(img.width * k), Math.round(img.height * k));
  canvas.getContext("2d").drawImage(img as never, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const only = process.argv.slice(2);
await mkdir(OUT, { recursive: true });
for (const m of MAPS.filter((x) => only.length === 0 || only.includes(x.id))) {
  const img = await source(m);
  const full = scaled(img, FULL);
  await writeFile(path.join(OUT, `${m.id}.webp`), await full.encode("webp", 82));
  await writeFile(path.join(OUT, `${m.id}-preview.webp`), await scaled(img, PREVIEW).encode("webp", 75));
  console.log(JSON.stringify({ id: m.id, width: full.width, height: full.height }));
}
