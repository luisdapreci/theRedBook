// Renders one PDF page to PNG for checking formatting the text extraction loses (underlines, icons).
// Usage: node scripts/render-pdf-page.mts "<pdf path>" <page> [out.png] [scale]
import { writeFile } from "node:fs/promises";
import { readFile } from "node:fs/promises";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const [file, pageArg, out = "page.png", scaleArg = "2"] = process.argv.slice(2);
const doc = await getDocument({ data: new Uint8Array(await readFile(file)), verbosity: 0 }).promise;
const page = await doc.getPage(Number(pageArg));
const viewport = page.getViewport({ scale: Number(scaleArg) });
const canvas = createCanvas(viewport.width, viewport.height);
await page.render({ canvas: canvas as never, canvasContext: canvas.getContext("2d") as never, viewport }).promise;
await writeFile(out, canvas.toBuffer("image/png"));
console.log(`${out}: ${viewport.width}x${viewport.height}`);
