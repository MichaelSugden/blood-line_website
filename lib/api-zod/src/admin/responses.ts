import type { AdminLocale, ApiErrorCode } from "./common";
import type { ContentTypeName } from "./content";

// Answer shapes of the admin API (api-design.md sections 4 and 5), shared by the server and the admin app.

export type Role = "admin" | "editor";
export type UserStatus = "invited" | "active" | "disabled";
export type ContentStatus = "draft" | "published" | "archived";

export type ApiErrorAnswer = { error: { code: ApiErrorCode; message: string; fields?: Record<string, string> }; current?: unknown; usedBy?: MediaUse[] };

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };

export type Me = { id: string; email: string; name: string; role: Role };
export type SessionItem = { id: string; createdAt: string; lastSeenAt: string; userAgent: string | null; current: boolean };
export type TokenInfo = { purpose: "invite" | "password_reset"; email: string };

export type ContentListItem = {
  id: string;
  status: ContentStatus;
  version: number;
  sortOrder?: number;
  title?: string;
  translations: Partial<Record<AdminLocale, { title: string | null; slug: string | null; isPublished: boolean }>>;
  updatedAt: string;
  updatedBy: { id: string; name: string } | null;
};

// A full record: the type's parent fields, join lists and translations, plus the server managed fields.
export type ContentRecord = Record<string, unknown> & {
  id: string;
  version: number;
  status: ContentStatus;
  sortOrder?: number;
  createdAt: string;
  updatedAt: string;
  translations?: Partial<Record<AdminLocale, Record<string, unknown> & { isPublished?: boolean }>>;
  createdRedirects?: { fromPath: string; toPath: string }[];
};

// Bulk action answer: one result per item, in the order sent. A refused item carries the error of the single action.
export type BulkItemResult = { id: string; ok: true } | { id: string; ok: false; error: { code: ApiErrorCode; fields?: Record<string, string> } };
export type BulkAnswer = { results: BulkItemResult[] };

export type MediaVariantView = { width: number; format: string; key: string; bytes: number; url: string };
export type MediaUse = { table: string; column: string; rowId: string };
export type MediaItem = {
  id: string;
  version: number;
  kind: "image" | "svg";
  originalFilename: string;
  mimeType: string;
  sha256: string;
  width: number | null;
  height: number | null;
  bytes: number;
  url: string;
  thumbnailUrl: string;
  variants: MediaVariantView[];
  isDecorative: boolean;
  focalX: number | null;
  focalY: number | null;
  altEn: string | null;
  altNl: string | null;
  captionEn: string | null;
  captionNl: string | null;
  createdAt: string;
  usageCount?: number;
  usedBy?: MediaUse[];
};

export type PageTranslationView = { metaTitle: string; metaDescription: string; ogMediaId: string | null; noindex: boolean; body?: unknown; updatedAt: string };
export type FixedPageView = { pageKey: string; version: number; translations: Partial<Record<AdminLocale, PageTranslationView>> };

export type SettingsView = {
  version: number;
  organizationName: string;
  legalName: string | null;
  publicEmail: string;
  openingHours: Partial<Record<AdminLocale, string>>;
  sameAs: string[];
  defaultOgMediaId: string | null;
  submissionRetentionMonths: number;
  contentVersion: number;
  redirectsVersion: number;
  updatedBy: string | null;
  updatedAt: string;
  // Admin only.
  contactRecipients?: string[];
};

export type RedirectSource = "migration" | "slug_change" | "manual";
export type RedirectItem = {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: 301 | 302 | 410;
  source: RedirectSource;
  note: string | null;
  hits: number;
  lastHitAt: string | null;
  createdAt: string;
};
export type RedirectTestAnswer = { status: number | null; location: string | null; rule: "table" | "code" | "upload" | "canonical" | "unsafe" | "none" };
export type RedirectImportAnswer = { applied: boolean; created: string[]; updated: string[]; rejected: { line: number; fromPath: string; fields: Record<string, string> }[] };

export type SubmissionStatus = "new" | "read" | "archived";
export type EmailStatus = "pending" | "sent" | "failed";
export type SubmissionItem = {
  id: string;
  createdAt: string;
  locale: AdminLocale;
  name: string;
  email: string;
  company: string | null;
  topic: string;
  message: string | null;
  sourcePath: string;
  privacyNoticeVersion: string;
  status: SubmissionStatus;
  emailStatus: EmailStatus;
  emailAttempts: number;
  emailLastError: string | null;
  emailedAt: string | null;
};

export type UserItem = { id: string; email: string; name: string; role: Role; status: UserStatus; lastLoginAt: string | null; createdAt: string };
export type InviteAnswer = { user: UserItem; inviteLink: string };

export type AuditItem = { id: string; at: string; userId: string | null; userName: string | null; action: string; entityType: string; entityId: string | null; details: Record<string, unknown> | null };

export type LaunchIssueView = { kind: "confirm" | "cover-missing" | "alt-missing"; where: string; detail: string; locale: AdminLocale };
export type StatusCounts = Record<ContentStatus, number>;
export type Dashboard = {
  counts: Record<ContentTypeName, StatusCounts>;
  media: { total: number; missingAlt: number };
  launchIssues: LaunchIssueView[];
  // Admin only.
  submissions?: { new: number; failed: number; recentFailed: Pick<SubmissionItem, "id" | "createdAt" | "name" | "emailAttempts">[] };
};
