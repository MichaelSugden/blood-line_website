import {
  type AnyPgColumn,
  boolean,
  char,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { contentColumns, locale } from "./common";
import { media, mediaRef } from "./media";

// Rich text is a TipTap/ProseMirror JSON document, validated by the publish schema.
export type RichText = { type: "doc"; content?: unknown[] };
export type ProcessStep = { title: string; text: string };
// Key services carry a title and a line of text in the copy (deviation from string[] flagged in worklog-b2.md).
export type KeyService = { title: string; text: string };
export type Metric = { value: string; label: string };

export const locationRegion = pgEnum("location_region", ["europe", "africa"]);

const ts = (name: string) => timestamp(name, { withTimezone: true });
const sortOrder = () => integer("sort_order").notNull().default(0);
const isPublished = () => boolean("is_published").notNull().default(false);
const statusSortIndex = (table: string, t: { status: AnyPgColumn; sortOrder: AnyPgColumn }) =>
  index(`${table}_status_sort_order_idx`).on(t.status, t.sortOrder);

// 4.6
export const labels = pgTable(
  "labels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    name: text("name").notNull(),
    logoMediaId: mediaRef("logo_media_id"),
    logoDarkMediaId: mediaRef("logo_dark_media_id"),
    leadReviewerName: text("lead_reviewer_name"),
    sortOrder: sortOrder(),
    ...contentColumns(),
  },
  (t) => [statusSortIndex("labels", t)],
);

export const labelTranslations = pgTable(
  "label_translations",
  {
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    discipline: text("discipline").notNull(),
    tagline: text("tagline").notNull(),
    description: jsonb("description").$type<RichText>().notNull(),
    websiteUrl: text("website_url"),
    isPublished: isPublished(),
  },
  (t) => [primaryKey({ columns: [t.labelId, t.locale] })],
);

// 4.7
export const locations = pgTable(
  "locations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    countryCode: char("country_code", { length: 2 }).notNull(),
    region: locationRegion("region").notNull(),
    address: text("address"),
    sortOrder: sortOrder(),
    ...contentColumns(),
  },
  (t) => [statusSortIndex("locations", t)],
);

export const locationTranslations = pgTable(
  "location_translations",
  {
    locationId: uuid("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    city: text("city").notNull(),
    displayName: text("display_name").notNull(),
    isPublished: isPublished(),
  },
  (t) => [primaryKey({ columns: [t.locationId, t.locale] })],
);

export const locationLabels = pgTable(
  "location_labels",
  {
    locationId: uuid("location_id")
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "cascade" }),
    // Orders a label's countries as the copy lists them.
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.locationId, t.labelId] })],
);

// 4.8
export const services = pgTable(
  "services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    key: text("key").notNull().unique(),
    anchor: text("anchor").notNull().unique(),
    icon: text("icon"),
    sortOrder: sortOrder(),
    ...contentColumns(),
  },
  (t) => [statusSortIndex("services", t)],
);

export const serviceLabels = pgTable(
  "service_labels",
  {
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "restrict" }),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.labelId] })],
);

export const serviceTranslations = pgTable(
  "service_translations",
  {
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    shortName: text("short_name").notNull(),
    subtitle: text("subtitle").notNull(),
    intro: jsonb("intro").$type<RichText>().notNull(),
    summary: text("summary").notNull(),
    keyServices: jsonb("key_services").$type<KeyService[]>().notNull(),
    idealFor: jsonb("ideal_for").$type<string[]>(),
    processSteps: jsonb("process_steps").$type<ProcessStep[]>().notNull(),
    formLabel: text("form_label").notNull(),
    isPublished: isPublished(),
    metaTitle: text("meta_title").notNull(),
    metaDescription: text("meta_description").notNull(),
    ogMediaId: mediaRef("og_media_id"),
  },
  (t) => [
    primaryKey({ columns: [t.serviceId, t.locale] }),
    uniqueIndex("service_translations_locale_slug_key").on(t.locale, t.slug),
  ],
);

// 4.9
export const teamMembers = pgTable(
  "team_members",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name"),
    photoMediaId: mediaRef("photo_media_id"),
    locationId: uuid("location_id").references(() => locations.id, { onDelete: "restrict" }),
    linkedinUrl: text("linkedin_url"),
    consentRecordedAt: ts("consent_recorded_at"),
    sortOrder: sortOrder(),
    legacyWpId: integer("legacy_wp_id").unique(),
    ...contentColumns(),
  },
  (t) => [statusSortIndex("team_members", t)],
);

export const teamMemberLabels = pgTable(
  "team_member_labels",
  {
    teamMemberId: uuid("team_member_id")
      .notNull()
      .references(() => teamMembers.id, { onDelete: "cascade" }),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "restrict" }),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.teamMemberId, t.labelId] })],
);

export const teamMemberTranslations = pgTable(
  "team_member_translations",
  {
    teamMemberId: uuid("team_member_id")
      .notNull()
      .references(() => teamMembers.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    role: text("role"),
    isPublished: isPublished(),
  },
  (t) => [primaryKey({ columns: [t.teamMemberId, t.locale] })],
);

// 4.10
export const clientLogos = pgTable(
  "client_logos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    logoMediaId: mediaRef("logo_media_id").notNull(),
    websiteUrl: text("website_url"),
    showOnHome: boolean("show_on_home").notNull().default(false),
    relatedCaseStudyId: uuid("related_case_study_id").references((): AnyPgColumn => caseStudies.id, {
      onDelete: "set null",
    }),
    sortOrder: sortOrder(),
    permissionConfirmedAt: ts("permission_confirmed_at"),
    permissionNote: text("permission_note"),
    ...contentColumns(),
  },
  (t) => [statusSortIndex("client_logos", t)],
);

// 4.11
export const caseStudies = pgTable(
  "case_studies",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clientName: text("client_name").notNull(),
    cardMediaId: mediaRef("card_media_id").notNull(),
    heroMediaId: mediaRef("hero_media_id"),
    aboutMediaId: mediaRef("about_media_id"),
    challengeMediaId: mediaRef("challenge_media_id"),
    strategyMediaId: mediaRef("strategy_media_id"),
    resultsMediaId: mediaRef("results_media_id"),
    primaryServiceId: uuid("primary_service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    showOnHome: boolean("show_on_home").notNull().default(false),
    figuresConfirmedAt: ts("figures_confirmed_at"),
    ownerLabelLead: text("owner_label_lead"),
    publishedAt: ts("published_at").notNull(),
    sortOrder: sortOrder(),
    legacyWpId: integer("legacy_wp_id").unique(),
    ...contentColumns(),
  },
  (t) => [statusSortIndex("case_studies", t)],
);

export const caseStudyTranslations = pgTable(
  "case_study_translations",
  {
    caseStudyId: uuid("case_study_id")
      .notNull()
      .references(() => caseStudies.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    cardTitle: text("card_title").notNull(),
    subtitle: text("subtitle").notNull(),
    cardSummary: text("card_summary").notNull(),
    metrics: jsonb("metrics").$type<Metric[]>().notNull().default([]),
    aboutCompany: jsonb("about_company").$type<RichText>().notNull(),
    challenge: jsonb("challenge").$type<RichText>().notNull(),
    strategy: jsonb("strategy").$type<RichText>().notNull(),
    results: jsonb("results").$type<RichText>().notNull(),
    metaTitle: text("meta_title").notNull(),
    metaDescription: text("meta_description").notNull(),
    ogMediaId: mediaRef("og_media_id"),
    isPublished: isPublished(),
  },
  (t) => [
    primaryKey({ columns: [t.caseStudyId, t.locale] }),
    uniqueIndex("case_study_translations_locale_slug_key").on(t.locale, t.slug),
  ],
);

export const caseStudyServices = pgTable(
  "case_study_services",
  {
    caseStudyId: uuid("case_study_id")
      .notNull()
      .references(() => caseStudies.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.caseStudyId, t.serviceId] })],
);

export const caseStudyLabels = pgTable(
  "case_study_labels",
  {
    caseStudyId: uuid("case_study_id")
      .notNull()
      .references(() => caseStudies.id, { onDelete: "cascade" }),
    labelId: uuid("label_id")
      .notNull()
      .references(() => labels.id, { onDelete: "restrict" }),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.caseStudyId, t.labelId] })],
);

export const caseStudyGallery = pgTable(
  "case_study_gallery",
  {
    caseStudyId: uuid("case_study_id")
      .notNull()
      .references(() => caseStudies.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "restrict" }),
    sortOrder: sortOrder(),
  },
  (t) => [primaryKey({ columns: [t.caseStudyId, t.mediaId] })],
);

// 4.12
export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Optional: a post may wait for its cover image (copy blog-b1.md, blog-b3.md).
    coverMediaId: mediaRef("cover_media_id"),
    authorTeamMemberId: uuid("author_team_member_id").references(() => teamMembers.id, { onDelete: "set null" }),
    labelId: uuid("label_id").references(() => labels.id, { onDelete: "restrict" }),
    relatedCaseStudyId: uuid("related_case_study_id").references(() => caseStudies.id, { onDelete: "set null" }),
    publishedAt: ts("published_at").notNull(),
    ...contentColumns(),
  },
  (t) => [index("posts_status_published_at_idx").on(t.status, t.publishedAt.desc())],
);

export const postServices = pgTable(
  "post_services",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    serviceId: uuid("service_id")
      .notNull()
      .references(() => services.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.serviceId] })],
);

export const postTranslations = pgTable(
  "post_translations",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    excerpt: text("excerpt").notNull(),
    body: jsonb("body").$type<RichText>().notNull(),
    metaTitle: text("meta_title").notNull(),
    metaDescription: text("meta_description").notNull(),
    ogMediaId: mediaRef("og_media_id"),
    isPublished: isPublished(),
  },
  (t) => [
    primaryKey({ columns: [t.postId, t.locale] }),
    uniqueIndex("post_translations_locale_slug_key").on(t.locale, t.slug),
  ],
);

export const postMediaRefs = pgTable(
  "post_media_refs",
  {
    postId: uuid("post_id")
      .notNull()
      .references(() => posts.id, { onDelete: "cascade" }),
    locale: locale("locale").notNull(),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "restrict" }),
  },
  (t) => [primaryKey({ columns: [t.postId, t.locale, t.mediaId] })],
);
