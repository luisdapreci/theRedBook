import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getCoreContent } from "@/content";
import { createCharacter } from "@/rules/character";
import type { RollRequest } from "@/rules/rolls";
import { RollDialog } from "./roll-dialog";
import { CharacterSheet } from "./character-sheet";

const content = getCoreContent();
const messages = { en, es } as const;

function lookup(obj: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), obj);
}

function codesIn(file: string, pattern: RegExp): string[] {
  const src = readFileSync(new URL(file, import.meta.url), "utf8");
  return [...src.matchAll(pattern)].map((m) => m[1]);
}

describe("every rules code has a translation", () => {
  const noteCodes = [
    ...codesIn("../../rules/rolls.ts", /code: [`"]([a-zA-Z.]+)[`"]/g),
    ...codesIn("../../rules/rolls.ts", /favour(?:With)?\("([a-zA-Z]+)"\)/g).map((c) => `favoured.${c}`),
    ...codesIn("../../rules/rolls.ts", /addDie\("([a-zA-Z]+)"\)/g).map((c) => `bonus.${c}`),
    ...["elvenSkill", "elvenWise", "treePeople", "folkOfTheDusk", "bowOfTheGaladhrim", "skillOfTheEldar", "brokenSpells", "beornsEnchantment", "naturalWatchfulness", "waysOfTheWild", "blessing"].map((c) => `magical.${c}`),
    "bonus.hound",
    "bonus.herbalRemedies",
  ].filter((c) => !c.endsWith("."));
  const eventCodes = [...codesIn("../../rules/operations.ts", /code: "([a-zA-Z]+)"/g), ...codesIn("./character-sheet.tsx", /code: "([a-zA-Z]+)"/g), "mirrorRune", "mirrorReroll"];
  const errorCodes = codesIn("../../rules/operations.ts", /error: "([a-zA-Z]+)"/g);
  const encounterEvents = [
    ...codesIn("../../rules/combat.ts", /code: "([a-zA-Z]+)"/g),
    ...codesIn("../../rules/combat.ts", /events\.push\("([a-zA-Z]+)"\)/g),
  ];
  const encounterErrors = codesIn("../../rules/combat.ts", /error: "([a-zA-Z]+)"/g);
  const activityEvents = [
    ...codesIn("../../rules/activities.ts", /events\.push\("([a-zA-Z_]+)"\)/g),
    ...["success", "failure", "disaster"].map((o) => `council_${o}`),
    ...["success", "failure"].map((o) => `endeavour_${o}`),
  ];
  const activityErrors = [
    ...codesIn("../../rules/activities.ts", /error: "([a-zA-Z]+)"/g),
    ...codesIn("../../app/campaigns/activity-actions.ts", /error: "([a-zA-Z]+)"/g),
  ];

  it.each(["en", "es"] as const)("%s", (locale) => {
    const m = messages[locale];
    const missing = [
      ...noteCodes.map((c) => `sheet.notes.${c}`),
      ...eventCodes.map((c) => `sheet.events.${c}`),
      ...errorCodes.map((c) => `sheet.events.error.${c}`),
      ...encounterEvents.flatMap((c) => [`sheet.events.encounter.${c}`, `combat.events.${c}`]),
      ...encounterErrors.flatMap((c) => [`sheet.events.error.${c}`, `combat.errors.${c}`]),
      ...[...activityEvents, ...activityErrors].map((c) => `sheet.events.activity.${c}`),
      ...activityEvents.map((c) => `activities.events.${c}`),
      ...activityErrors.map((c) => `activities.errors.${c}`),
    ].filter((k) => typeof lookup(m, k) !== "string");
    expect(missing).toEqual([]);
  });

  it("has the same keys in English and Spanish", () => {
    const keys = (o: unknown, prefix = ""): string[] =>
      o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k)) : [prefix];
    const es_ = new Set(keys(es));
    const en_ = new Set(keys(en));
    expect([...en_].filter((k) => !es_.has(k))).toEqual([]);
    expect([...es_].filter((k) => !en_.has(k))).toEqual([]);
  });
});

const hero = createCharacter(content, {
  name: "Gimra",
  cultureId: "dwarves",
  attributeSet: 0,
  cultureFavouredSkill: "craft",
  cultureProficiency: "axes",
  extraProficiency: "bows",
  distinctiveFeatures: ["proud", "stern"],
  callingId: "treasure-hunter",
  callingFavouredSkills: ["scan", "stealth"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["long-hafted-axe", "bow"],
  armour: "coat-of-mail",
  helm: true,
  shield: null,
  usefulItems: [{ name: "Lantern", skill: "scan" }],
  virtue: { id: "mastery", skills: ["awe", "lore"] },
  reward: { id: "close-fitting", target: "armour" },
});
hero.virtues.push({ id: "broken-spells", skills: ["craft", "travel", "lore"] }, { id: "stone-hard" });

const treasured = structuredClone(hero);
treasured.striderMode = true;
treasured.distinctiveFeatures.push("strider");
treasured.heir = { name: "Gimli", reserve: 16 };
treasured.magicalItems = [
  {
    uid: "axe0000001",
    kind: "famous",
    name: "Durin's Bane-axe",
    slot: "weapon",
    baseId: "axe",
    craftsmanship: "dwarven",
    banes: [],
    qualities: [
      { id: "superior-grievous", active: true },
      { id: "rune-scored-weapon", active: false },
    ],
    curse: { id: "malice", active: true },
    equipped: true,
    notes: "",
  },
  { uid: "ring000001", kind: "artefact", name: "Ring of Whispers", blessings: ["stealth", "awareness"], curse: { id: "darken", active: true }, carried: true, notes: "" },
];

const requests: RollRequest[] = [
  { kind: "skill", skill: "scan" },
  { kind: "skill", skill: "lore" },
  { kind: "valour" },
  { kind: "wisdom" },
  { kind: "shadow", source: "dread", spirit: true },
  { kind: "shadow", source: "greed" },
  { kind: "protection", injury: 16 },
  { kind: "attack", weaponId: "long-hafted-axe", parry: 2, twoHanded: true, targetMight: 2 },
  { kind: "attack", weaponId: "dagger", parry: 0 },
];

describe.each(["en", "es"] as const)("RollDialog renders without missing messages (%s)", (locale) => {
  const errors: string[] = [];
  const render = (node: React.ReactNode) => {
    errors.length = 0;
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={messages[locale]} timeZone="UTC" onError={(e) => errors.push(e.message)}>
        {node}
      </NextIntlClientProvider>,
    );
    expect(errors).toEqual([]);
    return html;
  };

  it.each(requests.map((r, i) => [`${i}:${r.kind}`, r] as const))("%s", (_, request) => {
    const html = render(
      <RollDialog
        intent={{ request, purpose: { kind: "plain" }, label: "Test" }}
        character={hero}
        content={content}
        onClose={() => {}}
        onRolled={() => {}}
        onOperation={() => {}}
        onWound={() => {}}
      />,
    );
    expect(html).toContain("Test");
  });

  it("renders the full sheet", () => {
    expect(render(<CharacterSheet id="00000000-0000-0000-0000-000000000000" initial={hero} content={content} />)).toContain("Gimra");
  });

  it("renders a Strider hero with magical treasure and an heir", () => {
    const html = render(<CharacterSheet id="00000000-0000-0000-0000-000000000000" initial={treasured} content={content} />);
    expect(html).toContain("Durin&#x27;s Bane-axe");
    expect(html).toContain("Ring of Whispers");
  });

  it.each([
    { kind: "attack", weaponId: "famous:axe0000001", parry: 1, bane: true },
    { kind: "skill", skill: "stealth" },
    { kind: "protection", injury: 18 },
  ] satisfies RollRequest[])("renders a treasure roll: $kind", (request) => {
    render(
      <RollDialog intent={{ request, purpose: { kind: "plain" }, label: "T" }} character={treasured} content={content} onClose={() => {}} onRolled={() => {}} onOperation={() => {}} onWound={() => {}} />,
    );
  });
});
