// Renders the maps in source/ to WebP (full size + preview) in content/_drafts/maps/ for upload to the private "maps" bucket.
// Usage: node scripts/build-maps.mts   then upload content/_drafts/maps/*.webp (see content/maps.json).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { createCanvas, loadImage, type Canvas, type Image } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "content", "_drafts", "maps");
const FULL = 6000;
const PREVIEW = 1600;

const MAPS = [
  { id: "eriador", file: "Imprimibles/The One Ring - Map of Eriador (Starter Set).pdf" },
  { id: "the-shire", file: "Imprimibles/The One Ring - Map of The Shire (Starter Set).pdf" },
  { id: "middle-earth", file: "Homebrew/The One Ring - Middle Earth Map.pdf" },
  { id: "landmarks", file: "Homebrew/TOR_Landmark_Loremaster_Map.png" },
  { id: "landmarks-merp", file: "Homebrew/TOR_Landmark_Loremaster_Map_with_MERP_additions.png" },
];

async function source(file: string): Promise<Image | Canvas> {
  const data = await readFile(path.join(ROOT, "source", file));
  if (!file.endsWith(".pdf")) return loadImage(data);
  const page = await (await getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise).getPage(1);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: FULL / Math.max(base.width, base.height) });
  const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
  await page.render({ canvas: canvas as never, canvasContext: canvas.getContext("2d") as never, viewport }).promise;
  return canvas;
}

function scaled(img: Image | Canvas, max: number) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = createCanvas(Math.round(img.width * k), Math.round(img.height * k));
  canvas.getContext("2d").drawImage(img as never, 0, 0, canvas.width, canvas.height);
  return canvas;
}

await mkdir(OUT, { recursive: true });
for (const m of MAPS) {
  const img = await source(m.file);
  const full = scaled(img, FULL);
  await writeFile(path.join(OUT, `${m.id}.webp`), await full.encode("webp", 82));
  await writeFile(path.join(OUT, `${m.id}-preview.webp`), await scaled(img, PREVIEW).encode("webp", 75));
  console.log(JSON.stringify({ id: m.id, width: full.width, height: full.height }));
}
