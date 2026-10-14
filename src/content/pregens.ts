import "server-only";
import { z } from "zod";
import core from "../../content/core/pregens.json";
import starter from "../../content/starter-set/pregens.json";
import { sourceRef } from "./schemas";
import { getCoreContent } from "./index";
import { CHARACTER_SCHEMA_VERSION, characterSchema, deriveStats } from "@/rules/character";

const templateSchema = characterSchema.omit({ schemaVersion: true, state: true, skillPoints: true, adventurePoints: true }).extend({
  id: z.string().min(1), document: z.string().min(1), source: sourceRef,
  printed: z.object({ tn: z.tuple([z.number(), z.number(), z.number()]), endurance: z.number(), hope: z.number(), parry: z.number(), load: z.number().optional() }),
});

export function getPregens() {
  return templateSchema.array().parse([...core, ...starter]);
}

export function instantiatePregen(id: string) {
  const template = getPregens().find((entry) => entry.id === id);
  if (!template) return null;
  const character = characterSchema.parse({ ...template, schemaVersion: CHARACTER_SCHEMA_VERSION, skillPoints: 0, adventurePoints: 0, striderMode: false,
    state: { endurance: 0, hope: 0, shadow: 0, shadowScars: 0, fatigue: 0, wounded: false },
    notes: [`${template.document}, sheet ${template.source.page}.`, template.notes].filter(Boolean).join("\n"),
  });
  const derived = deriveStats(getCoreContent(), character);
  character.state.endurance = derived.maxEndurance;
  character.state.hope = derived.maxHope;
  return character;
}