// Writes the fixed page copy catalog for a locale from docs/copy/<locale>/ (run after every copy change).
import { writeFileSync } from "node:fs";
import path from "node:path";
import { findRepoRoot } from "@workspace/db";
import { catalogFile, serialiseCatalog } from "./catalog-file";
import { copyContent } from "./content";
import { loadCopyDir } from "./load";

const locale = process.argv[2] ?? "en";
const dir = path.join(findRepoRoot() ?? ".", "docs/copy", locale);
const content = copyContent(loadCopyDir(dir, locale));
writeFileSync(catalogFile(locale), serialiseCatalog(content.catalog));
console.log(`catalog | wrote ${Object.keys(content.catalog).length} pages to ${path.basename(catalogFile(locale))}`);
