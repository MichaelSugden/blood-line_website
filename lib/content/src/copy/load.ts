import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { type CopyFile, CopyParseError, parseCopyFile } from "./parser";

// Files in a copy folder that hold rules, not page copy.
const NON_PAGE_FILES = new Set(["voice-guide.md"]);

export type CopySet = {
  locale: string;
  dir: string;
  files: CopyFile[];
  lineCount: number;
};

export function loadCopyDir(dir: string, locale: string): CopySet {
  const names = readdirSync(dir)
    .filter((n) => n.endsWith(".md"))
    .sort();
  const files = names.map((name) => {
    const parsed = parseCopyFile(name, readFileSync(path.join(dir, name), "utf8"));
    if (!NON_PAGE_FILES.has(name) && parsed.headers.length === 0) {
      throw new CopyParseError(name, 1, "page file has no header block", "");
    }
    if (locale !== "en" && !NON_PAGE_FILES.has(name) && !parsed.headers[0]?.source) {
      throw new CopyParseError(name, 1, 'translated file lacks the "- Source:" header', "");
    }
    return parsed;
  });
  return { locale, dir, files, lineCount: files.reduce((n, f) => n + f.lines.length, 0) };
}

export function copyFile(set: CopySet, page: string): CopyFile {
  const file = set.files.find((f) => f.page === page);
  if (!file) throw new Error(`copy file ${page}.md not found in ${set.dir}`);
  return file;
}
