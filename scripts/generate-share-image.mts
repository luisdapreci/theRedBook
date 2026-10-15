import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createCanvas, GlobalFonts, loadImage } from "@napi-rs/canvas";

await Promise.all([
  ["Cinzel", "cinzel/Cinzel[wght].ttf"],
  ["EB Garamond", "ebgaramond/EBGaramond[wght].ttf"],
].map(async ([family, path]) => {
  const response = await fetch(`https://raw.githubusercontent.com/google/fonts/main/ofl/${path}`, {
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) {
    throw new Error(`Could not download ${family}: HTTP ${response.status}`);
  }
  if (!GlobalFonts.register(Buffer.from(await response.arrayBuffer()), family)) {
    throw new Error(`Could not register ${family}`);
  }
}));
const icon = await loadImage(fileURLToPath(new URL("../public/icons/icon-512.png", import.meta.url)));

const canvas = createCanvas(1200, 630);
const ctx = canvas.getContext("2d");
ctx.fillStyle = "#fffdee";
ctx.fillRect(0, 0, 1200, 630);
ctx.strokeStyle = "#ac473d";
ctx.lineWidth = 4;
ctx.strokeRect(24, 24, 1152, 582);
ctx.strokeStyle = "#b08d3c";
ctx.lineWidth = 2;
ctx.strokeRect(42, 42, 1116, 546);

ctx.drawImage(icon, 80, 115, 400, 400);
ctx.strokeStyle = "#b08d3c";
ctx.lineWidth = 1;
ctx.beginPath();
ctx.moveTo(510, 153);
ctx.lineTo(510, 477);
ctx.stroke();

ctx.fillStyle = "#ac473d";
ctx.font = '28px "Cinzel"';
ctx.fillText("The One Ring", 550, 211);
ctx.fillStyle = "#7a1712";
ctx.font = '68px "Cinzel"';
ctx.fillText("Red Book", 546, 304);
ctx.font = '43px "Cinzel"';
ctx.fillText("Companion", 550, 366);
ctx.fillStyle = "#b08d3c";
ctx.fillRect(550, 403, 110, 2);
ctx.fillStyle = "#2b2118";
ctx.font = '30px "EB Garamond"';
ctx.fillText("Your fellowship. Your adventures.", 550, 457);

const output = new URL("../public/share-preview.png", import.meta.url);
await writeFile(output, canvas.toBuffer("image/png"));
console.log(`${fileURLToPath(output)}: 1200x630`);
