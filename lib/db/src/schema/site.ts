import { sql } from "drizzle-orm";
import {
  bigserial,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth";
import { createdAt, createdBy, locale, updatedAt, updatedBy } from "./common";
import type { RichText } from "./content";
import { mediaRef } from "./media";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const FIXED_PAGE_KEYS = [
  "home",
  "services",
  "about",
  "team",
  "case_studies",
  "blog",
  "contact",
  "thank_you",
  "privacy",
  "terms",
  "not_found",
  "blog_empty",
] as const;
export type FixedPageKeyDb = (typeof FIXED_PAGE_KEYS)[number];

export const submissionStatus = pgEnum("submission_status", ["new", "read", "archived"]);
export const emailStatus = pgEnum("email_status", ["pending", "sent", "failed"]);
export const redirectSource = pgEnum("redirect_source", ["migration", "slug_change", "manual"]);

// 4.13
export const fixedPageTranslations = pgTable(
  "fixed_page_translations",
  {
    pageKey: text("page_key").$type<FixedPageKeyDb>().notNull(),
    locale: locale("locale").notNull(),
    metaTitle: text("meta_title").notNull(),
    metaDescription: text("meta_description").notNull(),
    ogMediaId: mediaRef("og_media_id"),
    noindex: boolean("noindex").notNull().default(false),
    body: jsonb("body").$type<RichText>(),
    updatedBy: updatedBy(),
    updatedAt: updatedAt(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.pageKey, t.locale] }),
    check(
      "fixed_page_translations_page_key_check",
      sql.raw(`page_key in (${FIXED_PAGE_KEYS.map((k) => `'${k}'`).join(", ")})`),
    ),
  ],
);

// 4.14: a single row, id fixed at 1.
export const siteSettings = pgTable(
  "site_settings",
  {
    id: integer("id").primaryKey().default(1),
    organizationName: text("organization_name").notNull(),
    legalName: text("legal_name"),
    publicEmail: text("public_email").notNull(),
    openingHours: jsonb("opening_hours").$type<Record<string, string>>().notNull().default({}),
    sameAs: jsonb("same_as").$type<string[]>().notNull().default([]),
    defaultOgMediaId: mediaRef("default_og_media_id"),
    contactRecipients: jsonb("contact_recipients").$type<string[]>().notNull().default([]),
    submissionRetentionMonths: integer("submission_retention_months").notNull().default(24),
    contentVersion: integer("content_version").notNull().default(1),
    redirectsVersion: integer("redirects_version").notNull().default(1),
    // Optimistic lock for admin edits (api-design.md 5.3).
    version: integer("version").notNull().default(1),
    updatedBy: updatedBy(),
    updatedAt: updatedAt(),
  },
  (t) => [check("site_settings_single_row", sql`${t.id} = 1`)],
);

// 4.15
export const contactSubmissions = pgTable(
  "contact_submissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: createdAt(),
    locale: locale("locale").notNull(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    company: text("company"),
    topic: text("topic").notNull(),
    message: text("message"),
    sourcePath: text("source_path").notNull(),
    privacyNoticeVersion: text("privacy_notice_version").notNull(),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    status: submissionStatus("status").notNull().default("new"),
    emailStatus: emailStatus("email_status").notNull().default("pending"),
    emailAttempts: integer("email_attempts").notNull().default(0),
    emailLastError: text("email_last_error"),
    emailedAt: ts("emailed_at"),
  },
  (t) => [
    index("contact_submissions_created_at_idx").on(t.createdAt.desc()),
    index("contact_submissions_status_idx").on(t.status),
  ],
);

// 4.16
export const redirects = pgTable(
  "redirects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fromPath: text("from_path").notNull().unique(),
    toPath: text("to_path").notNull(),
    statusCode: integer("status_code").notNull().default(301),
    source: redirectSource("source").notNull(),
    note: text("note"),
    hits: integer("hits").notNull().default(0),
    lastHitAt: ts("last_hit_at"),
    createdBy: createdBy(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("redirects_status_code_check", sql`${t.statusCode} in (301, 302, 410)`),
    check("redirects_gone_has_no_target", sql`${t.statusCode} <> 410 or ${t.toPath} = ''`),
  ],
);

// 4.17
export const auditLog = pgTable(
  "audit_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    at: ts("at").notNull().defaultNow(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    index("audit_log_at_idx").on(t.at.desc()),
    index("audit_log_entity_idx").on(t.entityType, t.entityId),
  ],
);
