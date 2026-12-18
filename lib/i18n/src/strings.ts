import en from "./catalogs/en.json";
import nlCatalog from "./catalogs/nl.json";
import type { Locale } from "./locales";

export type Catalog = typeof en;
export type StringKey = keyof Catalog;

// Typed against the English catalog, so a key missing from nl.json fails the type check.
const nl: Catalog = nlCatalog;

const CATALOGS: Record<Locale, Catalog> = { en, nl };

export function t(locale: Locale, key: StringKey): string {
  return CATALOGS[locale][key];
}

export function catalogKeys(locale: Locale): string[] {
  return Object.keys(CATALOGS[locale]).sort();
}
