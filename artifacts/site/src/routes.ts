import type {
  AboutData,
  BlogIndexData,
  CaseCard,
  CaseStudyIndexData,
  CaseStudyPageData,
  ContactData,
  FixedPage,
  GlobalData,
  HomeData,
  LegalData,
  PostPageData,
  ServicePageData,
  ServicesOverviewData,
  TeamData,
} from "@workspace/content";
import type { ContactFormState } from "@workspace/api-zod/limits";
import { FIXED_PATHS, ITEM_PREFIXES, LOCALES, localeFromPath, type Locale } from "@workspace/i18n";

// Route table for the public site (sitemap.md): English at the root, Dutch under /nl/ with Dutch paths.
export type RouteId =
  | "home"
  | "services"
  | "service"
  | "about"
  | "team"
  | "caseStudies"
  | "caseStudy"
  | "blog"
  | "post"
  | "contact"
  | "thankYou"
  | "privacy"
  | "terms"
  | "notFound";

export type Route =
  | { id: Exclude<RouteId, "service" | "caseStudy" | "post" | "blog">; locale: Locale }
  | { id: "service" | "caseStudy" | "post"; locale: Locale; slug: string }
  // Blog index page n (technical SEO section 1: /blog/page/2/; page 1 has no /page/1/ URL).
  | { id: "blog"; locale: Locale; page: number };

const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";
const esc = (p: string) => p.replace(/\//g, "\\/");
const itemPattern = (prefix: string) => new RegExp(`^${esc(prefix)}(${SLUG})\\/$`);
const pagePattern = (blog: string) => new RegExp(`^${esc(blog)}page\\/([1-9][0-9]{0,3})\\/$`);

const FIXED_IDS = ["home", "services", "about", "team", "caseStudies", "blog", "contact", "thankYou", "privacy", "terms"] as const;
const ITEM_IDS = ["service", "caseStudy", "post"] as const;

export function matchRoute(pathname: string): Route {
  for (const locale of LOCALES) {
    for (const id of FIXED_IDS) {
      if (FIXED_PATHS[id][locale] === pathname) return id === "blog" ? { id, locale, page: 1 } : { id, locale };
    }
    const page = pagePattern(FIXED_PATHS.blog[locale]).exec(pathname);
    if (page?.[1]) return { id: "blog", locale, page: Number(page[1]) };
    for (const id of ITEM_IDS) {
      const m = itemPattern(ITEM_PREFIXES[id][locale]).exec(pathname);
      if (m?.[1]) return { id, locale, slug: m[1] };
    }
  }
  return { id: "notFound", locale: localeFromPath(pathname) };
}

// Path of blog index page n in a locale.
export const blogPagePath = (locale: Locale, page: number) => (page <= 1 ? FIXED_PATHS.blog[locale] : `${FIXED_PATHS.blog[locale]}page/${page}/`);

// A request target read as a path on this site: "//host/x" stays the path "//host/x" (never another host).
export const requestUrl = (target: string) => new URL(`http://localhost${target.startsWith("/") ? target : `/${target}`}`);

export type NavKey = "home" | "services" | "caseStudies" | "about" | "team" | "contact";
export type Crumb = { name: string; href?: string };
export type Consent = { analytics: boolean };

// Values the client needs and that must not change between server render and hydration.
export type Shell = {
  locale: Locale;
  path: string;
  global: GlobalData;
  // Language switch: the counterpart page, or the other language's home when there is none (manager ruling, B4).
  alternate: { locale: Locale; href: string };
  nav: NavKey | null;
  crumbs: Crumb[] | null;
  // Shared closing call to action; null on Contact, Thank you, Legal and 404. `href` carries ?service= on service pages.
  closing: { href: string } | null;
  consent: Consent | null;
  gtmId: string | null;
  year: number;
  // Draft preview bar (signed-in admin users only), with the address that leaves preview.
  preview: { exit: string } | null;
};

export type PostDates = Record<string, { published: string; updated: string | null; iso: string; isoUpdated: string }>;

export type Template =
  // Region headings and city lines are joined on the server (Intl.ListFormat), so hydration sees the same text.
  | { template: "home"; data: HomeData; regionText: { heading: string; cities: string }[] }
  | { template: "services"; data: ServicesOverviewData; cases: CaseCard[] }
  | { template: "service"; data: ServicePageData }
  | { template: "about"; data: AboutData }
  | { template: "team"; data: TeamData }
  | { template: "caseStudies"; data: CaseStudyIndexData }
  | { template: "caseStudy"; data: CaseStudyPageData }
  | { template: "blog"; data: BlogIndexData; dates: PostDates; page: number; pages: number }
  | { template: "post"; data: PostPageData; dates: PostDates }
  // Entered values, errors and the form token (batch B5); values never pass through the placeholder wire encoding.
  | { template: "contact"; data: ContactData; form: ContactFormState }
  | { template: "thankYou"; data: FixedPage }
  | { template: "legal"; data: LegalData; which: "privacy" | "terms"; updated: string | null }
  | { template: "notFound"; data: FixedPage };

export type PageData = Shell & Template;

export { localeFromPath };
