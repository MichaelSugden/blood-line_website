// Launch rules over loaded data and the environment. Pure functions, so the self-test can feed planted defects.
import { pickRecipients } from "@workspace/mail";

export type Locale = "en" | "nl";
export const LOCALES: Locale[] = ["en", "nl"];

export type ItemType = "labels" | "locations" | "services" | "team_members" | "case_studies" | "posts" | "client_logos";

const TYPE_LABEL: Record<ItemType, string> = {
  labels: "label",
  locations: "location",
  services: "service",
  team_members: "team member",
  case_studies: "case study",
  posts: "post",
  client_logos: "client logo",
};

export type Translation = { locale: Locale; published: boolean; fields: Record<string, unknown>; media: string[] };
export type Item = {
  type: ItemType;
  id: string;
  name: string;
  status: string;
  // Public parent fields (private ones are left out by the loader).
  fields: Record<string, unknown>;
  translations: Translation[];
  // Images on the parent, shown in every locale the item is visible in.
  media: string[];
  // Images the template needs; null means missing.
  covers: Record<string, string | null>;
  // Team: consent recorded. Client logo: permission confirmed.
  cleared?: boolean;
  showOnHome?: boolean;
  authorId?: string | null;
  // Case study: result figures in published languages that the site hides until the figures are confirmed.
  hiddenFigures?: number;
};
export type FixedPageRow = { key: string; locale: Locale; fields: Record<string, unknown>; og: string | null; body: unknown };
export type Settings = { fields: Record<string, unknown>; openingHours: Record<string, string>; contactRecipients: string[]; defaultOg: string | null };
export type MediaRow = { file: string; decorative: boolean; alt: Partial<Record<Locale, string>>; caption: Partial<Record<Locale, string | null>> };
export type CatalogEntry = { text: string; ifNotConfirmed?: string };
// Publish rules per type, with database column names: parent fields, translation text, rich text, item lists.
export type RequiredFields = { parent: readonly string[]; tr: readonly string[]; rich: readonly string[]; lists: readonly string[] };
export type LaunchData = {
  items: Item[];
  fixedPages: FixedPageRow[];
  fixedPageKeys: readonly string[];
  settings: Settings | null;
  media: Record<string, MediaRow>;
  fixedMedia: { key: string; file: string; mediaId: string | null }[];
  catalog: Record<Locale, Record<string, Record<string, CatalogEntry>>>;
  requiredLocales: Record<string, readonly Locale[]>;
  requiredFields: Partial<Record<ItemType, RequiredFields>>;
};
export type LaunchEnv = Partial<Record<"APP_SECRET" | "SITE_URL" | "RESEND_API_KEY" | "MAIL_FROM" | "CONTACT_TO" | "SITE_INDEXABLE" | "GTM_ID", string>>;

export type Issue = { rule: Rule; where: string; detail: string };
export const RULES = [
  "confirm",
  "alt-missing",
  "alt-note",
  "cover-missing",
  "locale-missing",
  "field-missing",
  "legal-missing",
  "contact",
  "mail",
  "secret",
  "site-url",
  "share-image",
  "draft-reference",
  "figures-hidden",
  "analytics",
  "indexable",
  "robots",
  "sitemaps",
  "x-robots",
  "hsts",
  "reachable",
] as const;
export type Rule = (typeof RULES)[number];

export const RULE_TITLES: Record<Rule, string> = {
  confirm: "[CONFIRM] placeholder in published content",
  "alt-missing": "Image on a published page without alt text",
  "alt-note": "Alt text that reads like a note, not a description",
  "cover-missing": "Template image missing (post cover, case study hero, label logo, team photo, fixed image)",
  "locale-missing": "Published record missing a required language",
  "field-missing": "Published record with an empty required field",
  "legal-missing": "Legal page text missing",
  contact: "No contact recipients",
  mail: "No mail provider configured",
  secret: "APP_SECRET missing or short",
  "site-url": "SITE_URL not https",
  "share-image": "Default share image missing",
  "draft-reference": "Draft or hidden team members or logos referenced by published pages",
  "figures-hidden": "Case study result figures hidden until confirmed (figures_confirmed_at not set)",
  analytics: "Google Tag Manager not configured (GTM_ID), so form submissions are not measured",
  indexable: "Site not indexable (production)",
  robots: "robots.txt blocks crawling or lacks the sitemap (production)",
  sitemaps: "Sitemaps do not answer (production)",
  "x-robots": "noindex on a public page (production)",
  hsts: "Strict-Transport-Security not sent (production, HSTS=on)",
  reachable: "Site does not answer at the checked URL",
};

const CONFIRM = /\[CONFIRM: [^\[\]]+\]/;
export const hasConfirm = (v: unknown): boolean => typeof v === "string" && CONFIRM.test(v);

// Strings anywhere inside a value, with their path.
function strings(v: unknown, path: string, out: [string, string][] = []): [string, string][] {
  if (typeof v === "string") out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) strings(x, path ? `${path}.${k}` : k, out);
  return out;
}

// Plain text of a rich text document.
export function docText(doc: unknown): string {
  return strings(doc, "")
    .filter(([p]) => /(^|\.)text$/.test(p))
    .map(([, s]) => s)
    .join(" ")
    .trim();
}

// Alt text that is a note, a placeholder or a file name rather than a description of the image.
const NOTE_PATTERNS: [RegExp, string][] = [
  [/\b(todo|tbd|tbc|fixme|xxx+|lorem ipsum|placeholder|dummy)\b/i, "placeholder word"],
  [/\b(to come|to follow|to be (added|written|confirmed|supplied|chosen))\b/i, "says the text is still to come"],
  [/\b(once|when) an? (cover|photo|image|picture) is (chosen|added|supplied)\b/i, "describes a future image"],
  [/\bdescription of (the|this|an?)\b/i, "describes the alt text instead of the image"],
  [/^\s*(alt|alt text|image|img|photo|picture|cover|cover image|logo|banner|untitled|screenshot|thumbnail)\s*$/i, "generic one-word label"],
  [/\balt(\s+text)?\s*[:(]/i, "starts like a note about alt text"],
  [/\.(jpe?g|png|webp|avif|gif|svg)\s*$/i, "a file name"],
  [/\b\d{3,4}x\d{3,4}\b|^(img|dsc|image|screenshot)[-_ ]?\d+/i, "looks like a file name"],
];
export function noteLikeAlt(alt: string): string | null {
  for (const [re, why] of NOTE_PATTERNS) if (re.test(alt)) return why;
  return null;
}

const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const visibleIn = (item: Item): Locale[] => {
  if (item.status !== "published") return [];
  if (item.type === "client_logos") return item.cleared ? LOCALES : [];
  const live = item.translations.filter((t) => t.published).map((t) => t.locale);
  return item.type === "team_members" && !item.cleared ? [] : live;
};

export function judgeData(d: LaunchData, env: LaunchEnv): Issue[] {
  const out: Issue[] = [];
  const add = (rule: Rule, where: string, detail: string) => out.push({ rule, where, detail });
  // One issue per field, with the number of placeholders inside it.
  const confirmIn = (where: string, value: unknown) => {
    const perField = new Map<string, number>();
    for (const [p, s] of strings(value, "")) {
      const n = (s.match(/\[CONFIRM: [^\[\]]+\]/g) ?? []).length;
      const field = p.split(/[.[]/)[0] || "value";
      if (n) perField.set(field, (perField.get(field) ?? 0) + n);
    }
    for (const [field, n] of perField) add("confirm", where, `${field} holds ${n} unconfirmed value${n > 1 ? "s" : ""}`);
  };
  // Images shown on published pages: media id, locale, first place it is used.
  const shown = new Map<string, { id: string; locale: Locale; where: string; uses: number }>();
  const show = (id: string | null, locale: Locale, where: string) => {
    if (!id) return;
    const k = `${id}|${locale}`;
    const s = shown.get(k);
    if (s) s.uses++;
    else shown.set(k, { id, locale, where, uses: 1 });
  };

  for (const item of d.items) {
    const where = `${TYPE_LABEL[item.type]} ${item.name}`;
    if (item.status === "published") {
      if (item.hiddenFigures) add("figures-hidden", where, `${item.hiddenFigures} result figure${item.hiddenFigures > 1 ? "s" : ""} hidden on the page until the figures are confirmed (set figures_confirmed_at in the admin)`);
      confirmIn(where, item.fields);
      for (const t of item.translations) if (t.published) confirmIn(`${where} (${t.locale})`, t.fields);
      const required = d.requiredLocales[item.type] ?? [];
      for (const l of required) {
        const t = item.translations.find((x) => x.locale === l);
        if (!t) add("locale-missing", where, `published without a ${l} translation`);
        else if (!t.published) add("locale-missing", where, `published, but the ${l} translation is not`);
      }
      // Types that publish per language (posts) need at least one published language.
      if (!required.length && item.type !== "client_logos" && !item.translations.some((t) => t.published)) add("locale-missing", where, "published, but no language is published");
      const req = d.requiredFields[item.type];
      if (req) {
        for (const k of req.parent) if (blank(item.fields[k])) add("field-missing", where, `${k} is empty`);
        for (const t of item.translations.filter((x) => x.published)) {
          const at = `${where} (${t.locale})`;
          for (const k of req.tr) if (blank(t.fields[k])) add("field-missing", at, `${k} is empty`);
          for (const k of req.rich) if (!docText(t.fields[k])) add("field-missing", at, `${k} has no text`);
          for (const k of req.lists) {
            const list = t.fields[k];
            if (!Array.isArray(list) || !list.length || list.some((x) => !isObj(x) || blank(x.title) || blank(x.text))) add("field-missing", at, `${k} is empty or has an item without title and text`);
          }
        }
      }
    }
    const live = visibleIn(item);
    for (const l of live) {
      for (const m of item.media) show(m, l, where);
      for (const m of item.translations.find((t) => t.locale === l)?.media ?? []) show(m, l, `${where} (${l})`);
      for (const m of Object.values(item.covers)) show(m, l, where);
    }
    if (live.length) {
      for (const [role, m] of Object.entries(item.covers)) if (!m) add("cover-missing", where, `no ${role}`);
    }
    if (item.type === "posts" && item.status === "published" && item.authorId) {
      const author = d.items.find((x) => x.id === item.authorId);
      for (const l of item.translations.filter((t) => t.published).map((t) => t.locale)) {
        if (!author || !visibleIn(author).includes(l)) add("draft-reference", `${where} (${l})`, `author ${author?.name ?? item.authorId} is not visible in ${l}`);
      }
    }
    if (item.type === "client_logos" && item.showOnHome && !live.length) {
      add("draft-reference", `client logo ${item.name}`, `marked for the home page, but ${item.status !== "published" ? `status is ${item.status}` : "logo permission is not confirmed"}`);
    }
  }

  const team = d.items.filter((i) => i.type === "team_members");
  const hiddenTeam = team.filter((i) => i.status !== "archived" && !visibleIn(i).length);
  if (hiddenTeam.length && d.fixedPages.some((p) => p.key === "team")) {
    const drafts = hiddenTeam.filter((i) => i.status === "draft").length;
    add("draft-reference", "team page", `${team.length - hiddenTeam.length} of ${team.length - team.filter((i) => i.status === "archived").length} team members shown; ${drafts} drafts, ${hiddenTeam.length - drafts} published without consent`);
  }

  for (const key of d.fixedPageKeys) {
    for (const l of LOCALES) if (!d.fixedPages.some((p) => p.key === key && p.locale === l)) add("locale-missing", `fixed page ${key}`, `no ${l} row`);
  }
  for (const p of d.fixedPages) {
    confirmIn(`fixed page ${p.key} (${p.locale})`, { ...p.fields, body: p.body });
    show(p.og, p.locale, `fixed page ${p.key} (${p.locale})`);
    if ((p.key === "privacy" || p.key === "terms") && !docText(p.body)) add("legal-missing", `${p.key} (${p.locale})`, "no legal text in the page body");
  }

  const s = d.settings;
  if (!s) {
    add("share-image", "site settings", "no settings row");
  } else {
    confirmIn("site settings", s.fields);
    for (const l of LOCALES) confirmIn(`site settings (${l})`, { openingHours: s.openingHours[l] });
    if (!s.defaultOg) add("share-image", "site settings", "no default share image");
    else if (!d.media[s.defaultOg]) add("share-image", "site settings", "default share image points at a missing media row");
    for (const l of LOCALES) show(s.defaultOg, l, "default share image");
  }
  for (const f of d.fixedMedia) {
    if (!f.mediaId) add("cover-missing", `fixed image ${f.key}`, `${f.file} is not in the media library`);
    for (const l of LOCALES) show(f.mediaId, l, `fixed image ${f.key}`);
  }

  for (const { id, locale, where, uses } of shown.values()) {
    const m = d.media[id];
    const at = `${where}${uses > 1 ? ` and ${uses - 1} more` : ""}`;
    if (!m) {
      add("alt-missing", at, `media ${id} does not exist`);
      continue;
    }
    if (m.decorative) continue;
    const alt = m.alt[locale]?.trim() ?? "";
    const label = `${m.file} (${locale})`;
    if (!alt) add("alt-missing", label, `used by ${at}`);
    else if (hasConfirm(alt)) add("confirm", label, `alt text holds an unconfirmed value, used by ${at}`);
    else {
      const why = noteLikeAlt(alt);
      if (why) add("alt-note", label, `"${alt}": ${why}, used by ${at}`);
    }
    if (hasConfirm(m.caption[locale])) add("confirm", label, `caption holds an unconfirmed value, used by ${at}`);
  }

  for (const l of LOCALES) {
    for (const [page, entries] of Object.entries(d.catalog[l] ?? {})) {
      for (const [key, e] of Object.entries(entries)) {
        if (!hasConfirm(e.text)) continue;
        const shownAs = e.ifNotConfirmed !== undefined && !hasConfirm(e.ifNotConfirmed) ? "its fallback text shows in production" : "the line is left out in production";
        add("confirm", `${page} copy (${l})`, `${key} holds an unconfirmed value; ${shownAs}`);
      }
    }
  }

  // The mail job reads the settings list first and CONTACT_TO only when it is empty, so only both empty is an issue.
  const to = (env.CONTACT_TO ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  const recipients = pickRecipients(s?.contactRecipients, to);
  if (!recipients.length) add("contact", "site settings and environment", "no contact recipients in the settings and CONTACT_TO is empty: notifications have no recipient");
  if (!env.RESEND_API_KEY?.trim()) add("mail", "environment", "RESEND_API_KEY is not set: notifications are written to the log, not sent");
  if (!env.MAIL_FROM?.trim()) add("mail", "environment", "MAIL_FROM is not set");
  const secret = env.APP_SECRET?.trim() ?? "";
  if (!secret) add("secret", "environment", "APP_SECRET is not set");
  else if (secret.length < 32) add("secret", "environment", `APP_SECRET has ${secret.length} characters, at least 32 needed`);
  const gtm = env.GTM_ID?.trim() ?? "";
  if (!gtm) add("analytics", "environment", "GTM_ID is not set: no tag manager loads and generate_lead is never sent");
  else if (!/^GTM-[A-Z0-9]{4,12}$/.test(gtm)) add("analytics", "environment", `GTM_ID ${gtm} is not a container id (GTM-XXXXXXX): the site loads no tag code`);
  const site = env.SITE_URL?.trim() ?? "";
  let siteUrl: URL | undefined;
  try {
    siteUrl = new URL(site);
  } catch {
    // reported below
  }
  if (!site) add("site-url", "environment", "SITE_URL is not set");
  else if (!siteUrl || siteUrl.protocol !== "https:") add("site-url", "environment", `SITE_URL ${site} is not an https origin`);
  else if (siteUrl.pathname !== "/" || site.endsWith("/")) add("site-url", "environment", `SITE_URL ${site} must be a bare origin with no path or trailing slash`);
  return out;
}

// Production surfaces, judged from fetched responses keyed by path.
export type Fetched = { status: number; headers: Record<string, string>; body: string };
export type Probe = (path: string) => Promise<Fetched>;

const noindexMeta = (html: string) => /<meta[^>]+name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html) || /<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]*name=["']robots["']/i.test(html);
const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!.trim());

export async function judgeUrl(probe: Probe, base: string, production: boolean, env: LaunchEnv): Promise<Issue[]> {
  const out: Issue[] = [];
  const add = (rule: Rule, where: string, detail: string) => out.push({ rule, where, detail });
  const origin = new URL(base).origin;
  for (const p of ["/", "/nl/"]) {
    const r = await probe(p);
    if (r.status !== 200) add("reachable", p, `answers ${r.status}, expected 200`);
  }
  if (!production) return out;

  if (env.SITE_INDEXABLE !== "true") add("indexable", "environment", "SITE_INDEXABLE is not true");
  if ((env.SITE_URL ?? "").replace(/\/$/, "") !== origin) add("site-url", "environment", `SITE_URL ${env.SITE_URL ?? "(unset)"} differs from the checked origin ${origin}`);
  const home = await probe("/");
  if (noindexMeta(home.body) || /noindex/i.test(home.headers["x-robots-tag"] ?? "")) add("indexable", "/", "the home page says noindex");
  // The server must have GTM enabled too: consent defaults are in every page's head when it does.
  if (!/gtag\('consent','default'/.test(home.body)) add("analytics", "/", "the home page carries no consent defaults: GTM is not enabled on the server (GTM_ID)");
  if (!/max-age=\d+/i.test(home.headers["strict-transport-security"] ?? "")) add("hsts", "/", "no Strict-Transport-Security header: set HSTS=on once the domain answers over https");

  const robots = await probe("/robots.txt");
  if (robots.status !== 200) add("robots", "/robots.txt", `answers ${robots.status}`);
  else {
    let star = false;
    for (const raw of robots.body.split(/\r?\n/)) {
      const line = raw.replace(/#.*/, "").trim();
      const [k, ...rest] = line.split(":");
      const v = rest.join(":").trim();
      if (/^user-agent$/i.test(k ?? "")) star = v === "*";
      else if (star && /^disallow$/i.test(k ?? "") && v === "/") add("robots", "/robots.txt", "Disallow: / for every crawler");
    }
    if (!/^sitemap:\s*\S+/im.test(robots.body)) add("robots", "/robots.txt", "no Sitemap line");
  }

  const pages = new Set<string>(["/", "/nl/"]);
  const index = await probe("/sitemap.xml");
  if (index.status !== 200 || !/<sitemapindex/.test(index.body)) add("sitemaps", "/sitemap.xml", `answers ${index.status}${index.status === 200 ? " without a sitemap index" : ""}`);
  else {
    const files = locs(index.body);
    if (!files.length) add("sitemaps", "/sitemap.xml", "lists no sitemap");
    for (const loc of files) {
      const u = new URL(loc);
      if (u.origin !== origin) add("sitemaps", "/sitemap.xml", `${loc} is not on ${origin}`);
      const r = await probe(u.pathname);
      const urls = r.status === 200 ? locs(r.body) : [];
      if (r.status !== 200 || !urls.length) add("sitemaps", u.pathname, r.status === 200 ? "lists no URL" : `answers ${r.status}`);
      for (const page of urls) pages.add(new URL(page).pathname);
    }
  }
  for (const p of pages) {
    const r = await probe(p);
    const header = r.headers["x-robots-tag"] ?? "";
    if (r.status !== 200) add("x-robots", p, `answers ${r.status}, expected 200`);
    if (/noindex/i.test(header)) add("x-robots", p, `X-Robots-Tag: ${header}`);
    if (noindexMeta(r.body)) add("x-robots", p, "robots meta says noindex");
  }
  return out;
}
