export const ATTRIBUTES = ["strength", "heart", "wits"] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

// Core Rulebook p. 24 sheet layout: rows pair one skill per Attribute column.
export const SKILLS_BY_ATTRIBUTE = {
  strength: ["awe", "athletics", "awareness", "hunting", "song", "craft"],
  heart: ["enhearten", "travel", "insight", "healing", "courtesy", "battle"],
  wits: ["persuade", "stealth", "scan", "explore", "riddle", "lore"],
} as const;

export type SkillId = (typeof SKILLS_BY_ATTRIBUTE)[Attribute][number];
export const SKILLS = ATTRIBUTES.flatMap((a) => SKILLS_BY_ATTRIBUTE[a]) as SkillId[];

export const skillAttribute = (skill: SkillId): Attribute =>
  ATTRIBUTES.find((a) => (SKILLS_BY_ATTRIBUTE[a] as readonly string[]).includes(skill))!;

export const COMBAT_PROFICIENCIES = ["axes", "bows", "spears", "swords"] as const;
export type CombatProficiency = (typeof COMBAT_PROFICIENCIES)[number];

export const STANDARDS_OF_LIVING = ["poor", "frugal", "common", "prosperous", "rich", "very-rich"] as const;
export type StandardOfLiving = (typeof STANDARDS_OF_LIVING)[number];

export const MAX_SKILL = 6;
export const MAX_PROFICIENCY = 6;

/** Supplement cultures that count as a core folk (adversary Hatred, starting Eye Awareness). */
export const CULTURE_KIN: Record<string, string> = { "high-elves": "elves", lorien: "elves", mirkwood: "elves", "nogrod-belegost": "dwarves" };
export const kinOf = (cultureId: string) => CULTURE_KIN[cultureId] ?? cultureId;

/** Major Events table (Character Lifepaths p. 9-10), Feat die order Eye, 1-10, Gandalf. */
export const MAJOR_EVENTS = [
  "hounded",
  "destitute",
  "half-wise",
  "grim",
  "clumsy",
  "reclusive",
  "mirthful",
  "slender",
  "simple",
  "vigorous",
  "blessed",
  "favoured-by-gandalf",
] as const;
export type MajorEvent = (typeof MAJOR_EVENTS)[number];
