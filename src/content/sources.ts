import "server-only";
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
import patrons from "../../content/core/patrons.json";
import revelations from "../../content/core/revelations.json";
import tables from "../../content/core/tables.json";
import rivendellCultures from "../../content/rivendell/cultures.json";
import rivendellVirtues from "../../content/rivendell/virtues.json";
import rivendellPatrons from "../../content/rivendell/patrons.json";
import rivendellLore from "../../content/rivendell/lore.json";
import moriaCultures from "../../content/moria/cultures.json";
import moriaVirtues from "../../content/moria/virtues.json";
import moriaPatrons from "../../content/moria/patrons.json";
import moriaAdversaries from "../../content/moria/adversaries.json";
import moriaEnchanted from "../../content/moria/enchanted-rewards.json";
import moriaTreasures from "../../content/moria/treasures.json";
import moriaTables from "../../content/moria/tables.json";
import moriaLore from "../../content/moria/lore.json";

/** Content of one book, keyed like CoreContent (plus `tables` and `lore`); arrays from all books are concatenated. */
export type BookPart = Record<string, unknown>;

const core: BookPart = {
  cultures,
  callings,
  distinctiveFeatures: features,
  virtues,
  enchantedRewards,
  curses,
  strider,
  adversaries,
  patrons,
  revelations,
  tables,
  ...gear,
  ...abilities,
};

const rivendell: BookPart = { cultures: rivendellCultures, virtues: rivendellVirtues, patrons: rivendellPatrons, lore: rivendellLore };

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

/** Books in load order; supplements are appended here as they are added. */
export const BOOK_PARTS: BookPart[] = [core, rivendell, moria];
