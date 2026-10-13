import "server-only";
import { coreContentSchema, type CoreContent } from "./schemas";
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

export const rawCoreContent = {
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

let cached: CoreContent | undefined;

/** Server-only: book content never ships in public JS chunks, only as props on authenticated pages. */
export function getCoreContent(): CoreContent {
  cached ??= coreContentSchema.parse(rawCoreContent);
  return cached;
}
