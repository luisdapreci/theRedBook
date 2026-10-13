// Finds underlined text items on a PDF page by scanning rendered pixels below each item's baseline.
// Usage: node scripts/underlines.mts "<pdf path>" <page> [filter regex]
import { readFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const [file, pageArg, filter = "^[A-Z]{3,}"] = process.argv.slice(2);
const scale = 3;
const doc = await getDocument({ data: new Uint8Array(await readFile(file)), verbosity: 0 }).promise;
const page = await doc.getPage(Number(pageArg));
const viewport = page.getViewport({ scale });
const canvas = createCanvas(viewport.width, viewport.height);
const ctx = canvas.getContext("2d");
await page.render({ canvas: canvas as never, canvasContext: ctx as never, viewport }).promise;
const { data, width } = ctx.getImageData(0, 0, viewport.width, viewport.height);
const dark = (x: number, y: number) => {
  const i = (Math.round(y) * width + Math.round(x)) * 4;
  return 0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2] < 200;
};

const text = await page.getTextContent();
const re = new RegExp(filter);
for (const item of text.items) {
  if (!("str" in item) || !re.test(item.str.trim())) continue;
  const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
  const w = item.width * scale;
  const h = Math.abs(item.transform[3]) * scale;
  let best = 0;
  for (let dy = 1; dy <= h * 0.4; dy++) {
    let n = 0;
    for (let dx = 0; dx < w; dx++) if (dark(x + dx, y + dy)) n++;
    best = Math.max(best, n / Math.max(1, w));
  }
  let inside = 0;
  for (let dx = 0; dx < w; dx++) if (dark(x + dx, y - h * 0.35)) inside++;
  console.log(`${best.toFixed(2)}\t${(inside / Math.max(1, w)).toFixed(2)}\t${Math.round(x)},${Math.round(y)}\t${item.str}`);
}
