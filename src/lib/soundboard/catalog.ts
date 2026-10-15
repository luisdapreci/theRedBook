import { z } from "zod";

export const CATEGORIES = ["Mood", "Race", "Region", "Scene"] as const;
export type Category = typeof CATEGORIES[number];
const TAG_IDS = [101, 102, 103, 104, 105, 201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211,
  301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 311, 312, 313, 314, 315, 316,
  401, 402, 403, 404, 405, 406, 407, 408, 409, 410, 411, 412] as const;

export function normalizePath(path: string): string {
  return path.normalize("NFC").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "").toLowerCase();
}

const relativePath = z.string().min(1).refine((value) =>
  !value.includes("\\") && !value.startsWith("/") && !value.includes(":") &&
  !value.split("/").some((part) => !part || part === "." || part === ".."),
"Expected a safe relative audio path");
const orderNumber = z.number().int().positive().nullable();
const TrackSchema = z.object({
  track_id: z.number().int().positive(),
  track_name: z.string().min(1),
  film_name: z.string().min(1).nullable(),
  film_number: orderNumber,
  disc_number: orderNumber,
  track_number: orderNumber,
  path: relativePath,
  tags: z.array(z.number().int().positive()),
});
export const CatalogSchema = z.object({
  source: z.object({
    repository: z.url(),
    revision: z.string().regex(/^[a-f0-9]{40}$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  tracks: z.array(TrackSchema).min(1),
  tags: z.array(z.object({
    tag_id: z.literal(TAG_IDS),
    tag_name: z.string().min(1),
    tag_category: z.enum(CATEGORIES),
  })).min(1),
}).superRefine((catalog, ctx) => {
  const trackIds = new Set(catalog.tracks.map((track) => track.track_id));
  const tagIds = new Set<number>(catalog.tags.map((tag) => tag.tag_id));
  if (trackIds.size !== catalog.tracks.length || tagIds.size !== catalog.tags.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate catalog IDs" });
  }
  for (const track of catalog.tracks) {
    if (new Set(track.tags).size !== track.tags.length || track.tags.some((id) => !tagIds.has(id))) {
      ctx.addIssue({ code: "custom", message: `Invalid tag associations for track ${track.track_id}` });
    }
  }
});

export type Catalog = z.infer<typeof CatalogSchema>;
export type Track = Catalog["tracks"][number];

export function filterTracks(catalog: Catalog, search: string, filters: Partial<Record<Category, number>>) {
  const query = search.trim().toLowerCase();
  const tags = Object.values(filters);
  return catalog.tracks.filter((track) =>
    track.track_name.toLowerCase().includes(query) && tags.every((id) => track.tags.includes(id)),
  ).sort((a, b) =>
    (a.film_number ?? 0) - (b.film_number ?? 0) ||
    (a.disc_number ?? 0) - (b.disc_number ?? 0) ||
    (a.track_number ?? 0) - (b.track_number ?? 0) || a.track_id - b.track_id,
  );
}
