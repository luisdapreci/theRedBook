import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PDFDict, PDFDocument, PDFName, StandardFonts } from "pdf-lib";
import { createTranslator } from "next-intl";
import { getCoreContent } from "@/content";
import { getPregens, instantiatePregen } from "@/content/pregens";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { mapCharacterExport, type CharacterExportData } from "./data";
import { generateCharacterPdf, renderCharacterPdf, verifyTemplateBytes, wrapContinuation } from "./pdf";
import { CHECK_FIELDS, CharacterExportError, TEMPLATES, TEXT_FIELDS } from "./templates";

const download = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ storage: { from: () => ({ download }) } }) }));
const fontPath = join(process.cwd(), "public", "fonts", "NotoSans-Regular.ttf");
const source = join(process.cwd(), "source", "The One Ring Downloads", "The One Ring - Character Sheets");
const content = getCoreContent();
function sample(locale: "en" | "es" = "en") {
  const character = instantiatePregen(getPregens()[0].id)!;
  character.name = "Éowyn Númenor";
  const t = createTranslator({ locale, messages: locale === "en" ? en : es, onError: (error) => { throw error; } });
  return mapCharacterExport(character, content, locale, t);
}

async function syntheticTemplate() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([790.866, 612.283]);
  const form = doc.getForm();
  for (const name of TEXT_FIELDS) {
    const field = form.createTextField(name);
    field.addToPage(page, { x: 10, y: 50, width: 110, height: 18, borderWidth: 0 });
  }
  for (const name of CHECK_FIELDS) form.createCheckBox(name).addToPage(page, { x: 10, y: 10, width: 8, height: 8 });
  form.createButton("Character Portrait").addToPage("", page, { x: 10, y: 10, width: 20, height: 20 });
  return doc.save();
}

describe("editable PDF writer", () => {
  it.skipIf(!existsSync(join(source, TEMPLATES.men.file)))("rejects an HTML font response even when its status is 200", async () => {
    const original = await readFile(join(source, TEMPLATES.men.file));
    download.mockResolvedValueOnce({ data: new Blob([original]), error: null });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } })));
    try {
      const data = sample();
      data.template = "men";
      await expect(generateCharacterPdf(data)).rejects.toMatchObject({ code: "font" });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("fills/clears fields, embeds an editing font, paginates full notes, and survives edit/save/reopen", async () => {
    const data = sample();
    data.text.Name.value = "Éowyn";
    data.text["Current Hope"].value = "0";
    data.checks.Weary = true;
    const longText = "Unbroken".repeat(625);
    data.sections = [{ label: "Maximum notes", value: longText }];
    data.text["Notes 1"] = { label: "Long gear note", value: "Details ".repeat(40) };
    const result = await renderCharacterPdf(data, await syntheticTemplate(), await readFile(fontPath));
    const doc = await PDFDocument.load(result);
    const form = doc.getForm();
    expect(doc.getPageCount()).toBeGreaterThan(2);
    expect(form.getTextField("Name").getText()).toBe("Éowyn");
    expect(form.getTextField("Name").isReadOnly()).toBe(false);
    expect(form.getTextField("Current Hope").getText()).toBe("0");
    expect(form.getTextField("Notes 1").getText()).toBe("*");
    expect(form.getCheckBox("Weary").isChecked()).toBe(true);
    expect(form.getCheckBox("Weary").isReadOnly()).toBe(false);
    const fonts = form.acroForm.dict.lookup(PDFName.of("DR"), PDFDict).lookup(PDFName.of("Font"), PDFDict);
    expect(fonts.keys().some((key) => key.decodeText().includes("NotoSans"))).toBe(true);
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = getDocument({ data: result.slice(), verbosity: 0 });
    const independent = await task.promise;
    const text: string[] = [];
    for (let index = 2; index <= independent.numPages; index++) {
      const page = await independent.getPage(index);
      text.push((await page.getTextContent()).items.map((item) => "str" in item ? item.str : "").join(""));
    }
    expect(text.join("")).toContain(longText);
    await task.destroy();
    form.getTextField("Name").setText("Edited Hero");
    form.getCheckBox("Weary").uncheck();
    const edited = await PDFDocument.load(await doc.save());
    expect(edited.getForm().getTextField("Name").getText()).toBe("Edited Hero");
    expect(edited.getForm().getCheckBox("Weary").isChecked()).toBe(false);
  });

  it("preserves every character when wrapping spaces, newlines and long words", async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const paragraph = "longunbrokenword".repeat(20) + "   spaced text";
    const lines = wrapContinuation(paragraph, font, 80, 10);
    expect(lines.join("")).toBe(paragraph);
    expect(lines.every((line) => font.widthOfTextAtSize(line, 10) <= 80)).toBe(true);
    expect(wrapContinuation("a\n\nb", font, 80, 10)).toEqual(["a", "", "b"]);
  });

  it("rejects wrong templates, unsupported glyphs and inaccessible storage", async () => {
    const bytes = await syntheticTemplate();
    await expect(verifyTemplateBytes(new Uint8Array(bytes), "men")).rejects.toMatchObject({ code: "template" });
    const data = sample();
    data.sections.push({ label: "Emoji", value: "\u{1f9d9}" });
    await expect(renderCharacterPdf(data, bytes, await readFile(fontPath))).rejects.toMatchObject({ code: "glyph" });
    download.mockResolvedValueOnce({ data: null, error: new Error("denied") });
    await expect(generateCharacterPdf(sample())).rejects.toMatchObject({ code: "access" });
    const empty = await PDFDocument.create();
    empty.addPage();
    await expect(renderCharacterPdf(sample(), await empty.save(), await readFile(fontPath))).rejects.toBeInstanceOf(CharacterExportError);
  });
});

describe.each(Object.entries(TEMPLATES))("local original %s", (id, template) => {
  it.skipIf(!existsSync(join(source, template.file)))("validates identity, fills every checkbox and renders both languages", async () => {
    const original = new Uint8Array(await readFile(join(source, template.file)));
    for (const locale of ["en", "es"] as const) {
      const data: CharacterExportData = sample(locale);
      const templateId = (Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).find((key) => key === id)!;
      data.template = templateId;
      await verifyTemplateBytes(original, templateId);
      for (const [index, key] of CHECK_FIELDS.entries()) data.checks[key] = index % 2 === 0;
      const bytes = await renderCharacterPdf(data, original, await readFile(fontPath));
      const reopened = await PDFDocument.load(bytes);
      const form = reopened.getForm();
      for (const key of CHECK_FIELDS) expect(form.getCheckBox(key).isChecked(), key).toBe(data.checks[key]);
      expect(form.getTextField("Name").getText()).toBe(data.name);
      expect(form.getTextField("Name").isReadOnly()).toBe(false);
      const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      const { createCanvas } = await import("@napi-rs/canvas");
      const task = getDocument({ data: bytes.slice(), verbosity: 0 });
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = createCanvas(viewport.width, viewport.height);
      await page.render({ canvas: canvas as never, canvasContext: canvas.getContext("2d") as never, viewport }).promise;
      const annotations = await page.getAnnotations();
      expect(annotations.find((entry) => entry.fieldName === "Name")?.fieldValue).toBe(data.name);
      if (process.env.CHARACTER_PDF_EVIDENCE_DIR) {
        await writeFile(join(process.env.CHARACTER_PDF_EVIDENCE_DIR, `${id}-${locale}.pdf`), bytes);
        await writeFile(join(process.env.CHARACTER_PDF_EVIDENCE_DIR, `${id}-${locale}.png`), canvas.toBuffer("image/png"));
      }
      await task.destroy();
    }
  }, 30000);
});
