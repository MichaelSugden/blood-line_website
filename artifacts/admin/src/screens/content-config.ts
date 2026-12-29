import { CONTENT_SCHEMAS, type AdminLocale, type ContentListItem, type ContentTypeName, PUBLISH_RULES } from "@workspace/api-zod";
import { FIXED_PATHS, itemPath } from "@workspace/i18n";

// Admin forms per content type: one field list for the shared fields and one for each language, matching the save
// schemas in lib/api-zod (a test checks every schema key has a field and the reverse).

export const TYPE_LABELS: Record<ContentTypeName, { singular: string; plural: string }> = {
  "case-studies": { singular: "Case study", plural: "Case studies" },
  posts: { singular: "Blog post", plural: "Blog posts" },
  services: { singular: "Service", plural: "Services" },
  "team-members": { singular: "Team member", plural: "Team members" },
  labels: { singular: "Label", plural: "Labels" },
  locations: { singular: "Location", plural: "Locations" },
  "client-logos": { singular: "Client logo", plural: "Client logos" },
};

// "1 team member", "12 team members".
export const countOf = (type: ContentTypeName, n: number) => `${n} ${TYPE_LABELS[type][n === 1 ? "singular" : "plural"].toLowerCase()}`;

// Title of a list row: the item's own name, or its title in English or Dutch.
export const itemTitle = (i: Pick<ContentListItem, "title" | "translations">) => i.title || i.translations.en?.title || i.translations.nl?.title || "Untitled";

export const LOCALE_NAMES: Record<AdminLocale, string> = { en: "English", nl: "Dutch" };

export type FieldKind =
  | { kind: "text"; max: number; multiline?: boolean; nullable?: boolean }
  | { kind: "slug" }
  | { kind: "key"; max: number }
  | { kind: "url" }
  | { kind: "boolean" }
  | { kind: "date"; nullable: boolean }
  | { kind: "enum"; options: [string, string][] }
  | { kind: "ref"; ref: ContentTypeName; nullable: boolean }
  | { kind: "refs"; ref: ContentTypeName; min: number; max: number }
  | { kind: "media"; nullable: boolean }
  | { kind: "mediaList"; max: number }
  | { kind: "rich"; images?: boolean }
  | { kind: "titled"; max: number }
  | { kind: "strings"; max: number; nullable: boolean }
  | { kind: "metrics" }
  | { kind: "metaTitle" }
  | { kind: "metaDescription" };

export type FieldDef = FieldKind & { name: string; label: string; hint?: string; adminOnly?: boolean };

const metaFields: FieldDef[] = [
  { name: "metaTitle", label: "SEO title", kind: "metaTitle", hint: "The page part only; the site adds \" | Bloodline\"." },
  { name: "metaDescription", label: "SEO description", kind: "metaDescription" },
  { name: "ogMediaId", label: "Social sharing image", kind: "media", nullable: true },
];

export const FIELDS: Record<ContentTypeName, { parent: FieldDef[]; tr: FieldDef[] }> = {
  labels: {
    parent: [
      { name: "name", label: "Name", kind: "text", max: 80 },
      { name: "key", label: "Key", kind: "key", max: 60, hint: "Used in addresses and filters. It cannot change after the first publish." },
      { name: "logoMediaId", label: "Logo", kind: "media", nullable: true },
      { name: "logoDarkMediaId", label: "Logo for dark backgrounds", kind: "media", nullable: true },
      { name: "leadReviewerName", label: "Lead reviewer", kind: "text", max: 120, nullable: true },
    ],
    tr: [
      { name: "discipline", label: "Discipline", kind: "text", max: 120 },
      { name: "tagline", label: "Tagline", kind: "text", max: 300 },
      { name: "description", label: "Description", kind: "rich" },
      { name: "websiteUrl", label: "Website", kind: "url" },
    ],
  },
  locations: {
    parent: [
      { name: "countryCode", label: "Country code", kind: "key", max: 2, hint: "Two capital letters, for example NL." },
      { name: "region", label: "Region", kind: "enum", options: [["europe", "Europe"], ["africa", "Africa"]] },
      { name: "address", label: "Address", kind: "text", max: 300, multiline: true, nullable: true },
      { name: "labelIds", label: "Labels working from here", kind: "refs", ref: "labels", min: 0, max: 20 },
    ],
    tr: [
      { name: "city", label: "City", kind: "text", max: 120 },
      { name: "displayName", label: "Display name", kind: "text", max: 160 },
    ],
  },
  services: {
    parent: [
      { name: "key", label: "Key", kind: "key", max: 60, hint: "Used by the contact form and the case study filter." },
      { name: "anchor", label: "Anchor", kind: "key", max: 60, hint: "The #anchor on the services overview." },
      { name: "icon", label: "Icon name", kind: "text", max: 60, nullable: true },
      { name: "labelIds", label: "Labels that deliver it", kind: "refs", ref: "labels", min: 0, max: 20 },
    ],
    tr: [
      { name: "name", label: "Name", kind: "text", max: 160 },
      { name: "slug", label: "Address (slug)", kind: "slug" },
      { name: "shortName", label: "Short name", kind: "text", max: 80 },
      { name: "subtitle", label: "Subtitle", kind: "text", max: 300 },
      { name: "intro", label: "Introduction", kind: "rich" },
      { name: "summary", label: "Summary", kind: "text", max: 1000, multiline: true },
      { name: "keyServices", label: "Key services", kind: "titled", max: 20 },
      { name: "idealFor", label: "Ideal for", kind: "strings", max: 20, nullable: true },
      { name: "processSteps", label: "Process steps", kind: "titled", max: 20 },
      { name: "formLabel", label: "Contact form option", kind: "text", max: 120 },
      ...metaFields,
    ],
  },
  "team-members": {
    parent: [
      { name: "firstName", label: "First name", kind: "text", max: 80 },
      { name: "lastName", label: "Last name", kind: "text", max: 80, nullable: true },
      { name: "photoMediaId", label: "Photo", kind: "media", nullable: true },
      { name: "locationId", label: "Location", kind: "ref", ref: "locations", nullable: true },
      { name: "linkedinUrl", label: "LinkedIn profile", kind: "url" },
      { name: "labelIds", label: "Label", kind: "refs", ref: "labels", min: 1, max: 10, hint: "Exactly one label is needed to publish." },
      { name: "consentRecordedAt", label: "Consent recorded on", kind: "date", nullable: true, adminOnly: true, hint: "Needed to publish. Only an Admin can change it." },
    ],
    tr: [{ name: "role", label: "Role", kind: "text", max: 160, nullable: true }],
  },
  "client-logos": {
    parent: [
      { name: "name", label: "Client name", kind: "text", max: 120, hint: "Also used as the logo's alt text." },
      { name: "logoMediaId", label: "Logo", kind: "media", nullable: false },
      { name: "websiteUrl", label: "Website", kind: "url" },
      { name: "showOnHome", label: "Show on the home page", kind: "boolean" },
      { name: "relatedCaseStudyId", label: "Related case study", kind: "ref", ref: "case-studies", nullable: true },
      { name: "permissionConfirmedAt", label: "Permission confirmed on", kind: "date", nullable: true, adminOnly: true, hint: "Needed to publish. Only an Admin can change it." },
      { name: "permissionNote", label: "Permission note", kind: "text", max: 1000, multiline: true, nullable: true, adminOnly: true },
    ],
    tr: [],
  },
  "case-studies": {
    parent: [
      { name: "clientName", label: "Client name", kind: "text", max: 160 },
      { name: "publishedAt", label: "Date", kind: "date", nullable: false },
      { name: "primaryServiceId", label: "Main service", kind: "ref", ref: "services", nullable: false },
      { name: "serviceIds", label: "Services", kind: "refs", ref: "services", min: 1, max: 4 },
      { name: "labelIds", label: "Labels", kind: "refs", ref: "labels", min: 0, max: 10 },
      { name: "showOnHome", label: "Show on the home page", kind: "boolean" },
      { name: "figuresConfirmedAt", label: "Figures confirmed on", kind: "date", nullable: true, hint: "Result figures show on the site only once confirmed." },
      { name: "ownerLabelLead", label: "Label lead", kind: "text", max: 120, nullable: true },
      { name: "cardMediaId", label: "Card image", kind: "media", nullable: false },
      { name: "heroMediaId", label: "Hero image", kind: "media", nullable: true },
      { name: "aboutMediaId", label: "About image", kind: "media", nullable: true },
      { name: "challengeMediaId", label: "Challenge image", kind: "media", nullable: true },
      { name: "strategyMediaId", label: "Strategy image", kind: "media", nullable: true },
      { name: "resultsMediaId", label: "Results image", kind: "media", nullable: true },
      { name: "galleryMediaIds", label: "Gallery", kind: "mediaList", max: 30 },
    ],
    tr: [
      { name: "title", label: "Title", kind: "text", max: 200 },
      { name: "slug", label: "Address (slug)", kind: "slug" },
      { name: "subtitle", label: "Subtitle", kind: "text", max: 300 },
      { name: "cardTitle", label: "Card title", kind: "text", max: 200 },
      { name: "cardSummary", label: "Card summary", kind: "text", max: 600, multiline: true },
      { name: "metrics", label: "Result figures", kind: "metrics" },
      { name: "aboutCompany", label: "About the company", kind: "rich" },
      { name: "challenge", label: "Challenge", kind: "rich" },
      { name: "strategy", label: "Strategy", kind: "rich" },
      { name: "results", label: "Results", kind: "rich" },
      ...metaFields,
    ],
  },
  posts: {
    parent: [
      { name: "publishedAt", label: "Publication date", kind: "date", nullable: false, hint: "A future date schedules the post." },
      { name: "coverMediaId", label: "Cover image", kind: "media", nullable: true },
      { name: "authorTeamMemberId", label: "Author", kind: "ref", ref: "team-members", nullable: true },
      { name: "labelId", label: "Label", kind: "ref", ref: "labels", nullable: true },
      { name: "relatedCaseStudyId", label: "Related case study", kind: "ref", ref: "case-studies", nullable: true },
      { name: "serviceIds", label: "Related services", kind: "refs", ref: "services", min: 0, max: 6 },
    ],
    tr: [
      { name: "title", label: "Title", kind: "text", max: 200 },
      { name: "slug", label: "Address (slug)", kind: "slug" },
      { name: "excerpt", label: "Excerpt", kind: "text", max: 600, multiline: true },
      { name: "body", label: "Body", kind: "rich", images: true },
      ...metaFields,
    ],
  },
};

export const EMPTY_DOC = { type: "doc", content: [] };

export function emptyValue(f: FieldDef): unknown {
  switch (f.kind) {
    case "text":
      return f.nullable ? null : "";
    case "slug":
    case "key":
    case "metaTitle":
    case "metaDescription":
      return "";
    case "boolean":
      return false;
    case "enum":
      return f.options[0]![0];
    case "refs":
    case "mediaList":
    case "titled":
    case "metrics":
      return [];
    case "strings":
      return f.nullable ? null : [];
    case "rich":
      return EMPTY_DOC;
    case "date":
      return f.nullable ? null : new Date().toISOString();
    default:
      return null;
  }
}

export const perLocale = (type: ContentTypeName) => type === "posts";
export const hasTranslations = (type: ContentTypeName) => CONTENT_SCHEMAS[type].translation !== null;

export function emptyTranslation(type: ContentTypeName): Record<string, unknown> {
  return Object.fromEntries(FIELDS[type].tr.map((f) => [f.name, emptyValue(f)]));
}

export function emptyRecord(type: ContentTypeName): Record<string, unknown> {
  const rec: Record<string, unknown> = Object.fromEntries(FIELDS[type].parent.map((f) => [f.name, emptyValue(f)]));
  if (hasTranslations(type)) rec.translations = perLocale(type) ? { en: emptyTranslation(type) } : { en: emptyTranslation(type), nl: emptyTranslation(type) };
  return rec;
}

const isBlank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

function docHasText(doc: unknown): boolean {
  let found = false;
  const walk = (n: unknown) => {
    if (found || !n || typeof n !== "object") return;
    const o = n as { type?: string; text?: string; content?: unknown[] };
    if ((o.type === "text" && o.text?.trim()) || o.type === "image") found = true;
    if (Array.isArray(o.content)) o.content.forEach(walk);
  };
  walk(doc);
  return found;
}

// Fields one language still needs before it can be published (the server's publish rules, from lib/api-zod).
export function missingFields(type: ContentTypeName, tr: Record<string, unknown> | undefined): string[] {
  const rule = PUBLISH_RULES[type];
  if (!tr) return [...rule.tr, ...rule.rich, ...rule.lists];
  const out: string[] = [];
  for (const k of rule.tr) if (isBlank(tr[k])) out.push(k);
  for (const k of rule.rich) if (!docHasText(tr[k])) out.push(k);
  for (const k of rule.lists) {
    const list = tr[k];
    if (!Array.isArray(list) || !list.length || list.some((x) => isBlank((x as { title?: string }).title) || isBlank((x as { text?: string }).text))) out.push(k);
  }
  return out;
}

// Public page that shows the item, for the preview link (drafts show only with ?preview=1 and a session).
export function publicPath(type: ContentTypeName, locale: AdminLocale, tr: Record<string, unknown> | undefined): string | null {
  const slug = typeof tr?.slug === "string" && tr.slug ? tr.slug : null;
  switch (type) {
    case "services":
      return slug ? itemPath("service", locale, slug) : null;
    case "case-studies":
      return slug ? itemPath("caseStudy", locale, slug) : null;
    case "posts":
      return slug ? itemPath("post", locale, slug) : null;
    case "labels":
      return FIXED_PATHS.about[locale];
    case "team-members":
      return FIXED_PATHS.team[locale];
    case "locations":
    case "client-logos":
      return FIXED_PATHS.home[locale];
  }
}

// Name of the field an error key points at; "en.alt.photoMediaId" is the alt text of the image in that field.
export function errorLabel(type: ContentTypeName, key: string): string {
  const parts = key.split(".");
  if (parts[0] === "translations" && parts[1]) return LOCALE_NAMES[parts[1] as AdminLocale] ?? key;
  if (parts[0] === "en" || parts[0] === "nl") {
    const locale = LOCALE_NAMES[parts[0]];
    if (parts.length === 1) return locale;
    const name = parts[1] === "alt" && parts[2] ? parts[2] : parts[1];
    const f = [...FIELDS[type].tr, ...FIELDS[type].parent].find((x) => x.name === name);
    return `${locale}, ${f?.label ?? name}`;
  }
  return FIELDS[type].parent.find((x) => x.name === parts[0])?.label ?? key;
}

export const isContentType = (v: string): v is ContentTypeName => v in TYPE_LABELS;
