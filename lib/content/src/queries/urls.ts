import { type Database, schema } from "@workspace/db";
import { FIXED_PATHS, itemPath, LOCALES, type Locale } from "@workspace/i18n";
import { and, eq } from "drizzle-orm";
import { liveDate, liveLocale, liveStatus } from "./common";

// Every addressable page per locale, from the database (technical SEO sections 3 and 6). The XML sitemaps, hreflang and
// the language switch all read this one list, so they cannot disagree.
export type SiteUrl = {
  // Pages of one group are the same page in different languages ("fixed:home", "service:<id>", ...).
  group: string;
  locale: Locale;
  path: string;
  // Published, canonical and not noindex: listed in the sitemap and eligible for hreflang.
  indexable: boolean;
  lastmod: Date;
};

// Fixed page keys (data-model.md 4.13) and their route keys; the 404 has no URL.
const FIXED_ROUTES = {
  home: "home",
  services: "services",
  about: "about",
  team: "team",
  case_studies: "caseStudies",
  blog: "blog",
  contact: "contact",
  thank_you: "thankYou",
  privacy: "privacy",
  terms: "terms",
} as const satisfies Record<string, keyof typeof FIXED_PATHS>;

export type FixedRouteKey = (typeof FIXED_ROUTES)[keyof typeof FIXED_ROUTES];

export const fixedGroup = (route: FixedRouteKey) => `fixed:${route}`;

// With `preview` (a signed-in admin user) drafts and unpublished languages are listed too, never as indexable.
export async function siteUrls(db: Database, now: Date = new Date(), preview = false): Promise<SiteUrl[]> {
  const out: SiteUrl[] = [];
  const ctx = { preview, now };
  const posts = await db
    .select({ id: schema.posts.id, updatedAt: schema.posts.updatedAt, locale: schema.postTranslations.locale, slug: schema.postTranslations.slug })
    .from(schema.posts)
    .innerJoin(schema.postTranslations, eq(schema.postTranslations.postId, schema.posts.id))
    .where(and(liveStatus(ctx, schema.posts.status), liveLocale(ctx, schema.postTranslations.isPublished), liveDate(ctx, schema.posts.publishedAt)));

  const fixed = await db.select().from(schema.fixedPageTranslations);
  for (const row of fixed) {
    const route = FIXED_ROUTES[row.pageKey as keyof typeof FIXED_ROUTES];
    if (!route || !(LOCALES as readonly string[]).includes(row.locale)) continue;
    const locale = row.locale as Locale;
    // A blog index with no post in its language is noindex (technical SEO section 5).
    const empty = route === "blog" && !posts.some((p) => p.locale === locale);
    out.push({ group: fixedGroup(route), locale, path: FIXED_PATHS[route][locale], indexable: !preview && !row.noindex && !empty, lastmod: row.updatedAt });
  }

  // Translation rows carry no updated_at column, so items take the parent row's date (worklog-b4.md, deviation).
  const services = await db
    .select({ id: schema.services.id, updatedAt: schema.services.updatedAt, locale: schema.serviceTranslations.locale, slug: schema.serviceTranslations.slug })
    .from(schema.services)
    .innerJoin(schema.serviceTranslations, eq(schema.serviceTranslations.serviceId, schema.services.id))
    .where(and(liveStatus(ctx, schema.services.status), liveLocale(ctx, schema.serviceTranslations.isPublished)));
  for (const s of services) {
    out.push({ group: `service:${s.id}`, locale: s.locale as Locale, path: itemPath("service", s.locale as Locale, s.slug), indexable: !preview, lastmod: s.updatedAt });
  }

  const cases = await db
    .select({ id: schema.caseStudies.id, updatedAt: schema.caseStudies.updatedAt, locale: schema.caseStudyTranslations.locale, slug: schema.caseStudyTranslations.slug })
    .from(schema.caseStudies)
    .innerJoin(schema.caseStudyTranslations, eq(schema.caseStudyTranslations.caseStudyId, schema.caseStudies.id))
    .where(and(liveStatus(ctx, schema.caseStudies.status), liveLocale(ctx, schema.caseStudyTranslations.isPublished)));
  for (const c of cases) {
    out.push({ group: `case:${c.id}`, locale: c.locale as Locale, path: itemPath("caseStudy", c.locale as Locale, c.slug), indexable: !preview, lastmod: c.updatedAt });
  }

  for (const p of posts) {
    out.push({ group: `post:${p.id}`, locale: p.locale as Locale, path: itemPath("post", p.locale as Locale, p.slug), indexable: !preview, lastmod: p.updatedAt });
  }
  return out;
}

// The same page in the other languages (any indexability), for the language switch.
export function counterparts(urls: SiteUrl[], group: string, locale: Locale): SiteUrl[] {
  return urls.filter((u) => u.group === group && u.locale !== locale);
}

// hreflang set for a page: only when it and every language version are indexable (technical SEO section 3).
export function hreflangSet(urls: SiteUrl[], group: string): SiteUrl[] | null {
  const set = urls.filter((u) => u.group === group);
  if (set.length !== LOCALES.length || set.some((u) => !u.indexable)) return null;
  return LOCALES.map((l) => set.find((u) => u.locale === l)!);
}
