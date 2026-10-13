// Prints each adversary stat block (from the name line to the end of its Fell Abilities) in a drafts text file.
// Usage: node scripts/stat-blocks.mts content/_drafts/<book>.txt [fromLine]
import { readFile } from "node:fs/promises";

const [file, from = "1"] = process.argv.slice(2);
const lines = (await readFile(file, "utf8")).split(/\r?\n/);
for (let i = Number(from) - 1; i < lines.length; i++) {
  if (lines[i].trim() !== "ATTRIBUTE LEVEL") continue;
  const start = Math.max(0, i - 3);
  let end = i + 14;
  while (end < lines.length && end < i + 60 && !/^===== PDF PAGE/.test(lines[end]) && !/^[A-Z][a-z]+( [A-Z][a-z’']+)*$/.test(lines[end]) && lines[end].trim() !== "ATTRIBUTE LEVEL") end++;
  console.log(`--- line ${i + 1}`);
  console.log(lines.slice(start, end).filter((l) => l.trim()).join("\n"));
}
