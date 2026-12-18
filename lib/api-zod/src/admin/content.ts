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

// Fields the server manages: accepted in a PUT body (the record as read) and ignored.
export const READ_ONLY_FIELDS = ["id", "status", "sortOrder", "createdAt", "updatedAt", "createdBy", "updatedBy", "version"] as const;
export const READ_ONLY_TRANSLATION_FIELDS = ["isPublished"] as const;
