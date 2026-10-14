import { z } from "zod";
import { BOOK_IDS } from "./books";

const id = z.string().regex(/^[a-z0-9-]+$/);
const page = z.number().int().positive();
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const text = z.string().trim().min(1);
const pointer = z.string().regex(/^(\/([^~]|~[01])*)*$/);

export const sourceLocationSchema = z.object({
  book: z.enum(BOOK_IDS),
  documentId: id,
  document: text.optional(),
  page,
  pageKind: z.enum(["printed", "pdf"]),
  endPage: page.optional(),
  pdfPage: page,
  pdfEndPage: page.optional(),
}).superRefine((source, context) => {
  const length = (source.endPage ?? source.page) - source.page;
  const pdfLength = (source.pdfEndPage ?? source.pdfPage) - source.pdfPage;
  if (length < 0 || pdfLength < 0 || length !== pdfLength) {
    context.addIssue({ code: "custom", message: "Source ranges must be ordered and cover the same number of pages" });
  }
  if (source.pageKind === "pdf" && source.page !== source.pdfPage) {
    context.addIssue({ code: "custom", message: "PDF citations must use the same PDF page in both locations" });
  }
});

export const sourceRef = sourceLocationSchema.safeExtend({
  errata: z.array(sourceLocationSchema).min(1).optional(),
  supersedes: z.array(z.object({
    recordId: id,
    source: sourceLocationSchema,
    reason: text,
  })).min(1).optional(),
});
export type SourceRef = z.infer<typeof sourceRef>;

export const mapSourceSchema = z.object({
  documentId: id,
  // An empty list identifies the entire image, not an invented PDF page.
  pdfPages: z.array(page),
}).superRefine((source, context) => {
  if (new Set(source.pdfPages).size !== source.pdfPages.length) {
    context.addIssue({ code: "custom", message: "Duplicate map source page" });
  }
});

export const sourceDocumentSchema = z.object({
  id,
  book: z.enum(BOOK_IDS).optional(),
  title: text,
  file: text.refine((file) => !file.startsWith("/") && !file.includes("\\") && !file.includes(":") && file.split("/").every((part) => part !== "" && part !== "." && part !== ".."), "Expected a relative, portable source path"),
  sha256: hash,
  format: z.enum(["pdf", "png"]),
  pageCount: page.nullable(),
  // Null means the supplied file's printing has not been established.
  printing: text.nullable(),
  printedPageOffset: z.number().int().nullable(),
  limitations: z.array(z.object({
    id,
    kind: z.enum(["upstream-reference", "upstream-rule", "extraction", "edition"]),
    note: text,
    pdfPages: z.array(page),
  })),
}).superRefine((document, context) => {
  if ((document.format === "pdf") !== (document.pageCount !== null)) {
    context.addIssue({ code: "custom", message: "Only PDFs have a page count" });
  }
  for (const limitation of document.limitations) {
    if (limitation.pdfPages.some((page) => document.pageCount === null || page > document.pageCount)) {
      context.addIssue({ code: "custom", message: "Limitation refers outside the document" });
    }
  }
});
export type SourceDocument = z.infer<typeof sourceDocumentSchema>;

export const recordReviewSchema = z.object({
  file: text,
  pointer,
  id: text,
  recordHash: hash,
  sourceHashes: z.array(z.object({ documentId: id, sha256: hash })).min(1),
  status: z.enum(["verified", "adjudicated", "discrepancy", "unresolved", "unreviewed"]),
  reviewer: text,
  reviewedAt: z.iso.datetime(),
  method: z.enum(["pdf-text", "pdf-form", "pdf-visual", "image-visual", "source-location", "none"]),
  checked: z.array(text),
  notes: text,
  recordDependencies: z.array(z.object({ file: text, pointer, recordHash: hash })).min(1).optional(),
  ruling: z.object({
    approvedBy: z.literal("user"),
    recordedAt: z.iso.datetime(),
    rationale: text,
    fields: z.array(z.object({ path: pointer, value: z.json() })).min(1),
  }).optional(),
  corrections: z.array(z.object({
    path: pointer,
    value: z.json(),
    reason: text,
  })).min(1).optional(),
  evidence: z.array(z.object({
    documentId: id,
    sha256: hash,
    pdfPages: z.array(page),
  })),
}).superRefine((review, context) => {
  if (review.status === "verified" && (review.checked.length === 0 || review.evidence.length === 0 || review.method === "source-location" || review.method === "none")) {
    context.addIssue({ code: "custom", message: "Verified accuracy requires field-level review and source evidence, not just a location match" });
  }
  if ((review.status === "adjudicated") !== (review.ruling !== undefined)) {
    context.addIssue({ code: "custom", message: "User rulings must be recorded as adjudicated, never source-verified" });
  }
  if (review.status === "adjudicated" && (review.checked.length === 0 || review.evidence.length === 0)) {
    context.addIssue({ code: "custom", message: "Adjudication requires the reviewed source evidence and scope" });
  }
});

export function checkSourceLocation(source: z.infer<typeof sourceLocationSchema>, document: SourceDocument): string[] {
  const errors: string[] = [];
  if (source.documentId !== document.id || source.book !== document.book) errors.push("Source document/book mismatch");
  if (document.pageCount === null || (source.pdfEndPage ?? source.pdfPage) > document.pageCount) errors.push("Source page outside PDF");
  if (source.pageKind === "printed" && (document.printedPageOffset === null || source.pdfPage !== source.page + document.printedPageOffset)) errors.push("Printed/PDF offset mismatch");
  return errors;
}
