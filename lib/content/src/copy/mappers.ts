import type { KeyService, Metric, ProcessStep } from "@workspace/db/schema";
import type { Doc } from "../rich-text/types";
import { buildDoc, isFallbackLine, splitElement } from "./blocks";
import { copyFile, type CopySet } from "./load";
import type { CopyFile, CopyHeader, CopyLine } from "./parser";

// Maps parsed copy files to content records. Every line a mapper reads is marked, so a coverage check can prove
// that each shipping line lands somewhere.

export const SITE_SUFFIX = " | Bloodline";

export type CopySeo = { metaTitle: string; metaDescription: string };

export type ServiceCopy = CopySeo & {
  page: string;
  slug: string;
  name: string;
  subtitle: string;
  intro: Doc;
  keyServices: KeyService[];
  idealFor: string[] | null;
  processSteps: ProcessStep[];
  formLabel: string;
  // Fallback text of plain-text fields; there is no column for it (worklog-b2.md).
  unstoredFallbacks: string[];
};

export type SectionImageCopy = { alt: string; caption: string | null; unstoredFallback?: string };

export type CaseStudyCopy = CopySeo & {
  page: string;
  slug: string;
  clientName: string;
  title: string;
  cardTitle: string;
  cardSummary: string;
  metrics: Metric[];
  aboutCompany: Doc;
  challenge: Doc;
  strategy: Doc;
  results: Doc;
  heroAlt: string;
  sectionImages: { strategy?: SectionImageCopy; results?: SectionImageCopy };
  unstoredFallbacks: string[];
};

export type PostCopy = CopySeo & {
  page: string;
  slug: string;
  title: string;
  excerpt: string;
  body: Doc;
  labelName: string | null;
  relatedServiceName: string | null;
  relatedCaseClient: string | null;
  // E1 (manager ruling): the cover alt line holds a note, so no alt and no cover are seeded.
  coverAlt: string | null;
  coverAltDefect: string | null;
};

export type LabelCopy = {
  anchor: string;
  name: string;
  discipline: string;
  countries: string[];
  tagline: string;
  description: Doc;
};

export type FixedSeo = CopySeo & { pageKey: string; noindex: boolean };

export class Coverage {
  readonly used = new Map<string, Set<string>>();
  mark(line: CopyLine, by: string) {
    const key = `${line.file}:${line.line}`;
    if (!this.used.has(key)) this.used.set(key, new Set());
    this.used.get(key)!.add(by);
  }
  markAll(lines: CopyLine[], by: string) {
    for (const l of lines) this.mark(l, by);
  }
  missing(set: CopySet): CopyLine[] {
    return set.files.flatMap((f) => f.lines.filter((l) => !this.used.has(`${l.file}:${l.line}`)));
  }
}

// The text the copy files mark as a note in the cover alt line (manager ruling E1), or a "{...}" template slot (Dutch B2).
const COVER_ALT_NOTE = /^no cover chosen yet|^\{[^}]*\}$/;

function seoFrom(header: CopyHeader | undefined, file: string): CopySeo {
  if (!header?.title || !header.metaDescription) throw new Error(`${file}: header lacks a title or meta description`);
  if (!header.title.endsWith(SITE_SUFFIX)) throw new Error(`${file}: title does not end with "${SITE_SUFFIX}"`);
  // meta_title stores the page part only; the server appends the suffix (technical-seo-requirements.md section 12).
  return { metaTitle: header.title.slice(0, -SITE_SUFFIX.length), metaDescription: header.metaDescription };
}

function slugFrom(url: string, prefix: string, file: string): string {
  const m = new RegExp(`^${prefix.replace(/\//g, "\\/")}([a-z0-9-]+)\\/$`).exec(url);
  if (!m?.[1]) throw new Error(`${file}: URL ${url} is not under ${prefix}`);
  return m[1];
}

function one(file: CopyFile, cov: Coverage, by: string, test: (l: CopyLine) => boolean, what: string): CopyLine {
  const found = file.lines.filter(test);
  if (found.length !== 1) throw new Error(`${file.file}: expected one ${what}, found ${found.length}`);
  cov.mark(found[0]!, by);
  return found[0]!;
}

function many(file: CopyFile, cov: Coverage, by: string, test: (l: CopyLine) => boolean): CopyLine[] {
  const found = file.lines.filter(test);
  cov.markAll(found, by);
  return found;
}

// Page ids and URLs of every file, used to resolve "the NIBC case study (P16)" and "post B1".
export function pageIndex(set: CopySet): Map<string, string> {
  const index = new Map<string, string>();
  for (const f of set.files) for (const h of f.headers) if (h.pageId && h.url) index.set(h.pageId, h.url);
  return index;
}

export function linkResolver(set: CopySet) {
  const index = pageIndex(set);
  return (target: string): string => {
    if (target.startsWith("/")) return target;
    const id = /\((P[\w-]+)\)$/.exec(target)?.[1];
    const url = id && index.get(id);
    if (!url) throw new Error(`link target "${target}" does not resolve to a page`);
    return url;
  };
}

export function postSlugResolver(set: CopySet) {
  const index = pageIndex(set);
  return (postId: string): string => {
    const url = index.get(`P20-${postId}`);
    if (!url) throw new Error(`post ${postId} has no copy file`);
    return url.replace(/^\/(?:nl\/)?blog\//, "").replace(/\/$/, "");
  };
}

function pairs(lines: CopyLine[], titleRe: RegExp, textRe: RegExp, file: string): { title: string; text: string }[] {
  const out: { title: string; text: string }[] = [];
  for (const l of lines) {
    if (titleRe.test(l.element)) out.push({ title: l.text, text: "" });
    else if (textRe.test(l.element)) {
      const last = out[out.length - 1];
      if (!last || last.text) throw new Error(`${file}:${l.line}: text line without its title line`);
      last.text = l.text;
    } else throw new Error(`${file}:${l.line}: unexpected line "${l.element}"`);
  }
  if (out.some((p) => !p.text)) throw new Error(`${file}: a title line has no text line`);
  return out;
}

export function serviceFromCopy(set: CopySet, page: string, cov: Coverage, prefix = "/services/"): ServiceCopy {
  const f = copyFile(set, page);
  const by = `service:${page}`;
  const resolve = linkResolver(set);
  const postSlug = postSlugResolver(set);
  const header = f.headers[0];
  const name = one(f, cov, by, (l) => l.field === "CT1.name", "CT1.name").text;
  const subtitle = one(f, cov, by, (l) => l.field === "CT1.subtitle", "CT1.subtitle").text;
  const intro = buildDoc(many(f, cov, by, (l) => l.field === "CT1.intro"), resolve, postSlug);
  const keyServices = pairs(many(f, cov, by, (l) => l.field === "CT1.key_services"), /^Item \d+ title$/, /^Item \d+ text$/, f.file);
  const processSteps = pairs(many(f, cov, by, (l) => l.field === "CT1.process"), /^Step \d+ title$/, /^Step \d+ text$/, f.file);
  if (processSteps.length !== 4) throw new Error(`${f.file}: ${processSteps.length} process steps, CT1 needs 4`);
  const idealLines = many(f, cov, by, (l) => l.field === "CT1.ideal_for");
  const unstoredFallbacks = idealLines.filter(isFallbackLine).map((l) => `${l.file}:${l.line}`);
  const idealFor = idealLines.filter((l) => !isFallbackLine(l)).map((l) => l.text);
  const formLabel = one(f, cov, by, (l) => l.field === "CT1.form_option_label", "form option").text;
  // Section headings repeat the T03 template strings in services.md section 6.
  many(f, cov, `${by}:template-duplicate`, (l) => l.field === "fixed");
  return {
    page,
    slug: slugFrom(header?.url ?? "", prefix, f.file),
    name,
    subtitle,
    intro,
    keyServices,
    idealFor: idealFor.length ? idealFor : null,
    processSteps,
    formLabel,
    unstoredFallbacks,
    ...seoFrom(header, f.file),
  };
}

export function caseStudyFromCopy(set: CopySet, page: string, cov: Coverage, prefix = "/case-study/"): CaseStudyCopy {
  const f = copyFile(set, page);
  const by = `case:${page}`;
  const resolve = linkResolver(set);
  const postSlug = postSlugResolver(set);
  const header = f.headers[0];
  const unstoredFallbacks: string[] = [];
  const summaries = many(f, cov, by, (l) => l.field === "CT2.summary");
  unstoredFallbacks.push(...summaries.filter(isFallbackLine).map((l) => `${l.file}:${l.line}`));
  const summary = summaries.filter((l) => !isFallbackLine(l));
  if (summary.length !== 1) throw new Error(`${f.file}: expected one summary`);

  const figures = many(f, cov, by, (l) => l.field === "CT2.result_figures" && l.tag !== "tr");
  const metrics: Metric[] = [];
  for (const l of figures) {
    if (/^Figure \d+ value$/.test(l.element)) metrics.push({ value: l.text, label: "" });
    else if (/^Figure \d+ caption$/.test(l.element) && metrics.length && !metrics[metrics.length - 1]!.label) {
      metrics[metrics.length - 1]!.label = l.text;
    } else throw new Error(`${f.file}:${l.line}: unexpected figure line "${l.element}"`);
  }

  const bodyFor = (sectionField: string, section: string) => {
    const lines = many(
      f,
      cov,
      by,
      (l) =>
        (l.field === sectionField && l.tag !== "figcaption") ||
        (section === "5" && l.section === "5" && (l.tag === "tr" || l.tag === "th")),
    );
    return buildDoc(lines, resolve, postSlug);
  };

  // Section images: alt from CT2.images_alt, caption from the figcaption line of the same section.
  const sectionImages: CaseStudyCopy["sectionImages"] = {};
  for (const [section, key] of [
    ["4", "strategy"],
    ["5", "results"],
  ] as const) {
    const alt = many(f, cov, by, (l) => l.field === "CT2.images_alt" && l.section === section);
    const caps = many(f, cov, by, (l) => l.tag === "figcaption" && l.section === section);
    if (alt.length > 1) throw new Error(`${f.file}: more than one image alt in section ${section}`);
    if (!alt[0]) {
      if (caps.length) throw new Error(`${f.file}: caption without an image alt in section ${section}`);
      continue;
    }
    const cap = caps.filter((l) => !isFallbackLine(l));
    const fb = caps.find(isFallbackLine);
    sectionImages[key] = { alt: alt[0].text, caption: cap[0]?.text ?? null };
    if (fb) {
      sectionImages[key]!.unstoredFallback = `${fb.file}:${fb.line}`;
      unstoredFallbacks.push(`${fb.file}:${fb.line}`);
    }
  }

  return {
    page,
    slug: slugFrom(header?.url ?? "", prefix, f.file),
    clientName: one(f, cov, by, (l) => l.field === "CT2.client_name", "client name").text,
    title: one(f, cov, by, (l) => l.field === "CT2.headline", "headline").text,
    cardTitle: one(f, cov, by, (l) => l.field === "CT2.card_title", "card title").text,
    cardSummary: summary[0]!.text,
    metrics,
    aboutCompany: bodyFor("CT2.body_about", "2"),
    challenge: bodyFor("CT2.body_challenge", "3"),
    strategy: bodyFor("CT2.body_strategy", "4"),
    results: bodyFor("CT2.body_results", "5"),
    heroAlt: one(f, cov, by, (l) => l.field === "CT2.hero_image_alt", "hero alt").text,
    sectionImages,
    unstoredFallbacks,
    ...seoFrom(header, f.file),
  };
}

export function postFromCopy(set: CopySet, page: string, cov: Coverage, prefix = "/blog/"): PostCopy {
  const f = copyFile(set, page);
  const by = `post:${page}`;
  const header = f.headers[0];
  const coverLine = one(f, cov, by, (l) => l.field === "CT3.cover_alt", "cover alt");
  const isNote = COVER_ALT_NOTE.test(coverLine.text);
  const optional = (test: (l: CopyLine) => boolean) => {
    const found = many(f, cov, by, test);
    if (found.length > 1) throw new Error(`${f.file}: more than one match`);
    return found[0]?.text ?? null;
  };
  const caseLine = optional((l) => l.field === "CT2.client_name");
  // The related case line names one client, in any language ("The NIBC case study").
  const clients = set.files.flatMap((cf) =>
    cf.page.startsWith("case-") ? cf.lines.filter((l) => l.field === "CT2.client_name").map((l) => l.text) : [],
  );
  const named = caseLine ? clients.filter((c) => caseLine.includes(c)) : [];
  if (caseLine && named.length !== 1) throw new Error(`${f.file}: related case line names ${named.length} clients`);
  const caseClient = named[0] ?? null;
  return {
    page,
    slug: slugFrom(header?.url ?? "", prefix, f.file),
    title: one(f, cov, by, (l) => l.field === "CT3.title", "title").text,
    excerpt: one(f, cov, by, (l) => l.field === "CT3.excerpt", "excerpt").text,
    body: buildDoc(many(f, cov, by, (l) => l.field === "CT3.body"), linkResolver(set), postSlugResolver(set)),
    labelName: optional((l) => l.field === "CT4.name"),
    relatedServiceName: optional((l) => l.field === "CT1.name"),
    relatedCaseClient: caseClient,
    coverAlt: isNote ? null : coverLine.text,
    coverAltDefect: isNote ? `${coverLine.file}:${coverLine.line}: ${coverLine.text}` : null,
    ...seoFrom(header, f.file),
  };
}

// Labels: name, discipline, countries and description from about.md section 4; taglines from home.md section 7.
export function labelsFromCopy(set: CopySet, cov: Coverage): LabelCopy[] {
  const about = copyFile(set, "about");
  const home = copyFile(set, "home");
  const sections = [...new Set(about.lines.filter((l) => /^4\.\d+$/.test(l.section)).map((l) => l.section))];
  return sections.map((section) => {
    const lines = about.lines.filter((l) => l.section === section);
    const title = lines[0]!.sectionTitle;
    const anchor = /\(id="([a-z-]+)"\)$/.exec(title)?.[1];
    if (!anchor) throw new Error(`about.md section ${section}: heading lacks (id="...")`);
    const pick = (field: string) => {
      const found = lines.filter((l) => l.field === field && !isFallbackLine(l));
      if (found.length !== 1) throw new Error(`about.md section ${section}: expected one ${field}`);
      return found[0]!;
    };
    cov.markAll(lines, `label:${anchor}`);
    const name = pick("CT4.name").text;
    const homeLine = (what: string) => {
      const found = home.lines.filter((l) => l.section === "7" && l.element === `${name} ${what}`);
      if (found.length !== 1) throw new Error(`home.md section 7: expected one "${name} ${what}"`);
      cov.mark(found[0]!, `label:${anchor}`);
      return found[0]!.text;
    };
    const discipline = pick("CT4.discipline_line").text;
    const countries = pick("CT4.countries").text;
    if (homeLine("discipline line") !== discipline) throw new Error(`${name}: discipline differs between home and about`);
    if (homeLine("countries") !== countries) throw new Error(`${name}: countries differ between home and about`);
    const descLines = lines.filter((l) => l.field === "CT4.description");
    return {
      anchor,
      name,
      discipline,
      countries: countries.split(", "),
      tagline: homeLine("tagline"),
      description: buildDoc(descLines, linkResolver(set), postSlugResolver(set)),
    };
  });
}

// Fixed page keys of data-model.md 4.13 and the copy file (and header section) that holds their SEO fields.
export const FIXED_PAGE_SOURCES = [
  { pageKey: "home", page: "home", section: "" },
  { pageKey: "services", page: "services", section: "" },
  { pageKey: "about", page: "about", section: "" },
  { pageKey: "team", page: "team", section: "" },
  { pageKey: "case_studies", page: "case-studies", section: "" },
  { pageKey: "blog", page: "blog", section: "" },
  { pageKey: "contact", page: "contact", section: "" },
  { pageKey: "thank_you", page: "thank-you", section: "" },
  { pageKey: "privacy", page: "legal", section: "" },
  { pageKey: "terms", page: "legal", section: "2" },
  { pageKey: "not_found", page: "404", section: "" },
] as const;

const NOINDEX = new Set(["thank_you", "not_found"]);

export function fixedSeoFromCopy(set: CopySet): FixedSeo[] {
  return FIXED_PAGE_SOURCES.map(({ pageKey, page, section }) => {
    const f = copyFile(set, page);
    const header = f.headers.find((h) => h.section === section);
    return { pageKey, noindex: NOINDEX.has(pageKey), ...seoFrom(header, `${f.file} (${pageKey})`) };
  });
}

export { splitElement };
