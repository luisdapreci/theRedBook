import "server-only";
import { coreContentSchema, guidesSchema, loreEntrySchema, tablesSchema, type CoreContent, type Guide, type LoreEntry, type Tables } from "./schemas";
import { BOOK_PARTS, type BookPart } from "./sources";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Arrays are concatenated across books and objects merged key by key; other values keep the first book's. */
export function mergeParts(parts: BookPart[]): BookPart {
  const out: BookPart = {};
  for (const part of parts) {
    for (const [key, value] of Object.entries(part)) {
      const prev = out[key];
      if (prev === undefined) out[key] = value;
      else if (Array.isArray(prev) && Array.isArray(value)) out[key] = [...prev, ...value];
      else if (isRecord(prev) && isRecord(value)) out[key] = mergeParts([prev, value]);
    }
  }
  return out;
}

const merged = mergeParts(BOOK_PARTS);
let cached: CoreContent | undefined;
let cachedTables: Tables | undefined;
let cachedLore: LoreEntry[] | undefined;
let cachedGuides: Guide[] | undefined;

export function getGuides(): Guide[] {
  cachedGuides ??= guidesSchema.parse(merged.guides ?? []);
  return cachedGuides;
}

/** Server-only: book content never ships in public JS chunks, only as props on authenticated pages. */
export function getCoreContent(): CoreContent {
  if (!cached) {
    const content = coreContentSchema.parse(merged);
    for (const f of content.distinctiveFeatures) {
      for (const c of content.cultures) if (f.cultures.includes(c.id) && !c.distinctiveFeatures.includes(f.id)) c.distinctiveFeatures.push(f.id);
    }
    cached = content;
  }
  return cached;
}

/** Random tables, kept out of CoreContent so the sheet and campaign pages don't carry them. */
export function getTables(): Tables {
  cachedTables ??= tablesSchema.parse(merged.tables);
  return cachedTables;
}

/** Lore summaries for the Compendium; never sent wholesale to the client. */
export function getLore(): LoreEntry[] {
  cachedLore ??= loreEntrySchema.array().parse(merged.lore ?? []);
  return cachedLore;
}
