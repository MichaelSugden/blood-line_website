import { z } from "zod/v4";

// Shared rules for the admin API (api-design.md section 1, data-model.md section 1).

export const LOCALE_KEYS = ["en", "nl"] as const;
export type AdminLocale = (typeof LOCALE_KEYS)[number];

export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const slug = z.string().max(120).regex(SLUG_PATTERN, "invalid_slug");
export const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "invalid_id");
export const idRef = uuid.nullable();
export const isoDate = z.iso.datetime({ offset: true });
export const version = z.number().int().min(1);

export const text = (max: number) => z.string().max(max);
export const optText = (max: number) => z.string().max(max).nullable();

// Absolute http(s) URL for outbound links (labels, team members, client logos).
export const webUrl = z
  .string()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "invalid_url")
  .nullable();

// Unique ids in a list (join tables).
export const idList = (min: number, max: number) =>
  z
    .array(uuid)
    .min(min)
    .max(max)
    .refine((ids) => new Set(ids).size === ids.length, "duplicate_id");

// Link targets allowed in rich text: http, https, mailto or a site relative path (data-model.md section 1).
export function isAllowedHref(href: string): boolean {
  if (/^\/(?!\/)/.test(href)) return !/[\s\\]/.test(href);
  if (/^mailto:[^\s]+@[^\s]+$/i.test(href)) return true;
  try {
    const u = new URL(href);
    return (u.protocol === "http:" || u.protocol === "https:") && !u.username && !u.password;
  } catch {
    return false;
  }
}

const mark = z.discriminatedUnion("type", [
  z.object({ type: z.literal("bold") }).strict(),
  z.object({ type: z.literal("italic") }).strict(),
  z.object({ type: z.literal("link"), attrs: z.object({ href: z.string().max(2000).refine(isAllowedHref, "invalid_href") }).strict() }).strict(),
]);
const textNode = z.object({ type: z.literal("text"), text: z.string().min(1).max(20_000), marks: z.array(mark).max(3).optional() }).strict();
const hardBreak = z.object({ type: z.literal("hardBreak") }).strict();
const inline = z.discriminatedUnion("type", [textNode, hardBreak]);
const inlines = z.array(inline).max(1000);

// Render conditions carried from the copy (lib/content rich-text/types.ts).
const blockAttrs = {
  ifNotConfirmed: inlines.optional(),
  ifNoneConfirmed: inlines.optional(),
  showWhen: z.object({ postSlug: slug }).strict().optional(),
};
const paragraph = z.object({ type: z.literal("paragraph"), attrs: z.object(blockAttrs).strict().optional(), content: inlines.optional() }).strict();
const heading = z
  .object({
    type: z.literal("heading"),
    attrs: z.object({ ...blockAttrs, level: z.union([z.literal(2), z.literal(3), z.literal(4)]) }).strict(),
    content: inlines.optional(),
  })
  .strict();
const listItem = z.object({ type: z.literal("listItem"), attrs: z.object(blockAttrs).strict().optional(), content: z.array(paragraph).min(1).max(20) }).strict();
const bulletList = z.object({ type: z.literal("bulletList"), content: z.array(listItem).min(1).max(200) }).strict();
const orderedList = z.object({ type: z.literal("orderedList"), content: z.array(listItem).min(1).max(200) }).strict();
const blockquote = z.object({ type: z.literal("blockquote"), attrs: z.object(blockAttrs).strict().optional(), content: z.array(paragraph).min(1).max(20) }).strict();
const tableCell = z.object({ type: z.enum(["tableCell", "tableHeader"]), content: z.array(paragraph).max(20) }).strict();
const tableRow = z.object({ type: z.literal("tableRow"), attrs: z.object(blockAttrs).strict().optional(), content: z.array(tableCell).min(1).max(20) }).strict();
const table = z.object({ type: z.literal("table"), content: z.array(tableRow).min(1).max(200) }).strict();
const image = z.object({ type: z.literal("image"), attrs: z.object({ mediaId: uuid }).strict() }).strict();

const textBlocks = [paragraph, heading, bulletList, orderedList, blockquote, table] as const;
export const richText = z.object({ type: z.literal("doc"), content: z.array(z.discriminatedUnion("type", [...textBlocks])).max(1000) }).strict();
// Blog bodies also allow images by media id.
export const richTextWithImages = z.object({ type: z.literal("doc"), content: z.array(z.discriminatedUnion("type", [...textBlocks, image])).max(1000) }).strict();
export type RichTextInput = z.infer<typeof richTextWithImages>;

export const listQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
    status: z.enum(["draft", "published", "archived"]).optional(),
    q: z.string().max(200).optional(),
    labelId: uuid.optional(),
  })
  .strict();

export const versionBody = z.object({ version }).strict();
export const publishBody = z.object({ version, locales: z.array(z.enum(LOCALE_KEYS)).min(1).max(2).optional() }).strict();
export const orderBody = z.object({ ids: idList(0, 1000), labelId: uuid.optional() }).strict();

// Bulk actions: up to one list page of items, each with the version the list showed.
export const BULK_MAX = 100;
const bulkItems = z
  .array(z.object({ id: uuid.transform((v) => v.toLowerCase()), version }).strict())
  .min(1, "none_chosen")
  .max(BULK_MAX, "too_many")
  .refine((items) => new Set(items.map((i) => i.id)).size === items.length, "duplicate_id");
export const bulkBody = z.object({ items: bulkItems }).strict();
export const bulkHomeBody = z.object({ items: bulkItems, showOnHome: z.boolean() }).strict();
export const bulkDateBody = z.object({ items: bulkItems, date: isoDate }).strict();

// Error codes the admin API answers with (api-design.md section 1).
export type ApiErrorCode =
  | "malformed"
  | "validation_failed"
  | "unauthenticated"
  | "forbidden"
  | "forbidden_field"
  | "csrf_failed"
  | "not_found"
  | "version_conflict"
  | "conflict"
  | "slug_taken"
  | "still_referenced"
  | "too_large"
  | "unsupported_media_type"
  | "publish_rules_failed"
  | "rate_limited"
  | "internal";

export type ApiErrorBody = { error: { code: ApiErrorCode; message: string; fields?: Record<string, string> } };
