// Copy gate: parses every shipping line, maps it to content, and fails on a malformed line, a count that differs
// from --expect, or a line no mapper uses. Usage: tsx check-copy.ts [--dir <folder>] [--locale en] [--expect 797]
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { findRepoRoot } from "@workspace/db";
import { catalogFile, serialiseCatalog } from "./catalog-file";
import { copyContent } from "./content";
import { loadCopyDir } from "./load";
import { CopyParseError } from "./parser";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const locale = arg("locale") ?? "en";
const dir = arg("dir") ?? path.join(findRepoRoot() ?? ".", "docs/copy", locale);
const expect = arg("expect");
const mapContent = !process.argv.includes("--parse-only");

try {
  const set = loadCopyDir(dir, locale);
  const files = set.files.filter((f) => f.lines.length > 0).length;
  console.log(`lines | ${set.lineCount} shipping lines in ${files} of ${set.files.length} files (${locale})`);
  if (expect !== undefined && set.lineCount !== Number(expect)) {
    console.log(`FAIL | count | ${set.lineCount} shipping lines, expected ${expect}`);
    process.exit(1);
  }
  if (mapContent) {
    const content = copyContent(set);
    const missing = content.coverage.missing(set);
    for (const l of missing) console.log(`FAIL | coverage | ${l.file}:${l.line} [${l.field}] ${l.element} is used by no mapper`);
    if (missing.length) process.exit(1);
    // The committed catalog must equal a fresh build from the copy files.
    const committed = catalogFile(locale);
    if (!process.argv.includes("--no-catalog") && existsSync(committed)) {
      if (readFileSync(committed, "utf8") !== serialiseCatalog(content.catalog)) {
        console.log(`FAIL | catalog | ${path.basename(committed)} differs from the copy files; run the catalog script`);
        process.exit(1);
      }
      console.log(`catalog | ${path.basename(committed)} matches the copy files`);
    }
    console.log(
      `mapped | ${content.services.length} services, ${content.caseStudies.length} case studies, ` +
        `${content.posts.length} posts, ${content.labels.length} labels, ${content.fixedSeo.length} fixed page SEO rows, ` +
        `${Object.keys(content.catalog).length} catalog pages`,
    );
  }
  console.log(`PASS | ${set.lineCount} shipping lines parsed${mapContent ? ", every line mapped" : ""}`);
} catch (e) {
  if (e instanceof CopyParseError) console.log(`FAIL | parse | ${e.message}`);
  else console.log(`FAIL | map | ${(e as Error).message}`);
  process.exit(1);
}
