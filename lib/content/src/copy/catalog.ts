import { isFallbackLine, linkTarget, splitElement } from "./blocks";
import type { CopySet } from "./load";
import type { Coverage } from "./mappers";
import type { CopyLine } from "./parser";

// Fixed page copy lives in code (data-model.md 4.13): a generated catalog of every line in the page files.

export type CatalogEntry = {
  text: string;
  tag: string;
  element: string;
  field: string;
  href?: string;
  ifNotConfirmed?: string;
};

export type FixedCatalog = Record<string, Record<string, CatalogEntry>>;

// Item files map to records (services, case studies, posts); every other file is fixed page copy.
export const isItemFile = (page: string) => /^(service-|case-(?!studies$)|blog-)/.test(page);

// The link target ("Button, to /contact/") is left out of the key, so both languages share one key set.
export function elementKey(line: CopyLine): string {
  const slug = line.element
    .replace(/, to \/.*$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${line.section}.${slug}`;
}

function hrefOf(line: CopyLine): string | undefined {
  const attr = /href="([^"]+)"/.exec(line.tag)?.[1];
  if (attr) return attr;
  const target = linkTarget(line.element);
  return target?.startsWith("/") ? target.split(" ")[0] : undefined;
}

export function buildFixedCatalog(set: CopySet, cov?: Coverage): FixedCatalog {
  const catalog: FixedCatalog = {};
  for (const file of set.files) {
    if (isItemFile(file.page) || file.lines.length === 0) continue;
    const entries: Record<string, CatalogEntry> = {};
    for (const line of file.lines) {
      cov?.mark(line, "catalog");
      if (isFallbackLine(line)) {
        const base = elementKey({ ...line, element: splitElement(line.element).base });
        const target = entries[base];
        if (!target) throw new Error(`${file.file}:${line.line}: fallback without "${splitElement(line.element).base}"`);
        target.ifNotConfirmed = line.text;
        continue;
      }
      const key = elementKey(line);
      if (entries[key]) throw new Error(`${file.file}:${line.line}: duplicate catalog key ${key}`);
      const entry: CatalogEntry = { text: line.text, tag: line.tag, element: line.element, field: line.field };
      const href = hrefOf(line);
      if (href) entry.href = href;
      entries[key] = entry;
    }
    catalog[file.page] = entries;
  }
  return catalog;
}
