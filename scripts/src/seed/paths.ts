import { createRequire } from "node:module";
import path from "node:path";

// Folders found through the package name, so the seed also works when bundled into the site server.
const scriptsRoot = () => path.dirname(createRequire(import.meta.url).resolve("@workspace/scripts/package.json"));
export const repoRoot = () => path.dirname(scriptsRoot());
// SEED_DATA_DIR: another data folder, for check runs only.
export const seedDataDir = () => process.env.SEED_DATA_DIR || path.join(scriptsRoot(), "seed-data");
export const assetsDir = (folder: string) => path.join(repoRoot(), "assets", folder);
export const copyDir = (locale: string) => path.join(repoRoot(), "docs/copy", locale);
