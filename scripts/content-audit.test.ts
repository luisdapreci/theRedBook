import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { getCoreContent, getLore, getTables } from "@/content";
import { compendiumEntries } from "@/content/search";
import { createCharacter, deriveStats, type Character } from "@/rules/character";
import { validateCreation, type Creation } from "@/rules/creation";
import { damageFoe, encounterSchema, foeAttackRoll, injuryOperation, newFoe } from "@/rules/combat";
import { applyOperation, type Operation } from "@/rules/operations";
import { buildRoll } from "@/rules/rolls";
import { famousItemSchema, qualityDef, qualityFits, validateFamousItem } from "@/rules/treasure";

const content = getCoreContent();
const sourceDirectory = resolve(import.meta.dirname, "../source");

function filesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(file) : [file];
  });
}

it.skipIf(!existsSync(sourceDirectory))("local source audit: extracted PDF pages match the purchased files", async () => {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const { slugify } = await import("./extract-pdf.mjs");
  const files = filesUnder(sourceDirectory).filter((file) => file.toLowerCase().endsWith(".pdf"));
  let documentsChecked = 0;
  let pagesChecked = 0;
  const withoutTextDraft: string[] = [];
  for (const file of files) {
    const draftFile = resolve(import.meta.dirname, "../content/_drafts", `${slugify(basename(file))}.json`);
    if (!existsSync(draftFile)) {
      withoutTextDraft.push(basename(file));
      continue;
    }
    const draft = JSON.parse(readFileSync(draftFile, "utf8")) as { pages: { page: number; text: string }[] };
    const task = getDocument({ data: new Uint8Array(readFileSync(file)), useSystemFonts: true, verbosity: 0 });
    try {
      const document = await task.promise;
      expect(document.numPages, basename(file)).toBe(draft.pages.length);
      for (const recorded of draft.pages) {
        const page = await document.getPage(recorded.page);
        const extracted = await page.getTextContent();
        const text = extracted.items.map((item) => "str" in item ? item.str + (item.hasEOL ? "\n" : "") : "").join("").replace(/[ \t]+\n/g, "\n").trim();
        expect(text === recorded.text, `${basename(file)} PDF page ${recorded.page}`).toBe(true);
        pagesChecked += 1;
      }
      documentsChecked += 1;
    } finally {
      await task.destroy();
    }
  }
  expect(documentsChecked).toBeGreaterThan(0);
  console.info(JSON.stringify({ pdfFiles: files.length, documentsChecked, pagesChecked, withoutTextDraft }));
}, 120000);

const creation: Creation = {
  name: "Audit",
  cultureId: "hobbits",
  attributeSet: 0,
  cultureFavouredSkill: "stealth",
  cultureProficiency: "bows",
  extraProficiency: "swords",
  distinctiveFeatures: ["merry", "rustic"],
  callingId: "warden",
  callingFavouredSkills: ["healing", "insight"],
  skillRaises: {},
  proficiencyRaises: {},
  weapons: ["bow", "short-sword"],
  armour: "leather-corslet",
  helm: false,
  shield: null,
  usefulItems: [],
  virtue: { id: "confidence" },
  reward: { id: "close-fitting", target: "armour" },
};

function operate(hero: Character, operation: Operation): Character {
  const result = applyOperation(content, hero, operation);
  if ("error" in result) throw new Error(result.error);
  return result.character;
}

describe("content audit: source-rule regressions", () => {
  it("uses a valid starting hero and existing source records", () => {
    expect(validateCreation(content, creation)).toEqual([]);
    expect(content.adversaries.find((entry) => entry.id === "orc-soldier")?.size).toBe("human");
    expect(content.adversaries.find((entry) => entry.id === "ringwraith")?.abilities.some((ability) => ability.id === "dwimmerlaik")).toBe(true);
    expect(qualityDef(content, "biting-dart")?.kind).toBe("enchanted");
    expect(getTables().rolls.length).toBeGreaterThan(0);
  });

  it("core p. 85: Small Folk adds Parry against a human-sized opponent", () => {
    const hero = createCharacter(content, creation);
    hero.virtues.push({ id: "small-folk" });
    hero.state.stance = "open";
    const adversary = content.adversaries.find((entry) => entry.id === "orc-soldier")!;
    const derived = deriveStats(content, hero);
    const attack = foeAttackRoll(
      adversary,
      newFoe(adversary, "auditfoe"),
      adversary.attacks[0],
      { characterId: "audit", character: hero, derived, runeShield: false },
      encounterSchema.parse({ round: 1 }),
    );
    expect(attack.options.tn).toBe(derived.parry + derived.shieldParry + 2);
    for (const [size, ranged] of [["small", false], ["human", true]] as const) {
      const opponent = { ...adversary, size };
      const excluded = foeAttackRoll(opponent, newFoe(opponent, "auditfoe"), { ...opponent.attacks[0], ranged },
        { characterId: "audit", character: hero, derived, runeShield: false }, encounterSchema.parse({ round: 1 }));
      expect(excluded.options.tn).toBe(derived.parry + derived.shieldParry);
    }
  });

  it("core p. 99: a hit's newly caused Weariness does not affect its Protection test", () => {
    const hero = createCharacter(content, creation);
    hero.state.endurance = deriveStats(content, hero).load + 1;
    const wounded = operate(hero, {
      type: "takeHit",
      damage: 2,
      conditions: [],
      test: { kind: "protection", injury: 16, illFavoured: false, deadly: false, poison: false, from: "audit" },
    });
    const pending = wounded.state.pending[0];
    expect(pending).toMatchObject({ kind: "protection", weary: false });
    if (pending.kind !== "protection") throw new Error("Expected a Protection test");
    expect(buildRoll(content, wounded, { kind: "protection", injury: pending.injury, weary: pending.weary }).options.weary).toBe(false);
  });

  it("core p. 99: Knockback halves attack loss before clamping Endurance to zero", () => {
    const hero = createCharacter(content, creation);
    hero.state.endurance = 5;
    const hit = operate(hero, { type: "takeHit", damage: 12, conditions: [] });
    expect(operate(hit, { type: "knockback" }).state.endurance).toBe(0);
  });

  it("core pp. 86, 101: Tough as Old Tree-roots chooses the shorter severe injury", () => {
    const hero = createCharacter(content, creation);
    hero.virtues.push({ id: "tough-as-old-tree-roots" });
    hero.state.endurance = 1;
    const values = [10, 2, 8].map((face) => (face - 0.5) / 12);
    let cursor = 0;
    const operation = injuryOperation(hero, "fire", "severe", () => values[cursor++]);
    expect(operation).toMatchObject({ severity: { kind: "severe", days: 2 } });
  });

  it("White Wizard p. 136: an ordinary attack cannot damage a Ringwraith", () => {
    const adversary = content.adversaries.find((entry) => entry.id === "ringwraith")!;
    const foe = newFoe(adversary, "auditfoe");
    expect(damageFoe(adversary, foe, 5, null).foe.endurance).toBe(foe.endurance);
  });

  it("FAQ p. 5: a throwable spear can carry a ranged Enchanted Reward", () => {
    const item = { slot: "weapon", baseId: "spear", craftsmanship: "elven" } as const;
    expect(qualityFits(content, item, qualityDef(content, "biting-dart")!)).toBe(true);
  });

  it("core p. 166: Rune-scored Helm ignores Weariness on combat tasks", () => {
    const hero = createCharacter(content, creation);
    hero.magicalItems.push(famousItemSchema.parse({
      uid: "audithelm",
      kind: "famous",
      name: "Audit helm",
      slot: "helm",
      baseId: "helm",
      craftsmanship: "dwarven",
      qualities: [{ id: "rune-scored-helm", active: true }],
    }));
    hero.state.endurance = deriveStats(content, hero).load;
    hero.state.hope = 0;
    expect(buildRoll(content, hero, { kind: "skill", skill: "awe", task: "intimidate" }).options.weary).toBe(false);
    expect(buildRoll(content, hero, { kind: "skill", skill: "awe", task: "intimidate" }).options.miserable).toBe(false);
    expect(buildRoll(content, hero, { kind: "skill", skill: "awe" }).options.weary).toBe(true);
    expect(buildRoll(content, hero, { kind: "protection", injury: 16 }).options.weary).toBe(true);
  });

  it("core p. 166: Biting Dart requires a Bane", () => {
    const item = famousItemSchema.parse({
      uid: "auditbow",
      kind: "famous",
      name: "Audit bow",
      slot: "weapon",
      baseId: "bow",
      craftsmanship: "elven",
      banes: [],
      qualities: [{ id: "biting-dart", active: true }],
    });
    expect(validateFamousItem(content, item)).not.toBeNull();
    expect(validateFamousItem(content, { ...item, banes: ["orcs"] })).toBeNull();
    expect(validateFamousItem(content, { ...item, banes: ["orcs", "orcs"] })).toBe("invalidBanes");
    expect(validateFamousItem(content, { ...item, baseId: "sword", qualities: [{ id: "superior-keen", active: true }] })).toBe("invalidBanes");
    expect(validateFamousItem(content, { ...item, baseId: "sword", craftsmanship: "dwarven", qualities: [{ id: "superior-keen", active: true }] })).toBeNull();
  });

  it("imported expansion tables should be discoverable in the compendium", () => {
    const tables = getTables();
    const entries = compendiumEntries(content, tables, getLore());
    expect(entries.some((entry) => entry.key === `table:${tables.rolls[0].id}`)).toBe(true);
  });
});