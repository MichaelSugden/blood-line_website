import { schema } from "@workspace/db";
import type { KeyService, Metric, ProcessStep } from "@workspace/db/schema";
import { itemPath } from "@workspace/i18n";
import { and, asc, desc, eq, inArray, lte } from "drizzle-orm";
import { hasConfirm } from "../rich-text/confirm";
import { type ContentContext, liveDate, liveLocale, liveStatus, loadMedia, type MediaView, publishedPostSlugs, richHtml } from "./common";

// Plain-text values with a placeholder are left out in fallback mode (they have no stored fallback).
export const ships = (ctx: ContentContext, text: string | null | undefined): text is string =>
  typeof text === "string" && !((ctx.confirm ?? "highlight") === "fallback" && hasConfirm(text));

const regionNames = (locale: string) => new Intl.DisplayNames([locale], { type: "region" });

export type ServiceRef = { id: string; key: string; anchor: string; slug: string; name: string; shortName: string; path: string };
export type ServiceTeaser = ServiceRef & { subtitle: string; summary: string; formLabel: string; keyServices: KeyService[] };

export async function loadServices(ctx: ContentContext): Promise<ServiceTeaser[]> {
  const rows = await ctx.db
    .select()
    .from(schema.services)
    .innerJoin(schema.serviceTranslations, eq(schema.serviceTranslations.serviceId, schema.services.id))
    .where(
      and(
        liveStatus(ctx, schema.services.status),
        eq(schema.serviceTranslations.locale, ctx.locale),
        liveLocale(ctx, schema.serviceTranslations.isPublished),
      ),
    )
    .orderBy(asc(schema.services.sortOrder));
  return rows.map(({ services: s, service_translations: t }) => ({
    id: s.id,
    key: s.key,
    anchor: s.anchor,
    slug: t.slug,
    name: t.name,
    shortName: t.shortName,
    path: itemPath("service", ctx.locale, t.slug),
    subtitle: t.subtitle,
    summary: t.summary,
    formLabel: t.formLabel,
    keyServices: t.keyServices,
  }));
}

export type ServiceDetail = ServiceTeaser & {
  introHtml: string;
  idealFor: string[];
  processSteps: ProcessStep[];
  seo: { metaTitle: string; metaDescription: string; noindex: boolean };
  ogImage: MediaView | null;
};

export async function loadServiceDetail(ctx: ContentContext, slug: string): Promise<ServiceDetail | null> {
  const [row] = await ctx.db
    .select()
    .from(schema.services)
    .innerJoin(schema.serviceTranslations, eq(schema.serviceTranslations.serviceId, schema.services.id))
    .where(
      and(
        liveStatus(ctx, schema.services.status),
        eq(schema.serviceTranslations.locale, ctx.locale),
        liveLocale(ctx, schema.serviceTranslations.isPublished),
        eq(schema.serviceTranslations.slug, slug),
      ),
    );
  if (!row) return null;
  const { services: s, service_translations: t } = row;
  const media = await loadMedia(ctx, [t.ogMediaId]);
  return {
    id: s.id,
    key: s.key,
    anchor: s.anchor,
    slug: t.slug,
    name: t.name,
    shortName: t.shortName,
    path: itemPath("service", ctx.locale, t.slug),
    subtitle: t.subtitle,
    summary: t.summary,
    formLabel: t.formLabel,
    keyServices: t.keyServices,
    introHtml: await richHtml(ctx, t.intro),
    idealFor: (t.idealFor ?? []).filter((i) => ships(ctx, i)),
    processSteps: t.processSteps,
    seo: { metaTitle: t.metaTitle, metaDescription: t.metaDescription, noindex: false },
    ogImage: t.ogMediaId ? (media.get(t.ogMediaId) ?? null) : null,
  };
}

export type LabelView = {
  id: string;
  key: string;
  name: string;
  discipline: string;
  tagline: string;
  descriptionHtml: string;
  countries: string[];
  websiteUrl: string | null;
  logo: MediaView | null;
  services: ServiceRef[];
  publishedTeamCount: number;
};

export async function loadLabels(ctx: ContentContext): Promise<LabelView[]> {
  const rows = await ctx.db
    .select()
    .from(schema.labels)
    .innerJoin(schema.labelTranslations, eq(schema.labelTranslations.labelId, schema.labels.id))
    .where(
      and(liveStatus(ctx, schema.labels.status), eq(schema.labelTranslations.locale, ctx.locale), liveLocale(ctx, schema.labelTranslations.isPublished)),
    )
    .orderBy(asc(schema.labels.sortOrder));
  const ids = rows.map((r) => r.labels.id);
  if (!ids.length) return [];
  // Countries come from the offices each label works from, in the label's own order (location_labels.sort_order).
  const offices = await ctx.db
    .select({ labelId: schema.locationLabels.labelId, code: schema.locations.countryCode })
    .from(schema.locationLabels)
    .innerJoin(schema.locations, eq(schema.locations.id, schema.locationLabels.locationId))
    .where(and(inArray(schema.locationLabels.labelId, ids), liveStatus(ctx, schema.locations.status)))
    .orderBy(asc(schema.locationLabels.sortOrder), asc(schema.locations.sortOrder));
  const services = await loadServices(ctx);
  const delivered = await ctx.db
    .select()
    .from(schema.serviceLabels)
    .where(inArray(schema.serviceLabels.labelId, ids))
    .orderBy(asc(schema.serviceLabels.sortOrder));
  const team = await publishedTeam(ctx);
  const media = await loadMedia(ctx, rows.map((r) => r.labels.logoMediaId));
  const names = regionNames(ctx.locale);
  const posts = await publishedPostSlugs(ctx);
  const out: LabelView[] = [];
  for (const { labels: l, label_translations: t } of rows) {
    const codes = [...new Set(offices.filter((o) => o.labelId === l.id).map((o) => o.code))];
    out.push({
      id: l.id,
      key: l.key,
      name: l.name,
      discipline: t.discipline,
      tagline: t.tagline,
      descriptionHtml: await richHtml(ctx, t.description, posts),
      countries: codes.map((c) => names.of(c) ?? c),
      websiteUrl: t.websiteUrl,
      logo: l.logoMediaId ? (media.get(l.logoMediaId) ?? null) : null,
      // Services in the overview order.
      services: services.filter((s) => delivered.some((d) => d.labelId === l.id && d.serviceId === s.id)),
      publishedTeamCount: team.filter((m) => m.labelKeys.includes(l.key)).length,
    });
  }
  return out;
}

export type LocationView = { id: string; city: string; displayName: string; countryCode: string; country: string; region: "europe" | "africa" };

export async function loadLocations(ctx: ContentContext): Promise<LocationView[]> {
  const rows = await ctx.db
    .select()
    .from(schema.locations)
    .innerJoin(schema.locationTranslations, eq(schema.locationTranslations.locationId, schema.locations.id))
    .where(
      and(
        liveStatus(ctx, schema.locations.status),
        eq(schema.locationTranslations.locale, ctx.locale),
        liveLocale(ctx, schema.locationTranslations.isPublished),
      ),
    )
    .orderBy(asc(schema.locations.sortOrder));
  const names = regionNames(ctx.locale);
  return rows.map(({ locations: l, location_translations: t }) => ({
    id: l.id,
    city: t.city,
    displayName: t.displayName,
    countryCode: l.countryCode,
    country: names.of(l.countryCode) ?? l.countryCode,
    region: l.region,
  }));
}

export type TeamMemberView = {
  id: string;
  firstName: string;
  lastName: string | null;
  role: string | null;
  photo: MediaView | null;
  city: string | null;
  labelKeys: string[];
};

// Members visible in the locale: published, consent recorded (strategy Q17) and the locale row published.
export async function publishedTeam(ctx: ContentContext): Promise<TeamMemberView[]> {
  const rows = await ctx.db
    .select()
    .from(schema.teamMembers)
    .innerJoin(schema.teamMemberTranslations, eq(schema.teamMemberTranslations.teamMemberId, schema.teamMembers.id))
    .where(
      and(
        liveStatus(ctx, schema.teamMembers.status),
        eq(schema.teamMemberTranslations.locale, ctx.locale),
        liveLocale(ctx, schema.teamMemberTranslations.isPublished),
      ),
    )
    .orderBy(asc(schema.teamMembers.sortOrder));
  const members = rows.filter((r) => r.team_members.consentRecordedAt !== null);
  if (!members.length) return [];
  const ids = members.map((r) => r.team_members.id);
  const links = await ctx.db
    .select({ memberId: schema.teamMemberLabels.teamMemberId, key: schema.labels.key })
    .from(schema.teamMemberLabels)
    .innerJoin(schema.labels, eq(schema.labels.id, schema.teamMemberLabels.labelId))
    .where(inArray(schema.teamMemberLabels.teamMemberId, ids))
    .orderBy(asc(schema.teamMemberLabels.sortOrder));
  const locations = await loadLocations(ctx);
  const media = await loadMedia(ctx, members.map((r) => r.team_members.photoMediaId));
  return members.map(({ team_members: m, team_member_translations: t }) => ({
    id: m.id,
    firstName: m.firstName,
    lastName: m.lastName,
    role: t.role,
    photo: m.photoMediaId ? (media.get(m.photoMediaId) ?? null) : null,
    city: locations.find((l) => l.id === m.locationId)?.city ?? null,
    labelKeys: links.filter((l) => l.memberId === m.id).map((l) => l.key),
  }));
}

export type CaseCard = {
  id: string;
  slug: string;
  path: string;
  clientName: string;
  cardTitle: string;
  cardSummary: string;
  primaryService: ServiceRef | null;
  services: ServiceRef[];
  image: MediaView | null;
  showOnHome: boolean;
  publishedAt: string;
};

type CaseRow = { case_studies: typeof schema.caseStudies.$inferSelect; case_study_translations: typeof schema.caseStudyTranslations.$inferSelect };

async function caseRows(ctx: ContentContext, slug?: string): Promise<CaseRow[]> {
  const conditions = [
    liveStatus(ctx, schema.caseStudies.status),
    eq(schema.caseStudyTranslations.locale, ctx.locale),
    liveLocale(ctx, schema.caseStudyTranslations.isPublished),
  ];
  if (slug) conditions.push(eq(schema.caseStudyTranslations.slug, slug));
  return ctx.db
    .select()
    .from(schema.caseStudies)
    .innerJoin(schema.caseStudyTranslations, eq(schema.caseStudyTranslations.caseStudyId, schema.caseStudies.id))
    .where(and(...conditions))
    .orderBy(asc(schema.caseStudies.sortOrder), desc(schema.caseStudies.publishedAt));
}

async function toCards(ctx: ContentContext, rows: CaseRow[]): Promise<CaseCard[]> {
  if (!rows.length) return [];
  const services = await loadServices(ctx);
  const tags = await ctx.db
    .select()
    .from(schema.caseStudyServices)
    .where(inArray(schema.caseStudyServices.caseStudyId, rows.map((r) => r.case_studies.id)))
    .orderBy(asc(schema.caseStudyServices.sortOrder));
  const media = await loadMedia(ctx, rows.map((r) => r.case_studies.cardMediaId));
  const ref = (s: ServiceTeaser): ServiceRef => ({ id: s.id, key: s.key, anchor: s.anchor, slug: s.slug, name: s.name, shortName: s.shortName, path: s.path });
  return rows.map(({ case_studies: c, case_study_translations: t }) => {
    const primary = services.find((s) => s.id === c.primaryServiceId);
    return {
      id: c.id,
      slug: t.slug,
      path: itemPath("caseStudy", ctx.locale, t.slug),
      clientName: c.clientName,
      cardTitle: t.cardTitle,
      cardSummary: t.cardSummary,
      primaryService: primary ? ref(primary) : null,
      services: tags
        .filter((x) => x.caseStudyId === c.id)
        .map((x) => services.find((s) => s.id === x.serviceId))
        .filter((s): s is ServiceTeaser => Boolean(s))
        .map(ref),
      image: media.get(c.cardMediaId) ?? null,
      showOnHome: c.showOnHome,
      publishedAt: c.publishedAt.toISOString(),
    };
  });
}

export async function loadCaseCards(ctx: ContentContext): Promise<CaseCard[]> {
  return toCards(ctx, await caseRows(ctx));
}

export type CaseStudyDetail = CaseCard & {
  title: string;
  subtitle: string;
  metrics: Metric[];
  hero: MediaView | null;
  sections: { about: string; challenge: string; strategy: string; results: string };
  sectionImages: { about: MediaView | null; challenge: MediaView | null; strategy: MediaView | null; results: MediaView | null };
  gallery: MediaView[];
  labels: { key: string; name: string }[];
  more: CaseCard[];
  seo: { metaTitle: string; metaDescription: string; noindex: boolean };
  ogImage: MediaView | null;
};

export async function loadCaseStudy(ctx: ContentContext, slug: string): Promise<CaseStudyDetail | null> {
  const [row] = await caseRows(ctx, slug);
  if (!row) return null;
  const [card] = await toCards(ctx, [row]);
  const { case_studies: c, case_study_translations: t } = row;
  const gallery = await ctx.db
    .select()
    .from(schema.caseStudyGallery)
    .where(eq(schema.caseStudyGallery.caseStudyId, c.id))
    .orderBy(asc(schema.caseStudyGallery.sortOrder));
  const ids = [c.heroMediaId, c.aboutMediaId, c.challengeMediaId, c.strategyMediaId, c.resultsMediaId, t.ogMediaId, c.cardMediaId, ...gallery.map((g) => g.mediaId)];
  const media = await loadMedia(ctx, ids);
  const pick = (id: string | null) => (id ? (media.get(id) ?? null) : null);
  const labels = await ctx.db
    .select({ key: schema.labels.key, name: schema.labels.name })
    .from(schema.caseStudyLabels)
    .innerJoin(schema.labels, eq(schema.labels.id, schema.caseStudyLabels.labelId))
    .where(and(eq(schema.caseStudyLabels.caseStudyId, c.id), liveStatus(ctx, schema.labels.status)))
    .orderBy(asc(schema.caseStudyLabels.sortOrder));
  // More case studies: three others, sharing a service first, then newest (data-model.md 4.11).
  const others = (await loadCaseCards(ctx)).filter((x) => x.id !== c.id);
  const shared = (x: CaseCard) => x.services.some((s) => card!.services.some((own) => own.id === s.id));
  const more = [...others].sort((a, b) => Number(shared(b)) - Number(shared(a)) || b.publishedAt.localeCompare(a.publishedAt)).slice(0, 3);
  const posts = await publishedPostSlugs(ctx);
  return {
    ...card!,
    title: t.title,
    subtitle: t.subtitle,
    // Result figures render only once confirmed (register item 9).
    metrics: c.figuresConfirmedAt ? t.metrics : [],
    hero: pick(c.heroMediaId),
    sections: {
      about: await richHtml(ctx, t.aboutCompany, posts),
      challenge: await richHtml(ctx, t.challenge, posts),
      strategy: await richHtml(ctx, t.strategy, posts),
      results: await richHtml(ctx, t.results, posts),
    },
    sectionImages: {
      about: pick(c.aboutMediaId),
      challenge: pick(c.challengeMediaId),
      strategy: pick(c.strategyMediaId),
      results: pick(c.resultsMediaId),
    },
    gallery: gallery.map((g) => media.get(g.mediaId)).filter((m): m is MediaView => Boolean(m)),
    labels,
    more,
    seo: { metaTitle: t.metaTitle, metaDescription: t.metaDescription, noindex: false },
    ogImage: pick(t.ogMediaId) ?? pick(c.cardMediaId),
  };
}

export type PostCard = {
  id: string;
  slug: string;
  path: string;
  title: string;
  excerpt: string;
  publishedAt: string;
  updatedAt: string;
  label: { key: string; name: string } | null;
  cover: MediaView | null;
};

type PostRow = { posts: typeof schema.posts.$inferSelect; post_translations: typeof schema.postTranslations.$inferSelect };

async function postRows(ctx: ContentContext, slug?: string): Promise<PostRow[]> {
  const conditions = [
    liveStatus(ctx, schema.posts.status),
    eq(schema.postTranslations.locale, ctx.locale),
    liveLocale(ctx, schema.postTranslations.isPublished),
    // A future date schedules the post.
    liveDate(ctx, schema.posts.publishedAt),
  ];
  if (slug) conditions.push(eq(schema.postTranslations.slug, slug));
  return ctx.db
    .select()
    .from(schema.posts)
    .innerJoin(schema.postTranslations, eq(schema.postTranslations.postId, schema.posts.id))
    .where(and(...conditions))
    .orderBy(desc(schema.posts.publishedAt));
}

async function toPostCards(ctx: ContentContext, rows: PostRow[]): Promise<PostCard[]> {
  if (!rows.length) return [];
  const labels = await ctx.db.select().from(schema.labels).where(liveStatus(ctx, schema.labels.status));
  const media = await loadMedia(ctx, rows.map((r) => r.posts.coverMediaId));
  return rows.map(({ posts: p, post_translations: t }) => {
    const label = labels.find((l) => l.id === p.labelId);
    return {
      id: p.id,
      slug: t.slug,
      path: itemPath("post", ctx.locale, t.slug),
      title: t.title,
      excerpt: t.excerpt,
      publishedAt: p.publishedAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      label: label ? { key: label.key, name: label.name } : null,
      cover: p.coverMediaId ? (media.get(p.coverMediaId) ?? null) : null,
    };
  });
}

export async function loadPostCards(ctx: ContentContext): Promise<PostCard[]> {
  return toPostCards(ctx, await postRows(ctx));
}

export type PostDetail = PostCard & {
  bodyHtml: string;
  author: { firstName: string; lastName: string | null; role: string | null } | null;
  relatedServices: ServiceRef[];
  relatedCase: { clientName: string; path: string } | null;
  more: PostCard[];
  // Counterpart in the other locale, for hreflang and the language switch; null for a single-language post.
  counterpart: { locale: string; path: string } | null;
  seo: { metaTitle: string; metaDescription: string; noindex: boolean };
  ogImage: MediaView | null;
};

export async function loadPost(ctx: ContentContext, slug: string): Promise<PostDetail | null> {
  const [row] = await postRows(ctx, slug);
  if (!row) return null;
  const { posts: p, post_translations: t } = row;
  const [card] = await toPostCards(ctx, [row]);
  const services = await loadServices(ctx);
  const tagged = await ctx.db.select().from(schema.postServices).where(eq(schema.postServices.postId, p.id));
  const cases = await loadCaseCards(ctx);
  const related = cases.find((c) => c.id === p.relatedCaseStudyId);
  const team = await publishedTeam(ctx);
  const author = team.find((m) => m.id === p.authorTeamMemberId);
  const other = ctx.locale === "en" ? "nl" : "en";
  const [pair] = await ctx.db
    .select()
    .from(schema.postTranslations)
    .where(and(eq(schema.postTranslations.postId, p.id), eq(schema.postTranslations.locale, other), liveLocale(ctx, schema.postTranslations.isPublished)));
  const media = await loadMedia(ctx, [t.ogMediaId]);
  return {
    ...card!,
    bodyHtml: await richHtml(ctx, t.body),
    author: author ? { firstName: author.firstName, lastName: author.lastName, role: author.role } : null,
    relatedServices: services
      .filter((s) => tagged.some((x) => x.serviceId === s.id))
      .map(({ id, key, anchor, slug: sl, name, shortName, path }) => ({ id, key, anchor, slug: sl, name, shortName, path })),
    relatedCase: related ? { clientName: related.clientName, path: related.path } : null,
    more: (await loadPostCards(ctx)).filter((x) => x.id !== p.id).slice(0, 3),
    counterpart: pair ? { locale: other, path: itemPath("post", other, pair.slug) } : null,
    seo: { metaTitle: t.metaTitle, metaDescription: t.metaDescription, noindex: false },
    ogImage: t.ogMediaId ? (media.get(t.ogMediaId) ?? null) : card!.cover,
  };
}
