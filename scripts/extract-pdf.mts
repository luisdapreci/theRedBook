// Dumps PDF text per page into content/_drafts/<slug>/ for manual review.
// Usage: node scripts/extract-pdf.mts [file-substring ...]   (no args = every PDF in source/)
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const SOURCE_DIR = process.env.SOURCE_DIR ?? path.join(ROOT, "source");
const OUT_DIR = path.join(ROOT, "content", "_drafts");

type TextItem = { str: string; hasEOL: boolean };

export function slugify(fileName: string): string {
  return fileName
    .replace(/\.pdf$/i, "")
    .replace(/^The One Ring\s*-\s*/i, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

async function extract(file: string) {
  const data = new Uint8Array(await readFile(path.join(SOURCE_DIR, file)));
  const task = getDocument({ data, useSystemFonts: true, verbosity: 0 });
  const doc = await task.promise;
  const pages: { page: number; text: string }[] = [];

  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    const text = (content.items as TextItem[])
      .map((it) => it.str + (it.hasEOL ? "\n" : ""))
      .join("")
      .replace(/[ \t]+\n/g, "\n")
      .trim();
    pages.push({ page: n, text });
  }

  const slug = slugify(file);
  await mkdir(OUT_DIR, { recursive: true });
  await writeFile(path.join(OUT_DIR, `${slug}.json`), JSON.stringify({ file, pages }, null, 1));
  await writeFile(
    path.join(OUT_DIR, `${slug}.txt`),
    pages.map((p) => `\n===== PDF PAGE ${p.page} =====\n${p.text}`).join("\n"),
  );
  console.log(`${file}: ${doc.numPages} pages -> ${slug}.{json,txt}`);
  await task.destroy();
}

async function main() {
  const filters = process.argv.slice(2).map((f) => f.toLowerCase());
  const files = (await readdir(SOURCE_DIR)).filter(
    (f) => f.toLowerCase().endsWith(".pdf") && (filters.length === 0 || filters.some((x) => f.toLowerCase().includes(x))),
  );
  if (files.length === 0) throw new Error(`No PDFs matched in ${SOURCE_DIR}`);
  for (const f of files) await extract(f);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
