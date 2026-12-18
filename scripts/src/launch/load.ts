import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { FIXED_MEDIA, REQUIRED_LOCALES } from "@workspace/content";
import { type getPool, schema } from "@workspace/db";
import type { CatalogEntry, Item, ItemType, LaunchData, Locale, MediaRow, RequiredFields, Translation } from "./judge";
import { REQUIRED_FIELDS } from "./required";

type Row = Record<string, unknown>;

// Fields that never reach the site (writing rule 4), so a placeholder in them is not published.
const PRIVATE = new Set(["lead_reviewer_name", "owner_label_lead", "permission_note", "figures_confirmed_at", "consent_recorded_at", "permission_confirmed_at", "legacy_url"]);
const publicFields = (r: Row, drop: string[] = []) => Object.fromEntries(Object.entries(r).filter(([k]) => !PRIVATE.has(k) && !drop.includes(k)));
const ids = (...v: unknown[]) => v.filter((x): x is string => typeof x === "string" && x.length > 0);

const PARENTS: { type: ItemType; tr: string; fk: string; name: string }[] = [
  { type: "labels", tr: "label_translations", fk: "label_id", name: "p.key" },
  { type: "locations", tr: "location_translations", fk: "location_id", name: "coalesce((select city from location_translations x where x.location_id = p.id and x.locale = 'en'), p.id::text)" },
  { type: "services", tr: "service_translations", fk: "service_id", name: "p.key" },
  { type: "team_members", tr: "team_member_translations", fk: "team_member_id", name: "p.first_name" },
  { type: "case_studies", tr: "case_study_translations", fk: "case_study_id", name: "coalesce((select slug from case_study_translations x where x.case_study_id = p.id and x.locale = 'en'), p.client_name)" },
  { type: "posts", tr: "post_translations", fk: "post_id", name: "coalesce((select slug from post_translations x where x.post_id = p.id order by x.locale limit 1), p.id::text)" },
];

// A rule naming a column the rows do not have would pass silently, so it stops the check instead.
function assertColumns(items: Item[]) {
  for (const [type, r] of Object.entries(REQUIRED_FIELDS) as [ItemType, RequiredFields][]) {
    const item = items.find((i) => i.type === type);
    const missing = item ? r.parent.filter((k) => !(k in item.fields)) : [];
    const tr = items.find((i) => i.type === type && i.translations.length)?.translations[0];
    if (tr) missing.push(...[...r.tr, ...r.rich, ...r.lists].filter((k) => !(k in tr.fields)));
    if (missing.length) throw new Error(`publish rule for ${type} names columns the rows lack: ${missing.join(", ")}`);
  }
}

function catalog(locale: Locale): Record<string, Record<string, CatalogEntry>> {
  const dir = path.dirname(createRequire(import.meta.url).resolve("@workspace/content/package.json"));
  return JSON.parse(readFileSync(path.join(dir, "src/generated", `fixed-copy.${locale}.json`), "utf8"));
}

// Reads everything the launch rules look at, read-only.
export async function loadLaunchData(pool: ReturnType<typeof getPool>): Promise<LaunchData> {
  const q = async (text: string) => (await pool.query(text)).rows as Row[];
  const items: Item[] = [];

  const refs = await q(`select post_id, locale, media_id from post_media_refs`);
  const gallery = await q(`select case_study_id, media_id from case_study_gallery order by sort_order`);
  for (const p of PARENTS) {
    const rows = await q(`select p.id, ${p.name} as name, to_jsonb(p) as parent from ${p.type} p order by p.id`);
    const trs = await q(`select ${p.fk} as parent_id, to_jsonb(t) as tr from ${p.tr} t`);
    for (const r of rows) {
      const parent = r.parent as Row;
      const figures = parent.figures_confirmed_at !== null && parent.figures_confirmed_at !== undefined;
      let hidden = 0;
      const translations: Translation[] = trs
        .filter((t) => t.parent_id === r.id)
        .map((t) => {
          const tr = t.tr as Row;
          const locale = tr.locale as Locale;
          const media = ids(tr.og_media_id, ...(p.type === "posts" ? refs.filter((x) => x.post_id === r.id && x.locale === locale).map((x) => x.media_id) : []));
          const drop = p.type === "case_studies" && !figures ? ["metrics"] : [];
          // Result figures the site hides until figures_confirmed_at is set (api-design.md 5.1).
          if (drop.length && tr.is_published === true && Array.isArray(tr.metrics)) hidden += tr.metrics.length;
          return { locale, published: tr.is_published === true, fields: publicFields(tr, drop), media };
        });
      const item: Item = { type: p.type, id: String(r.id), name: String(r.name), status: String(parent.status), fields: publicFields(parent), translations, media: [], covers: {} };
      if (p.type === "labels") {
        item.covers = { "label logo": (parent.logo_media_id as string | null) ?? null };
        item.media = ids(parent.logo_dark_media_id);
      } else if (p.type === "team_members") {
        item.covers = { "team photo": (parent.photo_media_id as string | null) ?? null };
        item.cleared = parent.consent_recorded_at !== null;
      } else if (p.type === "case_studies") {
        item.covers = { "case study hero image": (parent.hero_media_id as string | null) ?? null };
        item.hiddenFigures = hidden;
        item.media = ids(parent.card_media_id, parent.about_media_id, parent.challenge_media_id, parent.strategy_media_id, parent.results_media_id, ...gallery.filter((g) => g.case_study_id === r.id).map((g) => g.media_id));
      } else if (p.type === "posts") {
        item.covers = { "post cover image": (parent.cover_media_id as string | null) ?? null };
        item.authorId = (parent.author_team_member_id as string | null) ?? null;
      }
      items.push(item);
    }
  }
  for (const r of await q(`select to_jsonb(l) as row from client_logos l order by sort_order`)) {
    const l = r.row as Row;
    items.push({
      type: "client_logos",
      id: String(l.id),
      name: String(l.name),
      status: String(l.status),
      fields: { name: l.name, website_url: l.website_url },
      translations: [],
      media: [],
      covers: { "client logo": String(l.logo_media_id) },
      cleared: l.permission_confirmed_at !== null,
      showOnHome: l.show_on_home === true,
    });
  }

  assertColumns(items);

  const fixedPages = (await q(`select page_key, locale, meta_title, meta_description, og_media_id, body from fixed_page_translations`)).map((r) => ({
    key: String(r.page_key),
    locale: r.locale as Locale,
    fields: { metaTitle: r.meta_title, metaDescription: r.meta_description },
    og: (r.og_media_id as string | null) ?? null,
    body: r.body,
  }));

  const [s] = await q(`select * from site_settings where id = 1`);
  const settings = s
    ? {
        fields: { organizationName: s.organization_name, legalName: s.legal_name, publicEmail: s.public_email, sameAs: s.same_as },
        openingHours: (s.opening_hours ?? {}) as Record<string, string>,
        contactRecipients: (s.contact_recipients ?? []) as string[],
        defaultOg: (s.default_og_media_id as string | null) ?? null,
      }
    : null;

  const media: Record<string, MediaRow> = {};
  for (const m of await q(`select id, original_filename, is_decorative from media`)) {
    media[String(m.id)] = { file: String(m.original_filename), decorative: m.is_decorative === true, alt: {}, caption: {} };
  }
  for (const t of await q(`select media_id, locale, alt, caption from media_translations`)) {
    const m = media[String(t.media_id)];
    if (!m) continue;
    m.alt[t.locale as Locale] = String(t.alt);
    m.caption[t.locale as Locale] = (t.caption as string | null) ?? null;
  }
  const byFile = new Map(Object.entries(media).map(([id, m]) => [m.file, id]));
  const fixedMedia = Object.entries(FIXED_MEDIA).map(([key, file]) => ({ key, file, mediaId: byFile.get(file) ?? null }));

  return {
    items,
    fixedPages,
    // blog_empty is allowed by the schema but no route reads it, so no row is required.
    fixedPageKeys: schema.FIXED_PAGE_KEYS.filter((k) => k !== "blog_empty"),
    settings,
    media,
    fixedMedia,
    catalog: { en: catalog("en"), nl: catalog("nl") },
    requiredLocales: { ...REQUIRED_LOCALES },
    requiredFields: REQUIRED_FIELDS,
  };
}
