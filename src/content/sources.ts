import "server-only";
import coreGuides from "../../content/core/guides.json";
import striderGuides from "../../content/strider/guides.json";
import cultures from "../../content/core/cultures.json";
import callings from "../../content/core/callings.json";
import features from "../../content/core/distinctive-features.json";
import gear from "../../content/core/gear.json";
import abilities from "../../content/core/abilities.json";
import virtues from "../../content/core/virtues.json";
import enchantedRewards from "../../content/core/enchanted-rewards.json";
import curses from "../../content/core/curses.json";
import strider from "../../content/strider/tables.json";
import adversaries from "../../content/core/adversaries.json";
import coreLore from "../../content/core/lore.json";
import patrons from "../../content/core/patrons.json";
import revelations from "../../content/core/revelations.json";
import tables from "../../content/core/tables.json";
import rivendellPatrons from "../../content/rivendell/patrons.json";
import threeRingsCultures from "../../content/three-rings/cultures.json";
import threeRingsVirtues from "../../content/three-rings/virtues.json";
import threeRingsPatrons from "../../content/three-rings/patrons.json";
import threeRingsAdversaries from "../../content/three-rings/adversaries.json";
import threeRingsTables from "../../content/three-rings/tables.json";
import threeRingsLore from "../../content/three-rings/lore.json";
import moriaCultures from "../../content/moria/cultures.json";
import moriaVirtues from "../../content/moria/virtues.json";
import moriaPatrons from "../../content/moria/patrons.json";
import moriaAdversaries from "../../content/moria/adversaries.json";
import moriaEnchanted from "../../content/moria/enchanted-rewards.json";
import moriaTreasures from "../../content/moria/treasures.json";
import moriaTables from "../../content/moria/tables.json";
import moriaLore from "../../content/moria/lore.json";
import wilderlandCultures from "../../content/wilderland/cultures.json";
import wilderlandVirtues from "../../content/wilderland/virtues.json";
import wilderlandLore from "../../content/wilderland/lore.json";
import whiteWizardPatrons from "../../content/white-wizard/patrons.json";
import whiteWizardAdversaries from "../../content/white-wizard/adversaries.json";
import whiteWizardTreasures from "../../content/white-wizard/treasures.json";
import whiteWizardTables from "../../content/white-wizard/tables.json";
import whiteWizardLore from "../../content/white-wizard/lore.json";
import ruinsAdversaries from "../../content/ruins/adversaries.json";
import ruinsTreasures from "../../content/ruins/treasures.json";
import ruinsTables from "../../content/ruins/tables.json";
import ruinsLore from "../../content/ruins/lore.json";
import loneLandsAdversaries from "../../content/lone-lands/adversaries.json";
import loneLandsTreasures from "../../content/lone-lands/treasures.json";
import loneLandsTables from "../../content/lone-lands/tables.json";
import loneLandsLore from "../../content/lone-lands/lore.json";
import hobbitTalesFeatures from "../../content/hobbit-tales/distinctive-features.json";
import hobbitTalesAdversaries from "../../content/hobbit-tales/adversaries.json";
import hobbitTalesTables from "../../content/hobbit-tales/tables.json";
import hobbitTalesLore from "../../content/hobbit-tales/lore.json";
import lifepaths from "../../content/lifepath/lifepaths.json";
import indexTreasures from "../../content/treasure-index/treasures.json";
import indexFamous from "../../content/treasure-index/famous.json";
import starterGear from "../../content/starter-set/gear.json";
import starterReferences from "../../content/starter-set/references.json";

/** Content of one book, keyed like CoreContent (plus `tables` and `lore`); arrays from all books are concatenated. */
export type BookPart = Record<string, unknown>;

const core: BookPart = {
  guides: [...coreGuides, ...striderGuides],
  cultures,
  callings,
  distinctiveFeatures: features,
  virtues,
  enchantedRewards,
  curses,
  strider,
  adversaries,
  lore: coreLore,
  patrons,
  revelations,
  tables,
  ...gear,
  ...abilities,
};

// Realms of the Three Rings reprints and revises Rivendell; only Elrond as Patron is unique to the Rivendell guide.
const rivendell: BookPart = { patrons: rivendellPatrons };

const threeRings: BookPart = {
  cultures: threeRingsCultures,
  virtues: threeRingsVirtues,
  patrons: threeRingsPatrons,
  adversaries: threeRingsAdversaries,
  tables: threeRingsTables,
  lore: threeRingsLore,
};

const moria: BookPart = {
  cultures: moriaCultures,
  virtues: moriaVirtues,
  patrons: moriaPatrons,
  adversaries: moriaAdversaries,
  enchantedRewards: moriaEnchanted,
  treasures: moriaTreasures,
  tables: moriaTables,
  lore: moriaLore,
};

const wilderland: BookPart = { cultures: wilderlandCultures, virtues: wilderlandVirtues, lore: wilderlandLore };

const whiteWizard: BookPart = {
  patrons: whiteWizardPatrons,
  adversaries: whiteWizardAdversaries,
  treasures: whiteWizardTreasures,
  tables: whiteWizardTables,
  lore: whiteWizardLore,
};

// Ruins' Saruman Patron and its Zoril and Usapthon are superseded by Hands of the White Wizard.
const ruins: BookPart = { adversaries: ruinsAdversaries, treasures: ruinsTreasures, tables: ruinsTables, lore: ruinsLore };

const loneLands: BookPart = { adversaries: loneLandsAdversaries, treasures: loneLandsTreasures, tables: loneLandsTables, lore: loneLandsLore };

// The pre-generated heroes (with their TN 18 rule) are left for the pregens import.
const hobbitTales: BookPart = {
  distinctiveFeatures: hobbitTalesFeatures,
  adversaries: hobbitTalesAdversaries,
  tables: hobbitTalesTables,
  lore: hobbitTalesLore,
};

const lifepath: BookPart = { lifepaths };

// The two sample Magical Treasure Indexes (The Quest for Erebor, Tales from the Lone-lands).
const treasureIndex: BookPart = { treasures: indexTreasures, famousItems: indexFamous };

/** Books in load order; supplements are appended here as they are added. */
export const BOOK_PARTS: BookPart[] = [core, rivendell, moria, threeRings, wilderland, whiteWizard, ruins, loneLands, hobbitTales, lifepath, treasureIndex, { ...starterGear, ...starterReferences }];
