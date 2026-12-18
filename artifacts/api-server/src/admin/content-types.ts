import { CONTENT_SCHEMAS, type ContentTypeName } from "@workspace/api-zod";
import { schema } from "@workspace/db";
import type { ItemType } from "@workspace/i18n";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";

// One definition per content type (api-design.md 5.1, data-model.md 4.6 to 4.12); the engine in content.ts reads these.

// Drizzle tables are used through their column map; the engine only touches columns named here.
export type Table = PgTable & Record<string, PgColumn>;
const t = (x: unknown) => x as Table;

export type JoinDef = {
  // Record field holding the ordered id list.
  field: string;
  table: Table;
  ownerKey: string;
  targetKey: string;
  // Column that stores the list order, when the join table has one.
  orderKey?: string;
  // Table the ids must exist in.
  refs: RefTable;
  // Order column filled on insert with the next position among rows of the same target (team members per label).
  appendKey?: string;
};

export type RefTable = "media" | "labels" | "services" | "locations" | "team_members" | "case_studies";

export type TypeDef = {
  name: ContentTypeName;
  // audit_log.entity_type
  entity: string;
  table: Table;
  schemas: (typeof CONTENT_SCHEMAS)[ContentTypeName];
  tr: { table: Table; fkKey: string } | null;
  joins: JoinDef[];
  // Parent fields that hold ISO dates in the API and timestamps in the database.
  dates: string[];
  // Parent fields that reference other tables (checked before writing, 400 with the field name).
  refs: Record<string, RefTable>;
  // Writable by Admins only; an Editor who changes one gets 403 (auth-and-roles.md section 2).
  adminOnly: string[];
  // Locales publish together (data-model.md section 3) unless the type allows one locale on its own.
  perLocale: boolean;
  // URL type for slug change redirects.
  item: ItemType | null;
  sorted: boolean;
  // Publish rules: required text per translation and on the parent, rich text that must hold text, lists that need items.
  required: { parent: string[]; tr: string[]; rich: string[]; lists: string[] };
  // Media used by the item: parent fields (every locale) and translation fields (that locale).
  media: { parent: string[]; tr: string[]; gallery?: string; body?: string };
  // Field shown as the title in lists and searched by ?q=.
  title: { parent?: string; tr?: string };
};

export const TYPES: Record<ContentTypeName, TypeDef> = {
  labels: {
    name: "labels",
    entity: "label",
    table: t(schema.labels),
    schemas: CONTENT_SCHEMAS.labels,
    tr: { table: t(schema.labelTranslations), fkKey: "labelId" },
    joins: [],
    dates: [],
    refs: { logoMediaId: "media", logoDarkMediaId: "media" },
    adminOnly: [],
    perLocale: false,
    item: null,
    sorted: true,
    required: { parent: ["key", "name"], tr: ["discipline", "tagline"], rich: ["description"], lists: [] },
    media: { parent: ["logoMediaId", "logoDarkMediaId"], tr: [] },
    title: { parent: "name", tr: "tagline" },
  },
  locations: {
    name: "locations",
    entity: "location",
    table: t(schema.locations),
    schemas: CONTENT_SCHEMAS.locations,
    tr: { table: t(schema.locationTranslations), fkKey: "locationId" },
    joins: [{ field: "labelIds", table: t(schema.locationLabels), ownerKey: "locationId", targetKey: "labelId", orderKey: "sortOrder", refs: "labels" }],
    dates: [],
    refs: {},
    adminOnly: [],
    perLocale: false,
    item: null,
    sorted: true,
    required: { parent: ["countryCode"], tr: ["city", "displayName"], rich: [], lists: [] },
    media: { parent: [], tr: [] },
    title: { tr: "displayName" },
  },
  services: {
    name: "services",
    entity: "service",
    table: t(schema.services),
    schemas: CONTENT_SCHEMAS.services,
    tr: { table: t(schema.serviceTranslations), fkKey: "serviceId" },
    joins: [{ field: "labelIds", table: t(schema.serviceLabels), ownerKey: "serviceId", targetKey: "labelId", orderKey: "sortOrder", refs: "labels" }],
    dates: [],
    refs: {},
    adminOnly: [],
    perLocale: false,
    item: "service",
    sorted: true,
    required: {
      parent: ["key", "anchor"],
      tr: ["slug", "name", "shortName", "subtitle", "summary", "formLabel", "metaTitle", "metaDescription"],
      rich: ["intro"],
      lists: ["keyServices", "processSteps"],
    },
    media: { parent: [], tr: ["ogMediaId"] },
    title: { tr: "name" },
  },
  "team-members": {
    name: "team-members",
    entity: "team_member",
    table: t(schema.teamMembers),
    schemas: CONTENT_SCHEMAS["team-members"],
    tr: { table: t(schema.teamMemberTranslations), fkKey: "teamMemberId" },
    joins: [{ field: "labelIds", table: t(schema.teamMemberLabels), ownerKey: "teamMemberId", targetKey: "labelId", refs: "labels", appendKey: "sortOrder" }],
    dates: ["consentRecordedAt"],
    refs: { photoMediaId: "media", locationId: "locations" },
    adminOnly: ["consentRecordedAt"],
    perLocale: false,
    item: null,
    sorted: true,
    required: { parent: ["firstName"], tr: [], rich: [], lists: [] },
    media: { parent: ["photoMediaId"], tr: [] },
    title: { parent: "firstName", tr: "role" },
  },
  "client-logos": {
    name: "client-logos",
    entity: "client_logo",
    table: t(schema.clientLogos),
    schemas: CONTENT_SCHEMAS["client-logos"],
    tr: null,
    joins: [],
    dates: ["permissionConfirmedAt"],
    refs: { logoMediaId: "media", relatedCaseStudyId: "case_studies" },
    adminOnly: ["permissionConfirmedAt", "permissionNote"],
    perLocale: false,
    item: null,
    sorted: true,
    required: { parent: ["name"], tr: [], rich: [], lists: [] },
    // The client name is the alt text in both languages (data-model.md section 3), so no alt rule applies.
    media: { parent: [], tr: [] },
    title: { parent: "name" },
  },
  "case-studies": {
    name: "case-studies",
    entity: "case_study",
    table: t(schema.caseStudies),
    schemas: CONTENT_SCHEMAS["case-studies"],
    tr: { table: t(schema.caseStudyTranslations), fkKey: "caseStudyId" },
    joins: [
      { field: "serviceIds", table: t(schema.caseStudyServices), ownerKey: "caseStudyId", targetKey: "serviceId", orderKey: "sortOrder", refs: "services" },
      { field: "labelIds", table: t(schema.caseStudyLabels), ownerKey: "caseStudyId", targetKey: "labelId", orderKey: "sortOrder", refs: "labels" },
      { field: "galleryMediaIds", table: t(schema.caseStudyGallery), ownerKey: "caseStudyId", targetKey: "mediaId", orderKey: "sortOrder", refs: "media" },
    ],
    dates: ["figuresConfirmedAt", "publishedAt"],
    refs: {
      cardMediaId: "media",
      heroMediaId: "media",
      aboutMediaId: "media",
      challengeMediaId: "media",
      strategyMediaId: "media",
      resultsMediaId: "media",
      primaryServiceId: "services",
    },
    adminOnly: [],
    perLocale: false,
    item: "caseStudy",
    sorted: true,
    required: {
      parent: ["clientName"],
      tr: ["slug", "title", "cardTitle", "subtitle", "cardSummary", "metaTitle", "metaDescription"],
      rich: ["aboutCompany", "challenge", "strategy", "results"],
      lists: [],
    },
    media: { parent: ["cardMediaId", "heroMediaId", "aboutMediaId", "challengeMediaId", "strategyMediaId", "resultsMediaId"], tr: ["ogMediaId"], gallery: "galleryMediaIds" },
    title: { parent: "clientName", tr: "title" },
  },
  posts: {
    name: "posts",
    entity: "post",
    table: t(schema.posts),
    schemas: CONTENT_SCHEMAS.posts,
    tr: { table: t(schema.postTranslations), fkKey: "postId" },
    joins: [{ field: "serviceIds", table: t(schema.postServices), ownerKey: "postId", targetKey: "serviceId", refs: "services" }],
    dates: ["publishedAt"],
    refs: { coverMediaId: "media", authorTeamMemberId: "team_members", labelId: "labels", relatedCaseStudyId: "case_studies" },
    adminOnly: [],
    // Blog posts publish per language (strategy user-journeys.md "Publish a blog post in Dutch only"; worklog-b6a.md).
    perLocale: true,
    item: "post",
    sorted: false,
    required: { parent: [], tr: ["slug", "title", "excerpt", "metaTitle", "metaDescription"], rich: ["body"], lists: [] },
    media: { parent: ["coverMediaId"], tr: ["ogMediaId"], body: "body" },
    title: { tr: "title" },
  },
};

export const REF_TABLES: Record<RefTable, Table> = {
  media: t(schema.media),
  labels: t(schema.labels),
  services: t(schema.services),
  locations: t(schema.locations),
  team_members: t(schema.teamMembers),
  case_studies: t(schema.caseStudies),
};
