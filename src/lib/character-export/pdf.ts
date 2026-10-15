import fontkit from "@pdf-lib/fontkit";
import { PDFDict, PDFDocument, PDFName, PDFTextField, TextAlignment, drawCheckMark, layoutMultilineText, rgb, type PDFFont } from "pdf-lib";
import { createClient } from "@/lib/supabase/client";
import type { CharacterExportData, ExportSection } from "./data";
import { CHECK_FIELDS, CharacterExportError, EXPORT_FONT, TEMPLATE_BUCKET, TEMPLATES, TEXT_FIELDS, type TemplateId } from "./templates";

const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 11;

export async function verifyTemplateBytes(bytes: Uint8Array<ArrayBuffer>, template: TemplateId) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const actual = Array.from(hash, (value) => value.toString(16).padStart(2, "0")).join("");
  if (actual !== TEMPLATES[template].sha256) throw new CharacterExportError("template");
}

function checkGlyphs(text: string, supported: Set<number>) {
  for (const char of text) {
    const code = char.codePointAt(0)!;
    if (char !== "\n" && char !== "\r" && char !== "\t" && !supported.has(code)) throw new CharacterExportError("glyph");
  }
}

function normalizeText(text: string) {
  return text.normalize("NFC").replace(/\r\n?/g, "\n").replace(/\t/g, "    ");
}

function fittingSize(field: PDFTextField, value: string, font: PDFFont): number | undefined {
  const widget = field.acroField.getWidgets()[0];
  const { width, height } = widget.getRectangle();
  const inset = (widget.getBorderStyle()?.getWidth() ?? 0) + 1;
  const bounds = { x: inset, y: inset, width: width - inset * 2, height: height - inset * 2 };
  for (let size = MAX_FONT_SIZE; size >= MIN_FONT_SIZE; size -= 0.5) {
    if (field.isMultiline()) {
      const layout = layoutMultilineText(value, { font, fontSize: size, alignment: TextAlignment.Left, bounds });
      if (layout.lines.every((line) => line.width <= bounds.width && line.y >= bounds.y)) return size;
    } else if (!value.includes("\n") && font.widthOfTextAtSize(value, size) <= bounds.width && font.heightAtSize(size) <= bounds.height) return size;
  }
}

export function wrapContinuation(text: string, font: PDFFont, width: number, size: number): string[] {
  const lines: string[] = [];
  for (const paragraph of normalizeText(text).split("\n")) {
    if (!paragraph) { lines.push(""); continue; }
    let line = "";
    // Break even unspaced notes without dropping characters or whitespace.
    for (const character of paragraph) {
      if (font.widthOfTextAtSize(line + character, size) > width) {
        if (!line) throw new CharacterExportError("generate");
        const space = line.lastIndexOf(" ");
        if (space > 0) {
          lines.push(line.slice(0, space + 1));
          line = line.slice(space + 1);
        } else {
          lines.push(line);
          line = "";
        }
      }
      line += character;
    }
    lines.push(line);
  }
  return lines;
}

export async function renderCharacterPdf(data: CharacterExportData, templateBytes: Uint8Array, fontBytes: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const doc = await PDFDocument.load(templateBytes);
  const form = doc.getForm();
  if (doc.getPageCount() !== 1 || form.getFields().length !== TEXT_FIELDS.length + CHECK_FIELDS.length + 1) throw new CharacterExportError("template");
  const size = doc.getPage(0).getSize();
  if (Math.abs(size.width - 790.866) > 1 || Math.abs(size.height - 612.283) > 1) throw new CharacterExportError("template");
  for (const field of TEXT_FIELDS) form.getTextField(field);
  for (const field of CHECK_FIELDS) form.getCheckBox(field);
  form.getButton("Character Portrait");
  if (Object.keys(data.text).some((field) => !TEXT_FIELDS.includes(field)) || Object.keys(data.checks).some((field) => !CHECK_FIELDS.includes(field))) {
    throw new CharacterExportError("data");
  }

  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(fontBytes, { subset: false });
  const supported = new Set(font.getCharacterSet());
  for (const value of [data.name, data.continuation, data.seeContinuation, ...Object.values(data.text).flatMap((entry) => [entry.label, entry.value]), ...data.sections.flatMap((entry) => [entry.label, entry.value])]) {
    checkGlyphs(normalizeText(value), supported);
  }

  // PDF readers need the complete font in AcroForm resources to edit fields after download.
  const resources = form.acroForm.dict.lookupMaybe(PDFName.of("DR"), PDFDict) ?? doc.context.obj({});
  const fonts = resources.lookupMaybe(PDFName.of("Font"), PDFDict) ?? doc.context.obj({});
  fonts.set(PDFName.of(font.name), font.ref);
  resources.set(PDFName.of("Font"), fonts);
  form.acroForm.dict.set(PDFName.of("DR"), resources);

  const overflow: ExportSection[] = [];
  for (const fieldName of TEXT_FIELDS) {
    const field = form.getTextField(fieldName);
    const entry = data.text[fieldName];
    const value = normalizeText(entry?.value ?? "");
    // These widgets overlap the Valour/Wisdom diamonds in the original templates.
    const pad = field.isMultiline() && (fieldName === "Rewards" || fieldName === "Virtues") ? "\n" : "";
    const fitted = fittingSize(field, value ? pad + value : "", font);
    if (fitted === undefined && entry) overflow.push({ label: entry.label, value });
    const displayed = fitted === undefined ? pad + data.seeContinuation : value ? pad + value : "";
    const fontSize = fitted ?? fittingSize(field, displayed, font);
    if (fontSize === undefined) throw new CharacterExportError("generate");
    field.disableReadOnly();
    field.setText(displayed);
    field.setFontSize(fontSize);
    for (const widget of field.acroField.getWidgets()) widget.setDefaultAppearance(`0 g /${font.name} ${fontSize} Tf`);
    field.updateAppearances(font);
  }
  for (const fieldName of CHECK_FIELDS) {
    const field = form.getCheckBox(fieldName);
    field.disableReadOnly();
    if (data.checks[fieldName]) field.check(); else field.uncheck();
    // Vector ticks avoid the originals' font-dependent glyphs without covering the printed diamonds.
    field.updateAppearances((_field, widget) => {
      const { width, height } = widget.getRectangle();
      const size = Math.min(width, height);
      return { normal: { on: drawCheckMark({ x: width / 2, y: height / 2, size: size * 0.55, thickness: size * 0.075, color: rgb(0, 0, 0) }), off: [] } };
    });
  }

  const sections = [...overflow, ...data.sections];
  if (sections.length) {
    const margin = 36;
    const lineHeight = 15;
    const width = size.width - margin * 2;
    let page = doc.addPage([size.width, size.height]);
    let y = size.height - margin;
    const line = (value: string, fontSize = 10) => {
      if (y < margin + lineHeight) {
        page = doc.addPage([size.width, size.height]);
        y = size.height - margin;
      }
      page.drawText(value, { x: margin, y, font, size: fontSize, color: rgb(0, 0, 0) });
      y -= lineHeight;
    };
    for (const header of wrapContinuation(`${data.name} - ${data.continuation}`, font, width, 12)) line(header, 12);
    line("");
    for (const section of sections) {
      for (const heading of wrapContinuation(section.label, font, width, 11)) line(heading, 11);
      for (const body of wrapContinuation(section.value, font, width, 10)) line(body);
      line("");
    }
  }
  doc.setTitle(data.name);
  doc.setProducer("The Red Book Companion");
  return new Uint8Array(await doc.save({ updateFieldAppearances: false }));
}

export async function generateCharacterPdf(data: CharacterExportData): Promise<Uint8Array<ArrayBuffer>> {
  const { data: blob, error } = await createClient().storage.from(TEMPLATE_BUCKET).download(TEMPLATES[data.template].file);
  if (error || !blob) throw new CharacterExportError("access");
  const templateBytes = new Uint8Array(await blob.arrayBuffer());
  await verifyTemplateBytes(templateBytes, data.template);
  const response = await fetch(EXPORT_FONT);
  if (!response.ok || response.redirected || response.headers.get("content-type")?.includes("text/html")) throw new CharacterExportError("font");
  return renderCharacterPdf(data, templateBytes, new Uint8Array(await response.arrayBuffer()));
}
