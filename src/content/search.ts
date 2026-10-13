import type { CoreContent, LoreEntry, Tables } from "./schemas";
import type { BookId } from "./books";

export const ENTRY_KINDS = ["culture", "calling", "virtue", "reward", "feature", "patron", "adversary", "gear", "item", "table", "lore"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export type CompendiumEntry = {
  key: string;
  kind: EntryKind;
  title: string;
  text: string;
  /** Lore sub-kind, adversary family, weapon proficiency... */
  detail?: string;
  source: { book: BookId; page: number };
};

type Named = { id: string; name: string; text?: string; source: { book: BookId; page: number } };
const entry = (kind: EntryKind, x: Named, text = x.text ?? "", detail?: string): CompendiumEntry => ({
  key: `${kind}:${x.id}`,
  kind,
  title: x.name,
  text,
  detail,
  source: x.source,
});

/** Everything the Compendium can show, flattened into searchable entries. */
export function compendiumEntries(content: CoreContent, tables: Tables, lore: LoreEntry[]): CompendiumEntry[] {
  return [
    ...content.cultures.map((c) =>
      entry("culture", c, [`${c.blessing.name}: ${c.blessing.text}`, ...c.limitations.map((l) => `${l.name}: ${l.text}`)].join(" ")),
    ),
    ...content.callings.map((c) => entry("calling", c, `${c.text} ${c.feature.name}. ${c.shadowPath.name}.`)),
    ...content.virtues.map((v) => entry("virtue", v, v.text, v.culture ?? undefined)),
    ...content.rewards.map((r) => entry("reward", r)),
    ...content.enchantedRewards.map((r) => entry("reward", { ...r, id: `enchanted-${r.id}` })),
    ...content.distinctiveFeatures.map((f) => entry("feature", f)),
    ...content.patrons.map((p) => entry("patron", p, `${p.text} ${p.agenda}`)),
    ...content.adversaries.map((a) =>
      entry("adversary", a, [a.features.join(", "), ...a.attacks.map((x) => x.name), ...a.abilities.map((x) => `${x.name}: ${x.text}`)].join(". "), a.family),
    ),
    ...content.weapons.map((w) => entry("gear", { ...w, id: `weapon-${w.id}` }, "", "weapon")),
    ...content.armour.map((a) => entry("gear", { ...a, id: `armour-${a.id}` }, "", "armour")),
    ...content.shields.map((s) => entry("gear", { ...s, id: `shield-${s.id}` }, "", "shield")),
    ...content.curses.map((c) => entry("item", c, c.text, "curse")),
    ...content.treasures.map((x) => entry("item", x, [x.text, x.curse].filter(Boolean).join(" "), x.kind)),
    ...content.famousItems.map((x) => entry("item", { ...x, id: `famous-${x.id}` }, x.text, "famous")),
    ...tables.encounters.map((t) => entry("table", t, [t.gandalf, ...t.rows, t.eye].map((r) => r.name).filter((n, i, a) => a.indexOf(n) === i).join(", "))),
    ...lore.map((l) => ({ key: `lore:${l.id}`, kind: "lore" as const, title: l.title, text: l.summary, detail: l.kind, source: l.source })),
  ];
}

const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Entries matching every word of the query (title matches first), optionally filtered by kind and book. */
export function searchCompendium(entries: CompendiumEntry[], q: string, filter: { kind?: EntryKind; book?: BookId } = {}, limit = 60) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  const scored = entries.flatMap((e) => {
    if (filter.kind && e.kind !== filter.kind) return [];
    if (filter.book && e.source.book !== filter.book) return [];
    const title = fold(e.title);
    const all = `${title} ${fold(e.text)} ${fold(e.detail ?? "")}`;
    if (!words.every((w) => all.includes(w))) return [];
    const score = words.filter((w) => title.includes(w)).length;
    return [{ e, score }];
  });
  scored.sort((a, b) => b.score - a.score || a.e.title.localeCompare(b.e.title));
  return { total: scored.length, results: scored.slice(0, limit).map((s) => s.e) };
}
