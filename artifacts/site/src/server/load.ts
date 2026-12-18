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
  counterparts,
  fixedGroup,
  hreflangSet,
  siteUrls,
} from "@workspace/content";
import { type ContactFormState, emptyContactValues } from "@workspace/api-zod/limits";
import type { Database } from "@workspace/db";
import { FIXED_PATHS, type Locale } from "@workspace/i18n";
import { crumbName } from "../components/chrome";
import { parseConsent } from "../components/consent";
import { blogPagePath, type Crumb, matchRoute, type NavKey, type PageData, type PostDates, requestUrl, type Template } from "../routes";
import type { Lead } from "./head";

export type SiteEnv = {
  // Canonical origin (SITE_URL), never taken from the Host header.
  siteUrl: string;
  // SITE_INDEXABLE=true only on production after cut-over.
  indexable: boolean;
  gtmId: string | null;
  now?: Date;
};

export type RenderContext = {
  db: Database;
  env: SiteEnv;
  cookie?: string;
  // Contact form: token issuer for a fresh page, and the posted state when a refused post is re-rendered.
  contact?: { token: (locale: Locale) => string; form?: ContactFormState };
  // Draft preview: set by the server only for ?preview=1 with a valid admin session (api-design.md section 2).
  preview?: boolean;
  // generate_lead values, only on the thank-you page right after a stored submission (technical SEO section 14).
  lead?: Lead | null;
};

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
  // hreflang alternates (absolute paths per language), only on published pairs (technical SEO section 3).
  alternates: { locale: Locale; path: string }[] | null;
  // Draft preview: never indexed, never followed.
  preview?: boolean;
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

// Query parameters that filter a page; a filtered state never carries hreflang (technical SEO section 3).
const FILTERS = ["label", "service"];

export async function loadPage(url: string, rc: RenderContext): Promise<Loaded> {
  const { pathname, searchParams } = requestUrl(url);
  const route = matchRoute(pathname);
  const locale = route.locale;
  const other: Locale = locale === "en" ? "nl" : "en";
  const preview = rc.preview === true;
  const ctx: ContentContext = { db: rc.db, locale, now: rc.env.now, preview };
  const consent = parseConsent(rc.cookie);
  const year = Number(new Intl.DateTimeFormat("en", { year: "numeric", timeZone: "Europe/Amsterdam" }).format(rc.env.now ?? new Date()));

  const [global, urls] = await Promise.all([loadGlobal(ctx), siteUrls(rc.db, rc.env.now, preview)]);
  const path = (key: keyof typeof FIXED_PATHS) => FIXED_PATHS[key][locale];
  const home: Crumb = { name: global.copy["4.first-crumb"]?.text ?? "", href: path("home") };
  const crumbTo = (which: Parameters<typeof crumbName>[1], key: keyof typeof FIXED_PATHS): Crumb => ({ name: crumbName(global, which), href: path(key) });
  const contactHref = path("contact");

  // Language switch target: the counterpart page, else the other language's home (manager ruling, B4).
  const alternateOf = (group: string | null) => {
    const pair = group ? counterparts(urls, group, locale)[0] : undefined;
    return { locale: other, href: pair?.path ?? FIXED_PATHS.home[other] };
  };

  const shell = (nav: NavKey | null, crumbs: Crumb[] | null, closing: string | null, group: string | null) => ({
    locale,
    path: pathname,
    global,
    alternate: alternateOf(group),
    nav,
    crumbs,
    closing: closing ? { href: closing } : null,
    consent,
    // GTM only on the indexable production site (manager ruling, B4); consent is checked in the head builder.
    gtmId: rc.env.indexable && !preview ? rc.env.gtmId : null,
    year,
    // The preview bar's "leave preview" link: the same address without the parameter.
    preview: preview ? { exit: exitHref(pathname, searchParams) } : null,
  });

  // hreflang only for an unfiltered, indexable page whose every language version is published and indexable.
  const alternatesFor = (group: string, head: HeadInfo): HeadInfo["alternates"] => {
    if (!rc.env.indexable || head.robots !== "index" || FILTERS.some((f) => searchParams.has(f))) return null;
    if (head.canonicalPath !== pathname) return null;
    return hreflangSet(urls, group)?.map((u) => ({ locale: u.locale, path: u.path })) ?? null;
  };

  const build = (status: number, tpl: Template, sh: ReturnType<typeof shell>, head: HeadInfo, group: string | null): Loaded => ({
    status,
    data: { ...sh, ...tpl } as PageData,
    head: preview ? { ...head, robots: "noindex", alternates: null, preview: true } : { ...head, alternates: status === 200 && group ? alternatesFor(group, head) : null },
  });

  const notFound = async (): Promise<Loaded> => {
    const d = await loadNotFound(ctx);
    return build(404, { template: "notFound", data: d }, shell(null, null, null, null), {
      title: fullTitle(d.seo.metaTitle),
      description: d.seo.metaDescription,
      robots: "noindex",
      canonicalPath: null,
      ogType: "website",
      ogImage: null,
      preloadImage: null,
      schema: { type: "none" },
      alternates: null,
    }, null);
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
    alternates: null,
    ...extra,
  });

  switch (route.id) {
    case "home": {
      const d = await loadHome(ctx);
      const regionText = d.regions.map((r) => ({
        heading: [...new Set(r.locations.map((l) => l.country))].join(", "),
        cities: listJoin(r.locations.map((l) => l.city), locale),
      }));
      return build(200, { template: "home", data: d, regionText }, shell("home", null, contactHref, fixedGroup("home")), base(d.seo, { type: "home" }), fixedGroup("home"));
    }
    case "services": {
      const [d, cards] = await Promise.all([loadServicesOverview(ctx), loadCaseCards(ctx)]);
      // Three cases tagged with two or more disciplines (services.md section 4 note).
      const cases = cards.filter((x) => x.services.length >= 2).slice(0, 3);
      const group = fixedGroup("services");
      return build(200, { template: "services", data: d, cases }, shell("services", [home, { name: crumbName(global, "services") }], contactHref, group), base(d.seo, { type: "list", page: "CollectionPage", items: d.services.map((s) => s.path) }), group);
    }
    case "service": {
      const d = await loadServicePage(ctx, route.slug);
      if (!d) return notFound();
      const s = d.service;
      const group = `service:${s.id}`;
      // ?service= carries the service key in both languages (N4 proposal).
      return build(200, { template: "service", data: d }, shell("services", [home, crumbTo("services", "services"), { name: s.name }], `${contactHref}?service=${encodeURIComponent(s.key)}`, group), base(s.seo, { type: "service", name: s.name }, { ogImage: s.ogImage }), group);
    }
    case "about": {
      const d = await loadAbout(ctx);
      const group = fixedGroup("about");
      return build(200, { template: "about", data: d }, shell("about", [home, { name: crumbName(global, "about") }], contactHref, group), base(d.seo, { type: "about" }, { labels: d.labels.map((l) => ({ key: l.key, name: l.name, url: l.websiteUrl })) }), group);
    }
    case "team": {
      const label = searchParams.get("label");
      const d = await loadTeam(ctx, label);
      const group = fixedGroup("team");
      // Canonical stays the unfiltered page (technical SEO section 4).
      return build(200, { template: "team", data: d }, shell("team", [home, crumbTo("about", "about"), { name: crumbName(global, "team") }], contactHref, group), base(d.seo, { type: "team" }), group);
    }
    case "caseStudies": {
      const d = await loadCaseStudyIndex(ctx, searchParams.get("service"));
      const group = fixedGroup("caseStudies");
      return build(200, { template: "caseStudies", data: d }, shell("caseStudies", [home, { name: crumbName(global, "caseStudies") }], contactHref, group), base(d.seo, { type: "list", page: "CollectionPage", items: d.filter.unknown ? [] : d.caseStudies.map((x) => x.path) }), group);
    }
    case "caseStudy": {
      const d = await loadCaseStudyPage(ctx, route.slug);
      if (!d) return notFound();
      const cs = d.caseStudy;
      const group = `case:${cs.id}`;
      return build(
        200,
        { template: "caseStudy", data: d },
        shell("caseStudies", [home, crumbTo("caseStudies", "caseStudies"), { name: cs.clientName }], contactHref, group),
        base(cs.seo, { type: "caseStudy", headline: cs.title, clientName: cs.clientName, published: cs.publishedAt, modified: cs.publishedAt, image: cs.ogImage }, { ogType: "article", ogImage: cs.ogImage, preloadImage: cs.hero }),
        group,
      );
    }
    case "blog": {
      const all = await loadBlogIndex(ctx);
      const page = route.page;
      const pages = Math.max(1, Math.ceil(all.posts.length / PAGE_SIZE));
      if (page > pages) return notFound();
      const d = { ...all, posts: all.posts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) };
      const seo = { ...d.seo, noindex: d.seo.noindex || all.posts.length === 0 };
      const group = fixedGroup("blog");
      // Page 2 and later: self canonical, no hreflang (the two languages list different posts).
      return build(
        200,
        { template: "blog", data: d, dates: postDates(d.posts, locale), page, pages },
        shell(null, [home, { name: crumbName(global, "blog") }], contactHref, group),
        base(seo, { type: "list", page: "CollectionPage", items: d.posts.map((p) => p.path) }, { canonicalPath: blogPagePath(locale, page) }),
        page === 1 ? group : null,
      );
    }
    case "post": {
      const d = await loadPostPage(ctx, route.slug);
      if (!d) return notFound();
      const p = d.post;
      const group = `post:${p.id}`;
      const author = p.author ? { name: [p.author.firstName, p.author.lastName].filter(Boolean).join(" "), jobTitle: p.author.role } : null;
      return build(
        200,
        { template: "post", data: d, dates: postDates([p, ...p.more], locale) },
        shell(null, [home, crumbTo("blog", "blog"), { name: p.title }], contactHref, group),
        base(p.seo, { type: "post", headline: p.title, published: p.publishedAt, modified: p.updatedAt, image: p.ogImage, author }, { ogType: "article", ogImage: p.ogImage, preloadImage: p.cover }),
        group,
      );
    }
    case "contact": {
      const d = await loadContact(ctx);
      const selected = await serviceKeyFor(ctx, searchParams.get("service"));
      const form: ContactFormState = rc.contact?.form ?? { values: emptyContactValues(selected ?? ""), errors: {}, formError: null, token: rc.contact?.token(locale) ?? "" };
      const group = fixedGroup("contact");
      return build(200, { template: "contact", data: d, form }, shell("contact", [home, { name: crumbName(global, "contact") }], null, group), base(d.seo, { type: "contact" }), group);
    }
    case "thankYou": {
      const d = await loadThankYou(ctx);
      const group = fixedGroup("thankYou");
      return build(200, { template: "thankYou", data: d }, shell(null, null, null, group), base(d.seo, { type: "thankYou" }), group);
    }
    case "privacy":
    case "terms": {
      // Legal pages answer 200 with their intro until the client's text arrives (manager ruling; B7 launch check fails).
      const d = await loadLegal(ctx, route.id);
      const group = fixedGroup(route.id);
      return build(
        200,
        { template: "legal", data: d, which: route.id, updated: d.updatedAt ? formatDate(d.updatedAt, locale) : null },
        shell(null, [home, { name: crumbName(global, route.id) }], null, group),
        base(d.seo, { type: "legal" }),
        group,
      );
    }
    default:
      return notFound();
  }
}

function exitHref(pathname: string, params: URLSearchParams): string {
  const rest = new URLSearchParams(params);
  rest.delete("preview");
  const q = rest.toString();
  return q ? `${pathname}?${q}` : pathname;
}

// The service key for ?service=<key> on the contact page, or null.
async function serviceKeyFor(ctx: ContentContext, key: string | null): Promise<string | null> {
  if (!key) return null;
  return (await loadServices(ctx)).find((s) => s.key === key)?.key ?? null;
}

