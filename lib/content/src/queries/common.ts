import { type Database, schema } from "@workspace/db";
import type { Locale } from "@workspace/i18n";
import { and, type Column, eq, inArray, lte, ne, type SQL } from "drizzle-orm";
import en from "../generated/fixed-copy.en.json";
import nl from "../generated/fixed-copy.nl.json";
import type { CatalogEntry, FixedCatalog } from "../copy/catalog";
import { confirmPlain, hasConfirm } from "../rich-text/confirm";
import { type ConfirmMode, renderRichText } from "../rich-text/render";
import type { Doc } from "../rich-text/types";

export type ContentContext = {
  db: Database;
  locale: Locale;
  // R6: "highlight" until launch; "fallback" ships the "if not confirmed" text instead.
  confirm?: ConfirmMode;
  now?: Date;
  // Draft preview for a signed-in admin user (api-design.md section 2): drafts, unpublished languages and scheduled
  // posts are shown; archived items never are.
  preview?: boolean;
};

type Live = Pick<ContentContext, "preview" | "now">;
export const liveStatus = (ctx: Live, column: Column): SQL => (ctx.preview ? ne(column, "archived") : eq(column, "published"));
export const liveLocale = (ctx: Live, column: Column): SQL | undefined => (ctx.preview ? undefined : eq(column, true));
export const liveDate = (ctx: Live, column: Column): SQL | undefined => (ctx.preview ? undefined : lte(column, ctx.now ?? new Date()));

export type Seo = { metaTitle: string; metaDescription: string; noindex: boolean };

export type MediaSource = { format: "avif" | "webp" | "jpeg" | "png"; srcset: string };
export type MediaView = {
  id: string;
  // Empty for a decorative image.
  alt: string;
  decorative: boolean;
  caption: string | null;
  width: number | null;
  height: number | null;
  src: string;
  sources: MediaSource[];
};

// Fixed page copy per locale (generated from docs/copy/<locale>/ by the catalog script).
const CATALOGS: Record<Locale, FixedCatalog> = { en: en as FixedCatalog, nl: nl as FixedCatalog };

export function fixedCopy(locale: Locale, page: string): Record<string, CatalogEntry> {
  const entries = CATALOGS[locale]?.[page];
  if (!entries) throw new Error(`no fixed copy for ${page} in ${locale}`);
  return entries;
}

export const mediaPath = (key: string) => `/media/${key}`;

// Media rows with their alt text in the locale, shaped for <picture>.
export async function loadMedia(ctx: ContentContext, ids: (string | null | undefined)[]): Promise<Map<string, MediaView>> {
  const wanted = [...new Set(ids.filter((i): i is string => Boolean(i)))];
  const out = new Map<string, MediaView>();
  if (!wanted.length) return out;
  const rows = await ctx.db.select().from(schema.media).where(inArray(schema.media.id, wanted));
  const alts = await ctx.db
    .select()
    .from(schema.mediaTranslations)
    .where(and(inArray(schema.mediaTranslations.mediaId, wanted), eq(schema.mediaTranslations.locale, ctx.locale)));
  for (const m of rows) {
    const t = alts.find((a) => a.mediaId === m.id);
    const byFormat = new Map<string, string[]>();
    for (const v of m.variants) byFormat.set(v.format, [...(byFormat.get(v.format) ?? []), `${mediaPath(v.key)} ${v.width}w`]);
    const fallback = [...m.variants].reverse().find((v) => v.format === "jpeg" || v.format === "png");
    out.set(m.id, {
      id: m.id,
      alt: m.isDecorative ? "" : (t?.alt ?? ""),
      decorative: m.isDecorative,
      // An optional caption with an unconfirmed value drops out in fallback mode.
      caption: t?.caption && !(ctx.confirm === "fallback" && hasConfirm(t.caption)) ? t.caption : null,
      width: m.width,
      height: m.height,
      src: mediaPath(fallback?.key ?? m.storageKey),
      sources: (["avif", "webp"] as const).filter((f) => byFormat.has(f)).map((f) => ({ format: f, srcset: byFormat.get(f)!.join(", ") })),
    });
  }
  return out;
}

export async function fixedSeo(ctx: ContentContext, pageKey: string): Promise<Seo> {
  const [row] = await ctx.db
    .select()
    .from(schema.fixedPageTranslations)
    .where(and(eq(schema.fixedPageTranslations.pageKey, pageKey as "home"), eq(schema.fixedPageTranslations.locale, ctx.locale)));
  if (!row) throw new Error(`fixed page ${pageKey} has no ${ctx.locale} row; run the seed`);
  return { metaTitle: row.metaTitle, metaDescription: row.metaDescription, noindex: row.noindex };
}

// Slugs of posts visible in the locale, for lines that ship only while a post is published.
export async function publishedPostSlugs(ctx: ContentContext): Promise<Set<string>> {
  const rows = await ctx.db
    .select({ slug: schema.postTranslations.slug, at: schema.posts.publishedAt })
    .from(schema.postTranslations)
    .innerJoin(schema.posts, eq(schema.posts.id, schema.postTranslations.postId))
    .where(
      and(
        liveStatus(ctx, schema.posts.status),
        liveLocale(ctx, schema.postTranslations.isPublished),
        eq(schema.postTranslations.locale, ctx.locale),
      ),
    );
  const now = ctx.now ?? new Date();
  return new Set(rows.filter((r) => ctx.preview || r.at <= now).map((r) => r.slug));
}

export async function richHtml(ctx: ContentContext, doc: unknown, posts?: Set<string>): Promise<string> {
  const slugs = posts ?? (await publishedPostSlugs(ctx));
  return renderRichText(doc as Doc, { confirm: ctx.confirm ?? "highlight", isPostPublished: (s) => slugs.has(s) });
}

// Plain-text fields keep raw placeholders in highlight mode (templates render them with confirmParts or confirmHtml).
// In fallback mode a required field with no stored fallback keeps its value without brackets; launchIssues lists it.
export function finish<T>(ctx: ContentContext, data: T): T {
  if ((ctx.confirm ?? "highlight") !== "fallback") return data;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return hasConfirm(v) ? confirmPlain(v) : v;
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    }
    return v;
  };
  return walk(data) as T;
}
