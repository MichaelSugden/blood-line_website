export const LOCALES = ["en", "nl"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";

// English lives at the root, Dutch under /nl/.
export const LOCALE_PREFIX: Record<Locale, string> = { en: "", nl: "/nl" };

export const HTML_LANG: Record<Locale, string> = { en: "en", nl: "nl" };

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}
