import { DEFAULT_LOCALE, LOCALE_PREFIX, LOCALES, type Locale } from "./locales";

// Fixed page paths per locale (strategy sitemap.md). Dutch paths are added with the Dutch routes in batch B4.
export const FIXED_PATHS = {
  home: { en: "/", nl: "/nl/" },
} as const satisfies Record<string, Record<Locale, string>>;

export type FixedPageKey = keyof typeof FIXED_PATHS;

// Item route prefixes (data-model.md section 3).
export const ITEM_PREFIXES = {
  caseStudy: { en: "/case-study/", nl: "/nl/cases/" },
  service: { en: "/services/", nl: "/nl/diensten/" },
  post: { en: "/blog/", nl: "/nl/blog/" },
} as const satisfies Record<string, Record<Locale, string>>;

export type ItemType = keyof typeof ITEM_PREFIXES;

export function fixedPath(key: FixedPageKey, locale: Locale): string {
  return FIXED_PATHS[key][locale];
}

export function itemPath(type: ItemType, locale: Locale, slug: string): string {
  return `${ITEM_PREFIXES[type][locale]}${slug}/`;
}

// The locale a path belongs to, from its prefix.
export function localeFromPath(pathname: string): Locale {
  for (const locale of LOCALES) {
    const prefix = LOCALE_PREFIX[locale];
    if (prefix && (pathname === prefix || pathname.startsWith(`${prefix}/`))) return locale;
  }
  return DEFAULT_LOCALE;
}
