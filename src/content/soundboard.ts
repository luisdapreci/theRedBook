import "server-only";
import { cache } from "react";
import catalog from "../../content/soundboard/catalog.json";
import { CatalogSchema } from "@/lib/soundboard/catalog";

export const getSoundboardCatalog = cache(() => CatalogSchema.parse(catalog));
