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
import { FIXED_PATHS, ITEM_PREFIXES, localeFromPath, type Locale } from "@workspace/i18n";

// Route table for the public site (sitemap.md). English routes are live; Dutch routes other than the home placeholder
// arrive in batch B4.
export type Route =
  | { id: "home" }
  | { id: "services" }
  | { id: "service"; slug: string }
  | { id: "about" }
  | { id: "team" }
  | { id: "caseStudies" }
  | { id: "caseStudy"; slug: string }
  | { id: "blog" }
  | { id: "post"; slug: string }
  | { id: "contact" }
  | { id: "thankYou" }
  | { id: "privacy" }
  | { id: "terms" }
  | { id: "nlPlaceholder" }
  | { id: "notFound" };

const SLUG = "[a-z0-9]+(?:-[a-z0-9]+)*";
const itemPattern = (prefix: string) => new RegExp(`^${prefix.replace(/\//g, "\\/")}(${SLUG})\\/$`);

export function matchRoute(pathname: string): Route {
  const en = (key: keyof typeof FIXED_PATHS) => FIXED_PATHS[key].en === pathname;
  if (en("home")) return { id: "home" };
  if (en("services")) return { id: "services" };
  if (en("about")) return { id: "about" };
  if (en("team")) return { id: "team" };
  if (en("caseStudies")) return { id: "caseStudies" };
  if (en("blog")) return { id: "blog" };
  if (en("contact")) return { id: "contact" };
  if (en("thankYou")) return { id: "thankYou" };
  if (en("privacy")) return { id: "privacy" };
  if (en("terms")) return { id: "terms" };
  if (pathname === FIXED_PATHS.home.nl) return { id: "nlPlaceholder" };
  const items = [
    ["service", ITEM_PREFIXES.service.en],
    ["caseStudy", ITEM_PREFIXES.caseStudy.en],
    ["post", ITEM_PREFIXES.post.en],
  ] as const;
  for (const [id, prefix] of items) {
    const m = itemPattern(prefix).exec(pathname);
    if (m?.[1]) return { id, slug: m[1] };
  }
  return { id: "notFound" };
}

export type NavKey = "home" | "services" | "caseStudies" | "about" | "team" | "contact";
export type Crumb = { name: string; href?: string };
export type Consent = { analytics: boolean };

// Values the client needs and that must not change between server render and hydration.
export type Shell = {
  locale: Locale;
  path: string;
  // Null on the Dutch placeholder pages until the Dutch copy is seeded (B4).
  global: GlobalData | null;
  nav: NavKey | null;
  crumbs: Crumb[] | null;
  // Shared closing call to action; null on Contact, Thank you, Legal and 404. `href` carries ?service= on service pages.
  closing: { href: string } | null;
  consent: Consent | null;
  gtmId: string | null;
  year: number;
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
  | { template: "contact"; data: ContactData; selected: string | null }
  | { template: "thankYou"; data: FixedPage }
  | { template: "legal"; data: LegalData; which: "privacy" | "terms"; updated: string | null }
  | { template: "nlPlaceholder" }
  | { template: "notFound"; data: FixedPage | null };

export type PageData = Shell & Template;

export { localeFromPath };
