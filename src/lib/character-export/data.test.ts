import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import { getCoreContent } from "@/content";
import { getPregens, instantiatePregen } from "@/content/pregens";
import { deriveStats, itemLoad, resolveArmour, resolveShield, resolveWeapon, weaponLoad } from "@/rules/character";
import { famousItemSchema } from "@/rules/treasure";
import { mapCharacterExport } from "./data";
import { CHECK_FIELDS, exportFilename, templateForCulture } from "./templates";

const content = getCoreContent();
const translate = (locale: "en" | "es") => createTranslator({ locale, messages: locale === "en" ? en : es, onError: (error) => { throw error; } });
const hero = () => instantiatePregen(getPregens()[0].id)!;

describe("character export mapping", () => {
  it("covers every culture explicitly and rejects unknown/prototype keys", () => {
    const expected = {
      dwarves: "dwarf", "nogrod-belegost": "dwarf", elves: "elf", "high-elves": "elf", lorien: "elf", mirkwood: "elf",
      hobbits: "hobbit", bardings: "men", "men-of-bree": "men", rangers: "men", beornings: "men", woodmen: "men",
    };
    expect(Object.fromEntries(content.cultures.map((culture) => [culture.id, templateForCulture(culture.id)]))).toEqual(expected);
    for (const id of ["unknown", "constructor", "__proto__"]) expect(() => templateForCulture(id)).toThrow();
  });

  it.each(["en", "es"] as const)("maps all pregenerated heroes without missing content or translations (%s)", (locale) => {
    for (const pregen of getPregens()) {
      const character = instantiatePregen(pregen.id)!;
      const mapped = mapCharacterExport(character, content, locale, translate(locale));
      const derived = deriveStats(content, character);
      expect(mapped.text.Name.value).toBe(character.name);
      expect(mapped.text.Endurance.value).toBe(String(derived.maxEndurance));
      expect(mapped.text["Current Endurance"].value).toBe(String(character.state.endurance));
      expect(mapped.text["Parry 1"].value).toBe(String(derived.parry));
      expect(mapped.text.Load.value).toBe(String(derived.load));
      expect(Object.keys(mapped.checks).sort()).toEqual([...CHECK_FIELDS].sort());
    }
  });

  it("maps current trackers and derived conditions without mutating the character", () => {
    const character = hero();
    character.state.endurance = 0;
    character.state.hope = 0;
    character.state.wounded = true;
    character.skills.awe = 6;
    character.skills.lore = 0;
    character.favouredSkills = ["awe"];
    const before = structuredClone(character);
    const data = mapCharacterExport(character, content, "en", translate("en"));
    expect(data.text["Current Endurance"].value).toBe("0");
    expect(data.checks).toMatchObject({ Weary: true, Miserable: true, Wounded: true, "Awe - Rank 6": true, "Lore - Rank 1": false, "Awe - Favoured Skill": true, "Lore - Favoured Skill": false });
    expect(character).toEqual(before);
  });

  it("uses company details, preserves standalone/Strider semantics and never invents a score", () => {
    const character = hero();
    character.patron = "Personal patron";
    character.fellowshipFocus = "My friend";
    const t = translate("en");
    expect(mapCharacterExport(character, content, "en", t).text["Fellowship Score"].value).toBe("");
    const company = mapCharacterExport(character, content, "en", t, { patrons: ["Company patron"], fellowship: 0 });
    expect(company.text.Patron.value).toBe("Company patron");
    expect(company.text["Fellowship Score"].value).toBe("0");
    expect(company.sections).toContainEqual({ label: "Fellowship Focus", value: "My friend" });
    expect(mapCharacterExport(character, content, "en", t, { patrons: [], fellowship: 2 }).text.Patron.value).toBe("Personal patron");
    character.striderMode = true;
    character.distinctiveFeatures.push("strider");
    const solo = mapCharacterExport(character, content, "en", t);
    expect(solo.sections.some((entry) => entry.label === "Fellowship Focus")).toBe(false);
    expect(solo.sections.find((entry) => entry.label === "Fellowship score")?.value).toContain("Virtue");
    expect((solo.text["Distinctive Features B"].value.match(/Strider/g) ?? []).length).toBe(1);
  });

  it("retains extra equipment and notes but excludes portrait and transient combat data", () => {
    const character = hero();
    character.gear.weapons = Array.from({ length: 6 }, () => "bow");
    character.rewards = [{ id: "grievous", target: "bow" }, { id: "fell", target: "bow" }];
    character.gearNotes.bow = "Keep this note";
    character.notes = "N".repeat(5000);
    character.portrait = "private-portrait-path";
    character.state.stance = "forward";
    const data = mapCharacterExport(character, content, "en", translate("en"));
    expect(data.text["War Gear 4"].value).toBeTruthy();
    expect(data.sections.find((entry) => entry.label === "War gear 6")?.value).toContain("Keep this note");
    expect(data.sections.find((entry) => entry.label === "Notes")?.value).toBe(character.notes);
    expect(JSON.stringify(data)).not.toContain("private-portrait-path");
    expect(JSON.stringify(data)).not.toContain('"stance"');
    const weapon = content.weapons.find((entry) => entry.id === "bow")!;
    expect(data.text["Damage 1"].value).toBe(String(weapon.damage + 1));
    expect(data.text["Injury 1"].value).toBe(String(weapon.injury! + 2));
  });

  it("produces safe filenames without losing accented names", () => {
    expect(exportFilename('Éowyn: <test>/\\?*"|')).toBe("Éowyn test-sheet.pdf");
    expect(exportFilename("...")).toBe("character-sheet.pdf");
  });

  it("exports effective gear loads and magical-item choices without internal IDs", () => {
    const character = hero();
    character.magicalItems = [famousItemSchema.parse({
      uid: "blade123", kind: "famous", name: "My blade", baseId: "sword", slot: "weapon", craftsmanship: "dwarven",
      qualities: [{ id: "mithril-weapon", active: true }, { id: "grievous", active: false }],
      equipped: true, notes: "Never lose this note",
    })];
    const data = mapCharacterExport(character, content, "en", translate("en"));
    const armour = resolveArmour(content, character, "armour")!;
    const shield = resolveShield(content, character)!;
    expect(data.text["Load 5"].value).toBe(String(itemLoad(armour, character.valour, false)));
    expect(data.text["Load 7"].value).toBe(String(itemLoad(shield, character.valour, false)));
    const blade = resolveWeapon(content, character, "famous:blade123")!;
    const row = character.gear.weapons.length + 1;
    expect(data.text[`Load ${row}`].value).toBe(String(weaponLoad(blade, character.proficiencies)));
    expect(data.sections.find((entry) => entry.label.endsWith("My blade"))?.value).toContain("Never lose this note");
    expect(data.sections.find((entry) => entry.label.endsWith("My blade"))?.value).toContain("dormant");
    expect(JSON.stringify(data)).not.toContain("blade123");
  });
});
