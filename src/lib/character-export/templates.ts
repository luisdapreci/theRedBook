import { COMBAT_PROFICIENCIES, SKILLS } from "@/rules/constants";

export const TEMPLATE_BUCKET = "character-sheet-templates";
export const TEMPLATE_VERSION = 1;
export const EXPORT_FONT = "/fonts/NotoSans-Regular.ttf";

export const TEMPLATES = {
  dwarf: { file: "TOR_Dwarf_Character_Sheet_fillable.pdf", sha256: "064a76c1219305b0f6ea2c3fb790acbe9d1b585751f66ecd9754a1007ffd3a08" },
  elf: { file: "TOR_Elf_Character_Sheet_fillable.pdf", sha256: "a08676d8341264833e1c474034af3fdd3049a52746a12dadda2073bd87777c19" },
  hobbit: { file: "TOR_Hobbit_Character_Sheet_fillable.pdf", sha256: "1223cd9ada02ed305447eea0074051006bab3c3d6566dca0b93fd516604d59be" },
  men: { file: "TOR_Men_Character_Sheet_fillable.pdf", sha256: "0100b7f085d5f2e303e4655fcf98bcaef55d31159ab572b3bb12ca997ec9e677" },
} as const;

export type TemplateId = keyof typeof TEMPLATES;
export type ExportErrorCode = "culture" | "data" | "template" | "access" | "font" | "glyph" | "generate";

export class CharacterExportError extends Error {
  constructor(readonly code: ExportErrorCode) {
    super(`Character PDF export: ${code}`);
  }
}

const CULTURE_TEMPLATES: Readonly<Record<string, TemplateId>> = {
  dwarves: "dwarf", "nogrod-belegost": "dwarf",
  elves: "elf", "high-elves": "elf", lorien: "elf", mirkwood: "elf",
  hobbits: "hobbit",
  bardings: "men", "men-of-bree": "men", rangers: "men", beornings: "men", woodmen: "men",
};

export function templateForCulture(cultureId: string): TemplateId {
  const template = Object.hasOwn(CULTURE_TEMPLATES, cultureId) ? CULTURE_TEMPLATES[cultureId] : undefined;
  if (!template) throw new CharacterExportError("culture");
  return template;
}

export const fieldName = (id: string) => id.charAt(0).toUpperCase() + id.slice(1);

export const TEXT_FIELDS = [
  "Name", "Heroic Culture", "Cultural Blessing", "Calling", "Age", "Standard of Living", "Treasure", "Patron", "Shadow Path",
  "Distinctive Features A", "Distinctive Features B", "Flaws",
  "Strength Rating", "Strength TN", "Endurance", "Heart Rating", "Heart TN", "Hope", "Wits Rating", "Wits TN", "Parry 1",
  "Adventure Points", "Skill Points", "Fellowship Score", "Current Endurance", "Load", "Fatigue", "Current Hope", "Shadow Points", "Shadow Scars",
  "Valour", "Rewards", "Wisdom", "Virtues", "Injury",
  ...[1, 2, 3, 4].flatMap((row) => ["War Gear", "Damage", "Injury", "Load", "Notes"].map((column) => `${column} ${row}`)),
  "Armour", "Protection 1", "Load 5", "Helm", "Protection 2", "Load 6", "Shield", "Parry 2", "Load 7", "Travelling Gear",
] as const;

export const CHECK_FIELDS = [
  ...SKILLS.flatMap((skill) => [`${fieldName(skill)} - Favoured Skill`, ...Array.from({ length: 6 }, (_, i) => `${fieldName(skill)} - Rank ${i + 1}`)]),
  ...COMBAT_PROFICIENCIES.flatMap((skill) => Array.from({ length: 6 }, (_, i) => `${fieldName(skill)} - Rank ${i + 1}`)),
  "Weary", "Miserable", "Wounded",
];

export function exportFilename(name: string): string {
  const safe = name.normalize("NFC").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "").replace(/[. ]+$/g, "").trim().slice(0, 60);
  return `${safe || "character"}-sheet.pdf`;
}
