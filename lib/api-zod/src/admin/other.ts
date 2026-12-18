import { z } from "zod/v4";
import { EMAIL_PATTERN } from "../contact";
import { idRef, isoDate, optText, richText, text, uuid, version } from "./common";

// Auth, media, fixed pages, settings, redirects, submissions and users (api-design.md sections 4 and 5.2 to 5.7).

export const PASSWORD_MIN = 12;
export const PASSWORD_MAX = 128;

export const email = z
  .string()
  .max(254)
  .transform((s) => s.trim().toLowerCase())
  .pipe(z.string().min(3).regex(EMAIL_PATTERN, "invalid_email"));
// Length is checked by the password rules, so a long input gets a rule error rather than a shape error.
const password = z.string().max(4096);

export const loginBody = z.object({ email: z.string().max(400), password }).strict();
export const acceptInviteBody = z.object({ token: z.string().max(200), name: text(120).pipe(z.string().trim().min(1)), password }).strict();
export const requestResetBody = z.object({ email: z.string().max(400) }).strict();
export const resetPasswordBody = z.object({ token: z.string().max(200), password }).strict();
export const changePasswordBody = z.object({ currentPassword: password, newPassword: password }).strict();
export const profileBody = z.object({ name: text(120).pipe(z.string().trim().min(1)) }).strict();

export const ROLES = ["admin", "editor"] as const;
export const USER_STATUSES = ["invited", "active", "disabled"] as const;
export const createUserBody = z.object({ email, name: text(120).pipe(z.string().trim().min(1)), role: z.enum(ROLES) }).strict();
export const updateUserBody = z.object({ name: text(120).pipe(z.string().trim().min(1)), role: z.enum(ROLES), status: z.enum(USER_STATUSES) }).strict();

// Media (5.2): the upload fields arrive as multipart text parts.
export const MEDIA_MAX_BYTES = 20 * 1024 * 1024;
export const uploadFields = z
  .object({
    altEn: z.string().max(250).optional(),
    altNl: z.string().max(250).optional(),
    isDecorative: z.enum(["true", "false"]).optional(),
  })
  .strict();
// Replace (worklog-b6b.md): the file plus the version read, as a multipart text part.
export const replaceFields = z.object({ version: z.string().regex(/^[1-9][0-9]{0,9}$/, "invalid_version") }).strict();
export const mediaUpdateBody = z
  .object({
    version,
    altEn: z.string().max(250).nullable(),
    altNl: z.string().max(250).nullable(),
    captionEn: optText(500),
    captionNl: optText(500),
    isDecorative: z.boolean(),
    focalX: z.number().min(0).max(1).nullable(),
    focalY: z.number().min(0).max(1).nullable(),
  })
  .strict();
export const mediaListQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
    q: z.string().max(200).optional(),
    kind: z.enum(["image", "svg"]).optional(),
  })
  .strict();

// Fixed pages (5.3): SEO fields per locale, a body only for privacy and terms.
export const pageTranslation = z
  .object({ metaTitle: text(200), metaDescription: text(400), ogMediaId: idRef, noindex: z.boolean(), body: richText.nullable().optional() })
  .strict();
export const pageBody = z.object({ version, translations: z.object({ en: pageTranslation, nl: pageTranslation }).strict() }).strict();

export const settingsBody = z
  .object({
    version,
    organizationName: text(160).pipe(z.string().trim().min(1)),
    legalName: optText(200),
    publicEmail: email,
    openingHours: z.record(z.enum(["en", "nl"]), text(200)),
    sameAs: z.array(z.url({ protocol: /^https$/ }).max(500)).max(20),
    defaultOgMediaId: idRef,
    contactRecipients: z.array(email).min(1).max(10),
    submissionRetentionMonths: z.number().int().min(1).max(120),
  })
  .strict();

// Redirects (5.4).
export const redirectBody = z
  .object({
    fromPath: z.string().min(1).max(500),
    toPath: z.string().max(1000),
    statusCode: z.union([z.literal(301), z.literal(302), z.literal(410)]),
    note: optText(500),
  })
  .strict();
export const redirectTestBody = z.object({ path: z.string().min(1).max(1000) }).strict();
export const redirectImportBody = z.object({ csv: z.string().max(90_000) }).strict();
export const redirectImportQuery = z.object({ apply: z.enum(["true", "false"]).optional() }).strict();
export const redirectListQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
    q: z.string().max(200).optional(),
    source: z.enum(["migration", "slug_change", "manual"]).optional(),
  })
  .strict();

// Submissions (5.5).
export const SUBMISSION_STATUSES = ["new", "read", "archived"] as const;
const dateOnly = z.union([z.iso.date(), isoDate]);
export const submissionListQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
    status: z.enum(SUBMISSION_STATUSES).optional(),
    emailStatus: z.enum(["pending", "sent", "failed"]).optional(),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
    q: z.string().max(200).optional(),
  })
  .strict();
export const submissionExportQuery = z.object({ from: dateOnly.optional(), to: dateOnly.optional(), status: z.enum(SUBMISSION_STATUSES).optional() }).strict();
export const submissionPatchBody = z.object({ status: z.enum(SUBMISSION_STATUSES) }).strict();

// Audit (5.7).
export const auditQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
    userId: uuid.optional(),
    entityType: z.string().max(60).optional(),
    from: dateOnly.optional(),
    to: dateOnly.optional(),
  })
  .strict();
export const emptyQuery = z.object({}).strict();
