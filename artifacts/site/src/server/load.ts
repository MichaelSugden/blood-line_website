import {
  type ContentContext,
  loadAbout,
  loadBlogIndex,
  loadCaseCards,
  loadCaseStudyIndex,
  loadCaseStudyPage,
  loadContact,
  loadGlobal,
  loadHome,
  loadLegal,
  loadNotFound,
  loadPostPage,
  loadServicePage,
  loadServices,
  loadServicesOverview,
  loadTeam,
  loadThankYou,
  type MediaView,
  type PostCard,
} from "@workspace/content";
import type { Database } from "@workspace/db";
import { FIXED_PATHS, localeFromPath, t, type Locale } from "@workspace/i18n";
import { crumbName } from "../components/chrome";
import { parseConsent } from "../components/consent";
import { type Crumb, matchRoute, type NavKey, type PageData, type PostDates, type Template } from "../routes";

export type SiteEnv = {
  // Canonical origin (SITE_URL), never taken from the Host header.
  siteUrl: string;
  // SITE_INDEXABLE=true only on production after cut-over.
  indexable: boolean;
  gtmId: string | null;
  now?: Date;
};

export type RenderContext = { db: Database; env: SiteEnv; cookie?: string };

// What the head builder needs; never sent to the client.
export type HeadInfo = {
  title: string;
  description: string;
  robots: "index" | "noindex";
  // Path of the canonical URL; null on the 404.
  canonicalPath: string | null;
  ogType: "website" | "article";
  ogImage: MediaView | null;
  preloadImage: MediaView | null;
  schema:
    | { type: "home" | "about" | "team" | "contact" | "thankYou" | "legal" }
    | { type: "list"; page: "CollectionPage"; items: string[] }
    | { type: "service"; name: string }
    | { type: "caseStudy"; headline: string; clientName: string; published: string; modified: string; image: MediaView | null }
    | { type: "post"; headline: string; published: string; modified: string; image: MediaView | null; author: { name: string; jobTitle: string | null } | null }
    | { type: "none" };
  labels?: { key: string; name: string; url: string | null }[];
};

export type Loaded = { status: number; data: PageData; head: HeadInfo };

const BRAND = "Bloodline";
const fullTitle = (part: string) => `${part} | ${BRAND}`;
const PAGE_SIZE = 12;

// Dates are written "15 January 2027" in English (blog.md), in the site's time zone, and passed as strings.
function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "nl" ? "nl-NL" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Amsterdam" }).format(new Date(iso));
}
const dayOf = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam" }).format(new Date(iso));

function postDates(posts: PostCard[], locale: Locale): PostDates {
  const out: PostDates = {};
  for (const p of posts) {
    const updated = dayOf(p.updatedAt) !== dayOf(p.publishedAt) && p.updatedAt > p.publishedAt ? formatDate(p.updatedAt, locale) : null;
    out[p.id] = { published: formatDate(p.publishedAt, locale), updated, iso: dayOf(p.publishedAt), isoUpdated: dayOf(p.updatedAt) };
  }
  return out;
}

const listJoin = (items: string[], locale: Locale) => new Intl.ListFormat(locale === "nl" ? "nl-NL" : "en-GB", { type: "conjunction" }).format(items);

export async function loadPage(url: string, rc: RenderContext): Promise<Loaded> {
  const { pathname, searchParams } = new URL(url, "http://localhost");
  const route = matchRoute(pathname);
  const locale: Locale = route.id === "notFound" ? localeFromPath(pathname) : route.id === "nlPlaceholder" ? "nl" : "en";
  const ctx: ContentContext = { db: rc.db, locale, now: rc.env.now };
  const consent = parseConsent(rc.cookie);
  const year = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Amsterdam" }).format(rc.env.now ?? new Date()));

  // Dutch pages wait for the Dutch copy (B4): a minimal page with no chrome.
  if (locale === "nl") {
    const found = route.id === "nlPlaceholder";
    return {
      status: found ? 200 : 404,
      data: { locale, path: pathname, global: null, nav: null, crumbs: null, closing: null, consent, gtmId: null, year, ...(found ? { template: "nlPlaceholder" } : { template: "notFound", data: null }) },
      head: { title: t(locale, found ? "home.title" : "notFound.title"), description: "", robots: "noindex", canonicalPath: found ? pathname : null, ogType: "website", ogImage: null, preloadImage: null, schema: { type: "none" } },
    };
  }

  const global = await loadGlobal(ctx);
  const home: Crumb = { name: global.copy["4.first-crumb"]?.text ?? "", href: FIXED_PATHS.home.en };
  const crumbTo = (which: Parameters<typeof crumbName>[1], key: keyof typeof FIXED_PATHS): Crumb => ({ name: crumbName(global, which), href: FIXED_PATHS[key].en });
  const contactHref = FIXED_PATHS.contact.en;

  const shell = (nav: NavKey | null, crumbs: Crumb[] | null, closing: string | null) => ({
    locale,
    path: pathname,
    global,
    nav,
    crumbs,
    closing: closing ? { href: closing } : null,
    consent,
    gtmId: rc.env.gtmId,
    year,
  });

  const build = (status: number, tpl: Template, sh: ReturnType<typeof shell>, head: HeadInfo): Loaded => ({ status, data: { ...sh, ...tpl } as PageData, head });

  const notFound = async (): Promise<Loaded> => {
    const d = await loadNotFound(ctx);
    return build(404, { template: "notFound", data: d }, shell(null, null, null), {
      title: fullTitle(d.seo.metaTitle),
      description: d.seo.metaDescription,
      robots: "noindex",
      canonicalPath: null,
      ogType: "website",
      ogImage: null,
      preloadImage: null,
      schema: { type: "none" },
    });
  };

  const base = (seo: { metaTitle: string; metaDescription: string; noindex: boolean }, schema: HeadInfo["schema"], extra: Partial<HeadInfo> = {}): HeadInfo => ({
    title: fullTitle(seo.metaTitle),
    description: seo.metaDescription,
    robots: seo.noindex ? "noindex" : "index",
    canonicalPath: pathname,
    ogType: "website",
    ogImage: null,
    preloadImage: null,
    schema,
    ...extra,
  });

  switch (route.id) {
    case "home": {
      const d = await loadHome(ctx);
      const regionText = d.regions.map((r) => ({
        heading: [...new Set(r.locations.map((l) => l.country))].join(", "),
        cities: listJoin(r.locations.map((l) => l.city), locale),
      }));
      return build(200, { template: "home", data: d, regionText }, shell("home", null, contactHref), base(d.seo, { type: "home" }));
    }
    case "services": {
      const [d, cards] = await Promise.all([loadServicesOverview(ctx), loadCaseCards(ctx)]);
      // Three cases tagged with two or more disciplines (services.md section 4 note).
      const cases = cards.filter((x) => x.services.length >= 2).slice(0, 3);
      return build(200, { template: "services", data: d, cases }, shell("services", [home, { name: crumbName(global, "services") }], contactHref), base(d.seo, { type: "list", page: "CollectionPage", items: d.services.map((s) => s.path) }));
    }
    case "service": {
      const d = await loadServicePage(ctx, route.slug);
      if (!d) return notFound();
      const s = d.service;
      return build(200, { template: "service", data: d }, shell("services", [home, crumbTo("services", "services"), { name: s.name }], `${contactHref}?service=${encodeURIComponent(s.slug)}`), base(s.seo, { type: "service", name: s.name }, { ogImage: s.ogImage }));
    }
    case "about": {
      const d = await loadAbout(ctx);
      return build(200, { template: "about", data: d }, shell("about", [home, { name: crumbName(global, "about") }], contactHref), base(d.seo, { type: "about" }, { labels: d.labels.map((l) => ({ key: l.key, name: l.name, url: l.websiteUrl })) }));
    }
    case "team": {
      const label = searchParams.get("label");
      const d = await loadTeam(ctx, label);
      // Canonical stays the unfiltered page (technical SEO section 4).
      return build(200, { template: "team", data: d }, shell("team", [home, crumbTo("about", "about"), { name: crumbName(global, "team") }], contactHref), base(d.seo, { type: "team" }));
    }
    case "caseStudies": {
      const d = await loadCaseStudyIndex(ctx, searchParams.get("service"));
      return build(200, { template: "caseStudies", data: d }, shell("caseStudies", [home, { name: crumbName(global, "caseStudies") }], contactHref), base(d.seo, { type: "list", page: "CollectionPage", items: d.filter.unknown ? [] : d.caseStudies.map((x) => x.path) }));
    }
    case "caseStudy": {
      const d = await loadCaseStudyPage(ctx, route.slug);
      if (!d) return notFound();
      const cs = d.caseStudy;
      return build(
        200,
        { template: "caseStudy", data: d },
        shell("caseStudies", [home, crumbTo("caseStudies", "caseStudies"), { name: cs.clientName }], contactHref),
        base(cs.seo, { type: "caseStudy", headline: cs.title, clientName: cs.clientName, published: cs.publishedAt, modified: cs.publishedAt, image: cs.ogImage }, { ogType: "article", ogImage: cs.ogImage, preloadImage: cs.hero }),
      );
    }
    case "blog": {
      const all = await loadBlogIndex(ctx);
      const raw = searchParams.get("page");
      const page = raw === null ? 1 : /^[1-9][0-9]{0,3}$/.test(raw) ? Number(raw) : NaN;
      const pages = Math.max(1, Math.ceil(all.posts.length / PAGE_SIZE));
      if (!Number.isInteger(page) || page > pages) return notFound();
      const d = { ...all, posts: all.posts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
      const seo = { ...d.seo, noindex: d.seo.noindex || all.posts.length === 0 };
      return build(
        200,
        { template: "blog", data: d, dates: postDates(d.posts, locale), page, pages },
        shell(null, [home, { name: crumbName(global, "blog") }], contactHref),
        base(seo, { type: "list", page: "CollectionPage", items: d.posts.map((p) => p.path) }, { canonicalPath: page > 1 ? `${pathname}?page=${page}` : pathname }),
      );
    }
    case "post": {
      const d = await loadPostPage(ctx, route.slug);
      if (!d) return notFound();
      const p = d.post;
      const author = p.author ? { name: [p.author.firstName, p.author.lastName].filter(Boolean).join(" "), jobTitle: p.author.role } : null;
      return build(
        200,
        { template: "post", data: d, dates: postDates([p, ...p.more], locale) },
        shell(null, [home, crumbTo("blog", "blog"), { name: p.title }], contactHref),
        base(p.seo, { type: "post", headline: p.title, published: p.publishedAt, modified: p.updatedAt, image: p.ogImage, author }, { ogType: "article", ogImage: p.ogImage, preloadImage: p.cover }),
      );
    }
    case "contact": {
      const d = await loadContact(ctx);
      const slug = searchParams.get("service");
      const selected = await serviceKeyForSlug(ctx, slug);
      return build(200, { template: "contact", data: d, selected }, shell("contact", [home, { name: crumbName(global, "contact") }], null), base(d.seo, { type: "contact" }));
    }
    case "thankYou": {
      const d = await loadThankYou(ctx);
      return build(200, { template: "thankYou", data: d }, shell(null, null, null), base(d.seo, { type: "thankYou" }));
    }
    case "privacy":
    case "terms": {
      const d = await loadLegal(ctx, route.id);
      return build(
        200,
        { template: "legal", data: d, which: route.id, updated: d.updatedAt ? formatDate(d.updatedAt, locale) : null },
        shell(null, [home, { name: crumbName(global, route.id) }], null),
        base(d.seo, { type: "legal" }),
      );
    }
    default:
      return notFound();
  }
}

// The service key for ?service=<slug> on the contact page, or null.
async function serviceKeyForSlug(ctx: ContentContext, slug: string | null): Promise<string | null> {
  if (!slug) return null;
  return (await loadServices(ctx)).find((s) => s.slug === slug)?.key ?? null;
}

