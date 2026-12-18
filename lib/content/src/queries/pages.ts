import { schema } from "@workspace/db";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import type { CatalogEntry } from "../copy/catalog";
import { confirmHtml, confirmPlain, hasConfirm } from "../rich-text/confirm";
import { type ContentContext, finish, liveStatus, fixedCopy, fixedSeo, loadMedia, type MediaView, richHtml, type Seo } from "./common";
import {
  type CaseCard,
  type CaseStudyDetail,
  type LabelView,
  type LocationView,
  loadCaseCards,
  loadCaseStudy,
  loadLabels,
  loadLocations,
  loadPost,
  loadPostCards,
  loadServiceDetail,
  loadServices,
  type PostCard,
  type PostDetail,
  publishedTeam,
  type ServiceDetail,
  type ServiceTeaser,
  type TeamMemberView,
} from "./entities";

// One fixed copy line: text without brackets (for attributes), HTML with placeholders marked (R6), and its link.
export type CopyView = { text: string; html: string; href?: string };
export type PageCopy = Record<string, CopyView>;

// Fixed page images, matched on the imported file (scripts/seed-data/fixed-media.json).
export const FIXED_MEDIA = {
  "home.family.europe": "2026_02_Amsterdam-city-predictions-01-Adobe-Stock-1024x683-1.jpg",
  "home.family.africa": "2026_02_South-africa.avif",
} as const;

function view(ctx: ContentContext, e: CatalogEntry): CopyView | null {
  let text = e.text;
  if ((ctx.confirm ?? "highlight") === "fallback" && hasConfirm(text)) {
    if (e.ifNotConfirmed === undefined || hasConfirm(e.ifNotConfirmed)) return null;
    text = e.ifNotConfirmed;
  }
  return { text: confirmPlain(text), html: confirmHtml(text), ...(e.href ? { href: e.href } : {}) };
}

// Fixed copy for a page; lines with an unconfirmed value and no fallback drop out in fallback mode.
export function pageCopy(ctx: ContentContext, page: string): PageCopy {
  const out: PageCopy = {};
  for (const [key, entry] of Object.entries(fixedCopy(ctx.locale, page))) {
    const v = view(ctx, entry);
    if (v) out[key] = v;
  }
  return out;
}

export type SiteSettingsView = { organizationName: string; publicEmail: string; openingHours: string | null; sameAs: string[] };

export type GlobalData = {
  copy: PageCopy;
  settings: SiteSettingsView;
  // Q20: the footer blog link shows only when the language has a published post.
  hasPublishedPost: boolean;
};

async function loadGlobalRaw(ctx: ContentContext): Promise<GlobalData> {
  const [s] = await ctx.db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
  if (!s) throw new Error("site settings missing; run the seed");
  const hours = s.openingHours[ctx.locale] ?? null;
  return {
    copy: pageCopy(ctx, "global"),
    settings: {
      organizationName: s.organizationName,
      publicEmail: s.publicEmail,
      openingHours: hours && !((ctx.confirm ?? "highlight") === "fallback" && hasConfirm(hours)) ? hours : null,
      sameAs: s.sameAs,
    },
    hasPublishedPost: (await loadPostCards(ctx)).length > 0,
  };
}

export type ClientLogoView = { id: string; name: string; websiteUrl: string | null; logo: MediaView | null };

// Logos show only once permission is recorded (register item 8).
async function clientLogos(ctx: ContentContext, homeOnly: boolean): Promise<ClientLogoView[]> {
  const rows = await ctx.db
    .select()
    .from(schema.clientLogos)
    .where(
      and(
        liveStatus(ctx, schema.clientLogos.status),
        isNotNull(schema.clientLogos.permissionConfirmedAt),
        ...(homeOnly ? [eq(schema.clientLogos.showOnHome, true)] : []),
      ),
    )
    .orderBy(asc(schema.clientLogos.sortOrder));
  const media = await loadMedia(ctx, rows.map((r) => r.logoMediaId));
  return rows.map((r) => ({ id: r.id, name: r.name, websiteUrl: r.websiteUrl, logo: media.get(r.logoMediaId) ?? null }));
}

async function fixedImages(ctx: ContentContext): Promise<Record<keyof typeof FIXED_MEDIA, MediaView | null>> {
  const files = Object.values(FIXED_MEDIA);
  const rows = await ctx.db.select({ id: schema.media.id, file: schema.media.originalFilename }).from(schema.media).where(inArray(schema.media.originalFilename, files));
  const media = await loadMedia(ctx, rows.map((r) => r.id));
  const pick = (file: string) => {
    const row = rows.find((r) => r.file === file);
    return row ? (media.get(row.id) ?? null) : null;
  };
  return { "home.family.europe": pick(FIXED_MEDIA["home.family.europe"]), "home.family.africa": pick(FIXED_MEDIA["home.family.africa"]) };
}

export type FixedPage = { seo: Seo; copy: PageCopy };

export type HomeData = FixedPage & {
  regions: { region: "europe" | "africa"; locations: LocationView[]; image: MediaView | null }[];
  labels: LabelView[];
  services: ServiceTeaser[];
  caseStudies: CaseCard[];
  clientLogos: ClientLogoView[];
};

async function loadHomeRaw(ctx: ContentContext): Promise<HomeData> {
  const [seo, locations, labels, services, cases, logos, images] = await Promise.all([
    fixedSeo(ctx, "home"),
    loadLocations(ctx),
    loadLabels(ctx),
    loadServices(ctx),
    loadCaseCards(ctx),
    clientLogos(ctx, true),
    fixedImages(ctx),
  ]);
  return {
    seo,
    copy: pageCopy(ctx, "home"),
    regions: (["europe", "africa"] as const).map((region) => ({
      region,
      locations: locations.filter((l) => l.region === region),
      image: images[`home.family.${region}`],
    })),
    labels,
    services,
    caseStudies: cases.filter((c) => c.showOnHome),
    clientLogos: logos,
  };
}

export type ServicesOverviewData = FixedPage & { services: (ServiceTeaser & { labels: { key: string; name: string }[] })[] };

async function loadServicesOverviewRaw(ctx: ContentContext): Promise<ServicesOverviewData> {
  const [seo, services, labels] = await Promise.all([fixedSeo(ctx, "services"), loadServices(ctx), loadLabels(ctx)]);
  return {
    seo,
    copy: pageCopy(ctx, "services"),
    services: services.map((s) => ({
      ...s,
      labels: labels.filter((l) => l.services.some((x) => x.id === s.id)).map((l) => ({ key: l.key, name: l.name })),
    })),
  };
}

export type ServicePageData = {
  copy: PageCopy;
  service: ServiceDetail;
  labels: LabelView[];
  caseStudies: CaseCard[];
  otherServices: ServiceTeaser[];
};

async function loadServicePageRaw(ctx: ContentContext, slug: string): Promise<ServicePageData | null> {
  const service = await loadServiceDetail(ctx, slug);
  if (!service) return null;
  const [labels, cases, services] = await Promise.all([loadLabels(ctx), loadCaseCards(ctx), loadServices(ctx)]);
  return {
    copy: pageCopy(ctx, "services"),
    service,
    labels: labels.filter((l) => l.services.some((s) => s.id === service.id)),
    caseStudies: cases.filter((c) => c.services.some((s) => s.id === service.id)),
    otherServices: services.filter((s) => s.id !== service.id),
  };
}

export type AboutData = FixedPage & { labels: LabelView[]; locations: LocationView[] };

async function loadAboutRaw(ctx: ContentContext): Promise<AboutData> {
  const [seo, labels, locations] = await Promise.all([fixedSeo(ctx, "about"), loadLabels(ctx), loadLocations(ctx)]);
  return { seo, copy: pageCopy(ctx, "about"), labels, locations };
}

export type TeamData = FixedPage & {
  labels: { key: string; name: string; count: number }[];
  members: TeamMemberView[];
  // The label filter from the address: null for all, and `unknown` when it names no label.
  filter: { label: string | null; unknown: boolean };
};

async function loadTeamRaw(ctx: ContentContext, labelKey?: string | null): Promise<TeamData> {
  const [seo, labels, members] = await Promise.all([fixedSeo(ctx, "team"), loadLabels(ctx), publishedTeam(ctx)]);
  const known = labelKey ? labels.some((l) => l.key === labelKey) : true;
  const active = labelKey && known ? labelKey : null;
  return {
    seo,
    copy: pageCopy(ctx, "team"),
    labels: labels.map((l) => ({ key: l.key, name: l.name, count: l.publishedTeamCount })),
    members: active ? members.filter((m) => m.labelKeys.includes(active)) : members,
    filter: { label: active, unknown: !known },
  };
}

export type CaseStudyIndexData = FixedPage & {
  // Services that have at least one published case study, for the filter chips.
  services: ServiceTeaser[];
  caseStudies: CaseCard[];
  filter: { service: string | null; unknown: boolean };
};

// The ?service= value is the service key (the English slug) in both languages (Dutch open question N4, proposal).
async function loadCaseStudyIndexRaw(ctx: ContentContext, serviceKey?: string | null): Promise<CaseStudyIndexData> {
  const [seo, services, cases] = await Promise.all([fixedSeo(ctx, "case_studies"), loadServices(ctx), loadCaseCards(ctx)]);
  const withCases = services.filter((s) => cases.some((c) => c.services.some((x) => x.id === s.id)));
  const match = serviceKey ? withCases.find((s) => s.key === serviceKey) : undefined;
  return {
    seo,
    copy: pageCopy(ctx, "case-studies"),
    services: withCases,
    caseStudies: match ? cases.filter((c) => c.services.some((x) => x.id === match.id)) : cases,
    filter: { service: match?.key ?? null, unknown: Boolean(serviceKey) && !match },
  };
}

export type CaseStudyPageData = { copy: PageCopy; caseStudy: CaseStudyDetail };

async function loadCaseStudyPageRaw(ctx: ContentContext, slug: string): Promise<CaseStudyPageData | null> {
  const caseStudy = await loadCaseStudy(ctx, slug);
  return caseStudy ? { copy: pageCopy(ctx, "case-studies"), caseStudy } : null;
}

export type BlogIndexData = FixedPage & { posts: PostCard[] };

async function loadBlogIndexRaw(ctx: ContentContext): Promise<BlogIndexData> {
  const [seo, posts] = await Promise.all([fixedSeo(ctx, "blog"), loadPostCards(ctx)]);
  return { seo, copy: pageCopy(ctx, "blog"), posts };
}

export type PostPageData = { copy: PageCopy; post: PostDetail };

async function loadPostPageRaw(ctx: ContentContext, slug: string): Promise<PostPageData | null> {
  const post = await loadPost(ctx, slug);
  return post ? { copy: pageCopy(ctx, "blog"), post } : null;
}

export type ContactData = FixedPage & {
  // Form options in the service order; values are service keys.
  serviceOptions: { value: string; label: string }[];
  locations: LocationView[];
};

async function loadContactRaw(ctx: ContentContext): Promise<ContactData> {
  const [seo, services, locations] = await Promise.all([fixedSeo(ctx, "contact"), loadServices(ctx), loadLocations(ctx)]);
  return {
    seo,
    copy: pageCopy(ctx, "contact"),
    serviceOptions: services.map((s) => ({ value: s.key, label: s.formLabel })),
    locations,
  };
}

async function loadThankYouRaw(ctx: ContentContext): Promise<FixedPage> {
  return { seo: await fixedSeo(ctx, "thank_you"), copy: pageCopy(ctx, "thank-you") };
}

export type LegalData = FixedPage & {
  // The client's legal text (register item 10); null until it arrives.
  bodyHtml: string | null;
  updatedAt: string | null;
};

async function loadLegalRaw(ctx: ContentContext, page: "privacy" | "terms"): Promise<LegalData> {
  const [row] = await ctx.db
    .select()
    .from(schema.fixedPageTranslations)
    .where(and(eq(schema.fixedPageTranslations.pageKey, page), eq(schema.fixedPageTranslations.locale, ctx.locale)));
  if (!row) throw new Error(`fixed page ${page} has no ${ctx.locale} row; run the seed`);
  return {
    seo: { metaTitle: row.metaTitle, metaDescription: row.metaDescription, noindex: row.noindex },
    copy: pageCopy(ctx, "legal"),
    bodyHtml: row.body ? await richHtml(ctx, row.body) : null,
    updatedAt: row.body ? row.updatedAt.toISOString() : null,
  };
}

async function loadNotFoundRaw(ctx: ContentContext): Promise<FixedPage> {
  return { seo: await fixedSeo(ctx, "not_found"), copy: pageCopy(ctx, "404") };
}

// Page loaders, one per template (data-model.md section 3 visibility rules apply in every one).
export const loadGlobal = async (...a: Parameters<typeof loadGlobalRaw>) => finish(a[0], await loadGlobalRaw(...a));
export const loadHome = async (...a: Parameters<typeof loadHomeRaw>) => finish(a[0], await loadHomeRaw(...a));
export const loadServicesOverview = async (...a: Parameters<typeof loadServicesOverviewRaw>) => finish(a[0], await loadServicesOverviewRaw(...a));
export const loadServicePage = async (...a: Parameters<typeof loadServicePageRaw>) => finish(a[0], await loadServicePageRaw(...a));
export const loadAbout = async (...a: Parameters<typeof loadAboutRaw>) => finish(a[0], await loadAboutRaw(...a));
export const loadTeam = async (...a: Parameters<typeof loadTeamRaw>) => finish(a[0], await loadTeamRaw(...a));
export const loadCaseStudyIndex = async (...a: Parameters<typeof loadCaseStudyIndexRaw>) => finish(a[0], await loadCaseStudyIndexRaw(...a));
export const loadCaseStudyPage = async (...a: Parameters<typeof loadCaseStudyPageRaw>) => finish(a[0], await loadCaseStudyPageRaw(...a));
export const loadBlogIndex = async (...a: Parameters<typeof loadBlogIndexRaw>) => finish(a[0], await loadBlogIndexRaw(...a));
export const loadPostPage = async (...a: Parameters<typeof loadPostPageRaw>) => finish(a[0], await loadPostPageRaw(...a));
export const loadContact = async (...a: Parameters<typeof loadContactRaw>) => finish(a[0], await loadContactRaw(...a));
export const loadThankYou = async (...a: Parameters<typeof loadThankYouRaw>) => finish(a[0], await loadThankYouRaw(...a));
export const loadLegal = async (...a: Parameters<typeof loadLegalRaw>) => finish(a[0], await loadLegalRaw(...a));
export const loadNotFound = async (...a: Parameters<typeof loadNotFoundRaw>) => finish(a[0], await loadNotFoundRaw(...a));
