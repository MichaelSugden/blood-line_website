import { z } from "zod/v4";
import { idList, idRef, isoDate, optText, richText, richTextWithImages, slug, text, uuid, webUrl } from "./common";

// Save schemas for the seven content types (api-design.md 5.1, data-model.md 4.6 to 4.12). They check shape and limits;
// the publish rules (required text, alt text, consent, permission, title length) are checked on publish.

export const CONTENT_TYPES = ["labels", "locations", "services", "team-members", "client-logos", "case-studies", "posts"] as const;
export type ContentTypeName = (typeof CONTENT_TYPES)[number];

const metaFields = { metaTitle: text(200), metaDescription: text(400), ogMediaId: idRef };
const titledText = z.object({ title: text(200), text: text(2000) }).strict();

export const labelParent = z
  .object({
    key: z.string().max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "invalid_key"),
    name: text(80),
    logoMediaId: idRef,
    logoDarkMediaId: idRef,
    leadReviewerName: optText(120),
  })
  .strict();
export const labelTranslation = z.object({ discipline: text(120), tagline: text(300), description: richText, websiteUrl: webUrl }).strict();

export const locationParent = z
  .object({
    countryCode: z.string().regex(/^[A-Z]{2}$/, "invalid_country"),
    region: z.enum(["europe", "africa"]),
    address: optText(300),
    labelIds: idList(0, 20),
  })
  .strict();
export const locationTranslation = z.object({ city: text(120), displayName: text(160) }).strict();

export const serviceParent = z
  .object({
    key: z.string().max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "invalid_key"),
    anchor: z.string().max(60).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "invalid_anchor"),
    icon: optText(60),
    labelIds: idList(0, 20),
  })
  .strict();
export const serviceTranslation = z
  .object({
    slug,
    name: text(160),
    shortName: text(80),
    subtitle: text(300),
    intro: richText,
    summary: text(1000),
    keyServices: z.array(titledText).max(20),
    idealFor: z.array(text(300)).max(20).nullable(),
    processSteps: z.array(titledText).max(20),
    formLabel: text(120),
    ...metaFields,
  })
  .strict();

export const teamMemberParent = z
  .object({
    firstName: text(80),
    lastName: optText(80),
    photoMediaId: idRef,
    locationId: idRef,
    linkedinUrl: webUrl,
    // Admin only (auth-and-roles.md section 2).
    consentRecordedAt: isoDate.nullable(),
    labelIds: idList(1, 10),
  })
  .strict();
export const teamMemberTranslation = z.object({ role: optText(160) }).strict();

export const clientLogoParent = z
  .object({
    name: text(120),
    logoMediaId: uuid,
    websiteUrl: webUrl,
    showOnHome: z.boolean(),
    relatedCaseStudyId: idRef,
    // Admin only (register item 8).
    permissionConfirmedAt: isoDate.nullable(),
    permissionNote: optText(1000),
  })
  .strict();

export const caseStudyParent = z
  .object({
    clientName: text(160),
    cardMediaId: uuid,
    heroMediaId: idRef,
    aboutMediaId: idRef,
    challengeMediaId: idRef,
    strategyMediaId: idRef,
    resultsMediaId: idRef,
    primaryServiceId: uuid,
    serviceIds: idList(1, 4),
    labelIds: idList(0, 10),
    galleryMediaIds: idList(0, 30),
    showOnHome: z.boolean(),
    figuresConfirmedAt: isoDate.nullable(),
    ownerLabelLead: optText(120),
    publishedAt: isoDate,
  })
  .strict();
export const caseStudyTranslation = z
  .object({
    slug,
    title: text(200),
    cardTitle: text(200),
    subtitle: text(300),
    cardSummary: text(600),
    metrics: z.array(z.object({ value: text(40), label: text(160) }).strict()).max(4),
    aboutCompany: richText,
    challenge: richText,
    strategy: richText,
    results: richText,
    ...metaFields,
  })
  .strict();

export const postParent = z
  .object({
    coverMediaId: idRef,
    authorTeamMemberId: idRef,
    labelId: idRef,
    relatedCaseStudyId: idRef,
    publishedAt: isoDate,
    serviceIds: idList(0, 6),
  })
  .strict();
export const postTranslation = z.object({ slug, title: text(200), excerpt: text(600), body: richTextWithImages, ...metaFields }).strict();

// Parent and translation schema per type; client logos have no translated text.
export const CONTENT_SCHEMAS = {
  labels: { parent: labelParent, translation: labelTranslation },
  locations: { parent: locationParent, translation: locationTranslation },
  services: { parent: serviceParent, translation: serviceTranslation },
  "team-members": { parent: teamMemberParent, translation: teamMemberTranslation },
  "client-logos": { parent: clientLogoParent, translation: null },
  "case-studies": { parent: caseStudyParent, translation: caseStudyTranslation },
  posts: { parent: postParent, translation: postTranslation },
} as const;

// Publish rules per type (data-model.md sections 3 and 6): required parent fields, required translation text, rich text
// that must hold text, and lists whose items need a title and text. The server enforces them; the admin shows them.
export type PublishRule = { parent: readonly string[]; tr: readonly string[]; rich: readonly string[]; lists: readonly string[] };
export const PUBLISH_RULES: Record<ContentTypeName, PublishRule> = {
  labels: { parent: ["key", "name"], tr: ["discipline", "tagline"], rich: ["description"], lists: [] },
  locations: { parent: ["countryCode"], tr: ["city", "displayName"], rich: [], lists: [] },
  services: {
    parent: ["key", "anchor"],
    tr: ["slug", "name", "shortName", "subtitle", "summary", "formLabel", "metaTitle", "metaDescription"],
    rich: ["intro"],
    lists: ["keyServices", "processSteps"],
  },
  "team-members": { parent: ["firstName"], tr: [], rich: [], lists: [] },
  "client-logos": { parent: ["name"], tr: [], rich: [], lists: [] },
  "case-studies": {
    parent: ["clientName"],
    tr: ["slug", "title", "cardTitle", "subtitle", "cardSummary", "metaTitle", "metaDescription"],
    rich: ["aboutCompany", "challenge", "strategy", "results"],
    lists: [],
  },
  posts: { parent: [], tr: ["slug", "title", "excerpt", "metaTitle", "metaDescription"], rich: ["body"], lists: [] },
};

// Bulk settings, on the types that have the field: the home page switch, and the Admin only date publishing needs.
export const BULK_HOME_TYPES: readonly ContentTypeName[] = CONTENT_TYPES.filter((t) => "showOnHome" in CONTENT_SCHEMAS[t].parent.shape);
export const BULK_DATE_FIELDS: Partial<Record<ContentTypeName, string>> = {
  "team-members": "consentRecordedAt",
  "client-logos": "permissionConfirmedAt",
};

// Title and description limits (technical SEO section 12): the stored title is the page part, the site adds the suffix.
export const SEO_LIMITS = { titleMax: 60, descriptionMax: 155, suffix: " | Bloodline" } as const;

// SEO text rule (technical-seo-requirements.md section 12): no dash used as punctuation, no curly quotes, and no "|" in
// the page part of a title (the site adds " | Bloodline").
const DASHES = /\u2014|\u2013|\u2012|\u2015| - |--/;
const CURLY = /[\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u201f]/;
export function seoTextProblem(text: string, kind: "title" | "description"): "invalid_characters" | null {
  if (DASHES.test(text) || CURLY.test(text)) return "invalid_characters";
  if (kind === "title" && text.includes("|")) return "invalid_characters";
  return null;
}

// Fields the server manages: accepted in a PUT body (the record as read) and ignored.
export const READ_ONLY_FIELDS = ["id", "status", "sortOrder", "createdAt", "updatedAt", "createdBy", "updatedBy", "version"] as const;
export const READ_ONLY_TRANSLATION_FIELDS = ["isPublished"] as const;
