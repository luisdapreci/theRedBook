import "server-only";
import { z } from "zod";
import maps from "../../content/maps.json";
import { BOOK_IDS } from "./books";
import { visibilitySchema } from "./schemas";
import { mapSourceSchema } from "./provenance";

/** Map images live in the private "maps" bucket as `<id>.webp` and `<id>-preview.webp` (scripts/build-maps.mts). */
export const mapSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  visibility: visibilitySchema,
  name: z.string(),
  es: z.object({ name: z.string().optional() }).optional(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  book: z.enum(BOOK_IDS).optional(),
  page: z.number().int().positive().optional(),
  source: mapSourceSchema,
});
export type MapInfo = z.infer<typeof mapSchema>;

let cached: MapInfo[] | undefined;
export function getMaps(): MapInfo[] {
  cached ??= mapSchema.array().parse(maps);
  return cached;
}
