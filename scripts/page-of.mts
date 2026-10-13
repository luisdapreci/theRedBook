// Prints the PDF page containing each given line of a drafts text file.
// Usage: node scripts/page-of.mts content/_drafts/<book>.txt 120 455 ...
import { readFile } from "node:fs/promises";

const [file, ...wanted] = process.argv.slice(2);
const lines = (await readFile(file, "utf8")).split(/\r?\n/);
let page = 0;
const pageAt: number[] = [];
for (const l of lines) {
  const m = /^===== PDF PAGE (\d+)/.exec(l);
  if (m) page = Number(m[1]);
  pageAt.push(page);
}
for (const w of wanted) console.log(`${w}: PDF ${pageAt[Number(w) - 1]}`);
