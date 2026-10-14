import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { checkSourceLocation, mapSourceSchema, recordReviewSchema, sourceDocumentSchema, sourceRef, type SourceRef } from "@/content/provenance";
import documentData from "../content/provenance/documents.json";
import reviewData from "../content/provenance/reviews.json";
import maps from "../content/maps.json";
import { getCoreContent } from "@/content";
import { qualityDef, qualityFits } from "@/rules/treasure";

const root = resolve(import.meta.dirname, "..");
const documents = sourceDocumentSchema.array().parse(documentData);
const reviews = recordReviewSchema.array().parse(reviewData);
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const pointerPart = (part: string) => part.replace(/~/g, "~0").replace(/\//g, "~1");
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical) : isObject(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])])) : value;
const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
function atPointer(value: unknown, pointer: string): unknown {
  return pointer.split("/").slice(1).reduce<unknown>((parent, key) => {
    const token = key.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(parent)) return parent[Number(token)];
    if (isObject(parent)) return parent[token];
    throw new Error(`Invalid pointer ${pointer}`);
  }, value);
}

function contentFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    return entry.isDirectory() ? ["_drafts", "provenance"].includes(entry.name) ? [] : contentFiles(file) : entry.name.endsWith(".json") ? [file] : [];
  });
}

type RecordEntry = { file: string; pointer: string; value: Record<string, unknown>; sources: SourceRef[] };
const records: RecordEntry[] = [];
for (const file of contentFiles(join(root, "content"))) {
  const name = relative(join(root, "content"), file).split(sep).join("/");
  function visit(value: unknown, pointer = "") {
    if (Array.isArray(value)) return value.forEach((entry, index) => visit(entry, `${pointer}/${index}`));
    if (!isObject(value)) return;
    const source = isObject(value.source) && "book" in value.source ? sourceRef.parse(value.source) : undefined;
    const citations = Array.isArray(value.citations) && value.citations.every(isObject) ? sourceRef.array().parse(value.citations) : [];
    const alias = name !== "maps.json" && "book" in value && "page" in value ? sourceRef.parse(value) : undefined;
    if (source || citations.length || alias || (name === "maps.json" && typeof value.id === "string")) {
      records.push({ file: name, pointer, value, sources: source ? [source] : alias ? [alias] : citations });
    }
    for (const [key, child] of Object.entries(value)) if (!["source", "citations"].includes(key) && !alias) visit(child, `${pointer}/${pointerPart(key)}`);
  }
  visit(JSON.parse(readFileSync(file, "utf8")));
}

describe("F20 provenance integrity", () => {
  it("resolves every citation to one exact source file and valid PDF location", () => {
    expect(new Set(documents.map((document) => document.id)).size).toBe(documents.length);
    expect(new Set(documents.map((document) => document.file)).size).toBe(documents.length);
    let citations = 0;
    for (const record of records) {
      for (const source of record.sources) {
        for (const location of [source, ...(source.errata ?? []), ...(source.supersedes ?? []).map((previous) => previous.source)]) {
          const document = documents.find((document) => document.id === location.documentId);
          expect(document, `${record.file}#${record.pointer}: ${location.documentId}`).toBeDefined();
          expect(checkSourceLocation(location, document!), `${record.file}#${record.pointer}`).toEqual([]);
          citations++;
        }
      }
    }
    expect(citations).toBeGreaterThan(890);
  });

  it("rejects ambiguous documents, incorrect offsets and invalid page ranges", () => {
    const valid = { book: "core", documentId: "core-rulebook", page: 19, pageKind: "printed", pdfPage: 23 };
    expect(sourceRef.safeParse(valid).success).toBe(true);
    for (const invalid of [{ documentId: undefined }, { documentId: "" }, { pdfPage: 0 }, { pdfPage: undefined }, { endPage: 20 }, { endPage: 18, pdfEndPage: 22 }, { pageKind: "pdf" }]) {
      expect(sourceRef.safeParse({ ...valid, ...invalid }).success).toBe(false);
    }
    const document = documents.find((document) => document.id === "core-rulebook")!;
    for (const invalid of [{ documentId: "pregens" }, { book: "strider" as const }, { pdfPage: 24 }, { pdfPage: 999 }]) {
      expect(checkSourceLocation({ ...sourceRef.parse(valid), ...invalid }, document).length).toBeGreaterThan(0);
    }
    for (const file of ["../outside.pdf", "/absolute.pdf", "C:/outside.pdf", "dir\\file.pdf"]) {
      expect(sourceDocumentSchema.safeParse({ ...document, file }).success).toBe(false);
    }
  });

  it("uses the map manifest as the renderer's complete ordered source inventory", () => {
    for (const map of maps) {
      const source = mapSourceSchema.parse(map.source);
      const document = documents.find((document) => document.id === source.documentId)!;
      expect(document, map.id).toBeDefined();
      expect(source.pdfPages.length > 0, map.id).toBe(document.format === "pdf");
      for (const page of source.pdfPages) expect(page, map.id).toBeLessThanOrEqual(document.pageCount!);
      if ("book" in map) expect(map.book, map.id).toBe(document.book);
      if ("page" in map) expect(map.page! + document.printedPageOffset!, map.id).toBe(source.pdfPages[0]);
    }
    expect(maps.find((map) => map.id === "core-loremaster")?.source.pdfPages).toEqual([246, 247]);
    expect(maps.find((map) => map.id === "landmarks")?.source.pdfPages).toEqual([]);
    expect(mapSourceSchema.safeParse({ documentId: "core-rulebook", pdfPages: [246, 246] }).success).toBe(false);
  });

  it("distinguishes both Treasure Indexes and pregen files from their book families", () => {
    for (const record of records.filter((record) => record.file.startsWith("treasure-index/"))) {
      const source = record.sources[0];
      const erebor = record.value.text?.toString().includes("The Quest for Erebor");
      expect(source.documentId).toBe(`sample-magical-treasue-index-${erebor ? "erebor" : "lone-lands"}`);
      expect(source.pageKind).toBe("pdf");
    }
    for (const record of records.filter((record) => record.file.endsWith("/pregens.json"))) {
      expect(record.sources[0].documentId).toBe(record.file.startsWith("core/") ? "pregens" : "pregen-characters-starter-set");
    }
  });

  it("retains exact errata dependencies without silently changing the underlying rules", () => {
    const dagger = records.find((record) => record.file === "core/gear.json" && record.value.id === "dagger")!;
    expect(dagger.sources[0].errata).toEqual([{ book: "errata", documentId: "errata-and-faq", page: 1, pageKind: "pdf", pdfPage: 1 }]);
    const nameless = records.find((record) => record.file === "core/tables.json" && record.pointer === "/namelessThing")!;
    expect(nameless.sources[0].errata?.map((source) => source.pdfPage)).toEqual([3, 4]);
    const drummer = records.find((record) => record.file === "moria/adversaries.json" && record.value.id === "orc-drummer")!;
    expect(drummer.sources[0].errata?.[0]).toMatchObject({ documentId: "errata-and-faq", pdfPage: 3 });
  });

  it("records the approved Core-template adaptation without claiming printed Starter fidelity", () => {
    for (const id of ["starter-balin", "starter-bilbo"]) {
      const review = reviews.find((review) => review.file === "starter-set/pregens.json" && review.id === id)!;
      expect(review.status).toBe("adjudicated");
      expect(review.ruling).toMatchObject({ approvedBy: "user", fields: [expect.objectContaining({ path: "/virtues" })] });
      expect(review.recordDependencies).toHaveLength(3);
      expect(review.recordDependencies?.every((dependency) => dependency.file === "core/virtues.json")).toBe(true);
    }
  });

  it("records existing revision precedence without loading duplicate legacy rules", () => {
    const content = getCoreContent();
    const elves = content.cultures.find((culture) => culture.id === "high-elves")!;
    expect(elves.source.supersedes).toEqual([expect.objectContaining({ recordId: "high-elves", source: { book: "rivendell", documentId: "rivendell", page: 10, endPage: 11, pageKind: "printed", pdfPage: 12, pdfEndPage: 13 } })]);
    expect(content.cultures.filter((culture) => culture.id === "high-elves")).toHaveLength(1);
    for (const [id, page] of [["zoril", 35], ["usapthon", 36]] as const) {
      expect(content.adversaries.find((adversary) => adversary.id === id)?.source.supersedes).toEqual([expect.objectContaining({ recordId: id, source: expect.objectContaining({ documentId: "ruins-of-the-lost-realm", page, pdfPage: page + 4 }) })]);
    }
    expect(content.patrons.find((patron) => patron.id === "saruman")?.source.supersedes?.[0].source.pdfPage).toBe(45);
  });

  it("resolves Hollow Steel's bow discriminator as the Bows category, not one weapon ID", () => {
    const content = getCoreContent();
    const quality = qualityDef(content, "hollow-steel")!;
    for (const baseId of ["bow", "great-bow"]) expect(qualityFits(content, { slot: "weapon", baseId, craftsmanship: "numenorean" }, quality)).toBe(true);
    expect(qualityFits(content, { slot: "weapon", baseId: "spear", craftsmanship: "numenorean" }, quality)).toBe(false);
  });

  it("keeps an explicit, non-stale review outcome for every curated record", () => {
    const key = (entry: { file: string; pointer: string }) => `${entry.file}#${entry.pointer}`;
    expect(new Set(records.map(key)).size).toBe(records.length);
    expect(new Set(reviews.map(key)).size).toBe(reviews.length);
    expect(reviews.map(key).sort()).toEqual(records.map(key).sort());
    for (const record of records) {
      const review = reviews.find((review) => key(review) === key(record))!;
      expect(review.recordHash, key(record)).toBe(fingerprint(record.value));
      if (typeof record.value.id === "string") expect(review.id, key(record)).toBe(record.value.id);
      const dependencies = new Set(record.sources.flatMap((source) => [source, ...(source.errata ?? []), ...(source.supersedes ?? []).map((previous) => previous.source)]).map((source) => source.documentId));
      const relatedKeys = new Set<string>();
      for (const dependency of review.recordDependencies ?? []) {
        expect(key(dependency), key(review)).not.toBe(key(review));
        expect(relatedKeys.has(key(dependency)), key(review)).toBe(false);
        relatedKeys.add(key(dependency));
        const target = records.find((candidate) => key(candidate) === key(dependency));
        expect(target, key(dependency)).toBeDefined();
        expect(dependency.recordHash, key(dependency)).toBe(fingerprint(target!.value));
        for (const source of target!.sources.flatMap((source) => [source, ...(source.errata ?? []), ...(source.supersedes ?? []).map((previous) => previous.source)])) dependencies.add(source.documentId);
      }
      if (record.file === "maps.json") dependencies.add(mapSourceSchema.parse(record.value.source).documentId);
      for (const evidence of review.evidence) dependencies.add(evidence.documentId);
      expect(review.sourceHashes.map((source) => source.documentId).sort(), key(record)).toEqual([...dependencies].sort());
      for (const source of review.sourceHashes) expect(source.sha256, key(record)).toBe(documents.find((document) => document.id === source.documentId)?.sha256);
      for (const evidence of review.evidence) {
        const document = documents.find((document) => document.id === evidence.documentId);
        expect(document, key(record)).toBeDefined();
        expect(evidence.sha256, key(record)).toBe(document!.sha256);
        expect(evidence.pdfPages.length > 0, key(record)).toBe(document!.format === "pdf");
        expect(new Set(evidence.pdfPages).size, key(record)).toBe(evidence.pdfPages.length);
        for (const page of evidence.pdfPages) expect(page, key(record)).toBeLessThanOrEqual(document!.pageCount!);
      }
      for (const field of review.ruling?.fields ?? []) expect(atPointer(record.value, field.path), `${key(record)}${field.path}`).toEqual(field.value);
    }
    console.info("F20 record review outcomes", Object.fromEntries(["verified", "adjudicated", "discrepancy", "unresolved", "unreviewed"].map((status) => [status, reviews.filter((review) => review.status === status).length])));
  });

  it("keeps approved rulings separate from source verification", () => {
    const review = reviews.find((review) => review.status === "adjudicated")!;
    expect(review).toBeDefined();
    expect(recordReviewSchema.safeParse(review).success).toBe(true);
    expect(recordReviewSchema.safeParse({ ...review, ruling: undefined }).success).toBe(false);
    expect(recordReviewSchema.safeParse({ ...review, status: "verified" }).success).toBe(false);
    expect(recordReviewSchema.safeParse({ ...review, ruling: { ...review.ruling, approvedBy: "assistant" } }).success).toBe(false);
  });

  it("binds every verified reference alias to its independently reviewed target", () => {
    const aliases = reviews.filter((review) => review.file === "starter-set/references.json");
    expect(aliases).toHaveLength(30);
    for (const review of aliases) {
      expect(review.status, review.pointer).toBe("verified");
      expect(review.recordDependencies, review.pointer).toHaveLength(1);
      const dependency = review.recordDependencies![0];
      const target = records.find((record) => record.file === dependency.file && record.pointer === dependency.pointer)!;
      expect(dependency.recordHash).not.toBe(fingerprint({ ...target.value, name: "Changed target" }));
    }
  });

  it("does not equate source-location checks with verified rules accuracy", () => {
    const review = reviews.find((review) => review.status === "verified")!;
    expect(review).toBeDefined();
    for (const invalid of [{ method: "source-location" }, { method: "none" }, { checked: [] }, { evidence: [] }, { sourceHashes: [] }, { reviewer: "" }, { recordHash: "bad" }]) {
      expect(recordReviewSchema.safeParse({ ...review, ...invalid }).success).toBe(false);
    }
    expect(fingerprint({ field: 1 })).not.toBe(fingerprint({ field: 2 }));
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }));
  });

  it("records upstream limitations without inventing a printing or a resolved cross-reference", () => {
    const moria = documents.find((document) => document.id === "moria-through-the-doors-of-durin")!;
    expect(moria.printing).toBeNull();
    expect(moria.limitations).toEqual(expect.arrayContaining([expect.objectContaining({ id: "unresolved-page-xx", kind: "upstream-reference", pdfPages: expect.arrayContaining([11, 189]) })]));
  });
});

it.skipIf(!existsSync(join(root, "source")))("local F20 source identities: all supplied PDFs/images match the frozen hashes and pagination", async () => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  for (const document of documents) {
    const bytes = readFileSync(join(root, "source", ...document.file.split("/")));
    expect(createHash("sha256").update(bytes).digest("hex"), document.file).toBe(document.sha256);
    if (document.format !== "pdf") continue;
    const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
    try {
      expect((await task.promise).numPages, document.id).toBe(document.pageCount);
    } finally {
      await task.destroy();
    }
  }
}, 120000);
