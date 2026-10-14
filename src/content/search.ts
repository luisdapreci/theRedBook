import type { CoreContent, LoreEntry, Tables } from "./schemas";
import type { BookId } from "./books";
import { fellAbilitySupport, type MechanicSupport } from "@/rules/fell-abilities";

export const ENTRY_KINDS = ["culture", "calling", "virtue", "reward", "feature", "patron", "adversary", "gear", "item", "table", "lore"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

export type CompendiumEntry = {
  key: string;
  kind: EntryKind;
  title: string;
  text: string;
  /** Lore sub-kind, adversary family, weapon proficiency... */
  detail?: string;
  source: { book: BookId; page: number; document?: string };
  relatedSources?: CompendiumEntry["source"][];
  mechanics?: { name: string; support: MechanicSupport }[];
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
  const entries: CompendiumEntry[] = [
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
      ({ ...entry("adversary", a, [
        `Attribute Level ${a.attributeLevel}; Endurance ${a.endurance}; Might ${a.might}; ${a.hateType} ${a.hate}; Parry ${a.parry}; Armour ${a.armour}d`,
        a.features.join(", "),
        ...a.attacks.map((attack) => `${attack.name} ${attack.rating} (${attack.damage}/${attack.injury}${attack.special.length ? `; ${attack.special.join(", ")}` : ""})`),
        ...a.abilities.map((ability) => `${ability.name}: ${ability.text}`),
      ].join(". "), a.family), mechanics: a.abilities.map((ability) => ({ name: ability.name, support: fellAbilitySupport(ability) })) }),
    ),
    ...content.weapons.map((weapon) => entry("gear", { ...weapon, id: `weapon-${weapon.id}` }, `Damage ${weapon.damage}; Injury ${weapon.injury ?? "none"}${weapon.injury2h ? ` / ${weapon.injury2h} two-handed` : ""}; Load ${weapon.load}; ${weapon.proficiency}; ${weapon.grip}${weapon.thrown ? "; throwable" : ""}${weapon.ranged ? "; ranged" : ""}`, "weapon")),
    ...content.armour.map((armour) => entry("gear", { ...armour, id: `armour-${armour.id}` }, `Protection ${armour.protection}d; Load ${armour.load}; ${armour.type}${armour.minStandard ? `; ${armour.minStandard}` : ""}`, "armour")),
    ...content.shields.map((shield) => entry("gear", { ...shield, id: `shield-${shield.id}` }, `Parry +${shield.parry}; Load ${shield.load}${shield.minStandard ? `; ${shield.minStandard}` : ""}`, "shield")),
    ...content.curses.map((c) => entry("item", c, c.text, "curse")),
    ...content.treasures.map((x) => entry("item", x, [x.text, x.curse].filter(Boolean).join(" "), x.kind)),
    ...content.famousItems.map((x) => entry("item", { ...x, id: `famous-${x.id}` }, x.text, "famous")),
    ...tables.encounters.map((table) => entry("table", table, [table.gandalf, ...table.rows, table.eye].map((row) => `${row.name}: ${row.text}`).join("; "))),
    ...tables.rolls.map((table) => entry("table", table, table.rows.map((row) => `${row.roll}: ${row.name}${row.text ? ` - ${row.text}` : ""}`).join("; "), table.group)),
    ...content.strider.patronQuests.map((table) => entry("table", {
      id: `strider-quests-${table.patronId}`,
      name: `Patron quests: ${content.patrons.find((patron) => patron.id === table.patronId)?.name ?? table.patronId}`,
      source: table.source,
    }, table.rows.map((row, index) => `${index + 1}: ${row}`).join("; "), "strider")),
    ...content.lifepaths.backstories.map((story) => entry("lore", { ...story, id: `backstory-${story.id}` }, story.text, story.culture)),
    ...content.lifepaths.majorEvents.map((event) => entry("lore", { ...event, id: `major-event-${event.id}` }, event.text, "lifepath")),
    ...lore.map((l) => ({ key: `lore:${l.id}`, kind: "lore" as const, title: l.title, text: l.summary, detail: [l.kind, l.region, ...l.tags].filter(Boolean).join(", "), source: l.source })),
  ];
  return entries.map((item) => ({ ...item, relatedSources: content.sourceAliases[item.key] ?? [] }));
}

const fold = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Entries matching every word of the query (title matches first), optionally filtered by kind and book. */
export function searchCompendium(entries: CompendiumEntry[], q: string, filter: { kind?: EntryKind; book?: BookId } = {}, limit = 60) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  const scored = entries.flatMap((e) => {
    if (filter.kind && e.kind !== filter.kind) return [];
    if (filter.book && e.source.book !== filter.book && !e.relatedSources?.some((source) => source.book === filter.book)) return [];
    const title = fold(e.title);
    const all = `${title} ${fold(e.text)} ${fold(e.detail ?? "")}`;
    if (!words.every((w) => all.includes(w))) return [];
    const score = words.filter((w) => title.includes(w)).length;
    return [{ e, score }];
  });
  scored.sort((a, b) => b.score - a.score || a.e.title.localeCompare(b.e.title));
  return { total: scored.length, results: scored.slice(0, limit).map((s) => s.e) };
}
