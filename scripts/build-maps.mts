// Renders the maps in source/ to WebP (full size + preview) in content/_drafts/maps/ for upload to the private "maps" bucket.
// Usage: node scripts/build-maps.mts [id ...]   then upload content/_drafts/maps/*.webp (see content/maps.json).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { createCanvas, loadImage, type Canvas, type Image } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import maps from "../content/maps.json" with { type: "json" };
import documents from "../content/provenance/documents.json" with { type: "json" };

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "content", "_drafts", "maps");
const WASM = new URL("../node_modules/pdfjs-dist/wasm/", import.meta.url).href;
const FULL = 6000;
const PREVIEW = 1600;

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

async function source(m: (typeof maps)[number]): Promise<Image | Canvas> {
  const document = documents.find((document) => document.id === m.source.documentId);
  if (!document) throw new Error(`Unknown source document for map ${m.id}`);
  const pages = m.source.pdfPages;
  if (document.format === "pdf" ? pages.length === 0 || pages.some((page) => page < 1 || page > (document.pageCount ?? 0)) : pages.length !== 0) {
    throw new Error(`Invalid source pages for map ${m.id}`);
  }
  const data = await readFile(path.join(ROOT, "source", ...document.file.split("/")));
  if (createHash("sha256").update(data).digest("hex") !== document.sha256) throw new Error(`Source hash changed for map ${m.id}; review provenance before rendering`);
  return document.format === "pdf" ? renderPages(data, pages) : loadImage(data);
}

function scaled(img: Image | Canvas, max: number) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = createCanvas(Math.round(img.width * k), Math.round(img.height * k));
  canvas.getContext("2d").drawImage(img as never, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const only = process.argv.slice(2);
for (const id of only) if (!maps.some((map) => map.id === id)) throw new Error(`Unknown map ${id}`);
await mkdir(OUT, { recursive: true });
for (const m of maps.filter((x) => only.length === 0 || only.includes(x.id))) {
  const img = await source(m);
  const full = scaled(img, FULL);
  if (full.width !== m.width || full.height !== m.height) throw new Error(`Source dimensions changed for map ${m.id}; review the manifest`);
  await writeFile(path.join(OUT, `${m.id}.webp`), await full.encode("webp", 82));
  await writeFile(path.join(OUT, `${m.id}-preview.webp`), await scaled(img, PREVIEW).encode("webp", 75));
  console.log(JSON.stringify({ id: m.id, width: full.width, height: full.height }));
}
