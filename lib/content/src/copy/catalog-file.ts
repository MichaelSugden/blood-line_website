import path from "node:path";
import type { FixedCatalog } from "./catalog";

export const catalogFile = (locale: string) =>
  path.join(import.meta.dirname, "..", "generated", `fixed-copy.${locale}.json`);

export const serialiseCatalog = (catalog: FixedCatalog) => `${JSON.stringify(catalog, null, 2)}\n`;
