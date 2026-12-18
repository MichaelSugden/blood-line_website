// Route, head, language and machine-surface checks against a running site, with expectations read from the copy files
// (docs/copy/<locale>/) and the strategy sitemap (docs/strategy/sitemap.md), never from the database.
// Usage: tsx src/check-site.ts <base-url> [--indexable [--gtm]] [--self-test]
// The base URL must equal SITE_URL on the server. --indexable states that the server runs with SITE_INDEXABLE=true;
// --gtm that it also has a GTM_ID (the page CSP then allows the Tag Manager and GA4 hosts, Google Signals included).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs");
const LOCALES = ["en", "nl"] as const;
type Locale = (typeof LOCALES)[number];
const OTHER: Record<Locale, Locale> = { en: "nl", nl: "en" };
const HOME: Record<Locale, string> = { en: "/", nl: "/nl/" };
const OG_LOCALE: Record<Locale, string> = { en: "en_GB", nl: "nl_NL" };

type Expect = {
  path: string;
  locale: Locale;
  file: string;
  section?: number;
  status: number;
  schema: string[];
  // Thank you is noindex (technical SEO section 5).
  noindex?: boolean;
  // Same page in the other language, from the copy files; null when the page has none.
  pair: string | null;
  pairNoindex?: boolean;
  // A filtered state (?label=, ?service=): canonical to the clean URL and never hreflang.
  filtered?: boolean;
};

// Copy files of a locale that hold page copy, with the URL of each header section ("- URL: `/nl/`").
type CopyPage = { file: string; section: number; url: string };
function copyPages(locale: Locale): CopyPage[] {
  const out: CopyPage[] = [];
  for (const name of readdirSync(path.join(DOCS, "copy", locale)).sort()) {
    if (!name.endsWith(".md") || name === "voice-guide.md") continue;
    const lines = readFileSync(path.join(DOCS, "copy", locale, name), "utf8").split("\n");
    let section = -1;
    for (const l of lines) {
      if (l.startsWith("- Page ID:")) section++;
      const url = /^- URL: `(\/[^`]*)`/.exec(l)?.[1];
      if (url) out.push({ file: name.slice(0, -3), section: Math.max(section, 0), url });
    }
  }
  return out;
}

function schemaFor(file: string): string[] {
  if (file === "home") return ["Organization", "WebSite", "WebPage"];
  if (file === "services" || file === "case-studies" || file === "blog") return ["CollectionPage", "BreadcrumbList"];
  if (file.startsWith("service-")) return ["Service", "BreadcrumbList"];
  if (file.startsWith("case-")) return ["Article", "BreadcrumbList"];
  if (file.startsWith("blog-")) return ["BlogPosting", "BreadcrumbList"];
  if (file === "about") return ["AboutPage", "BreadcrumbList"];
  if (file === "contact") return ["ContactPage", "BreadcrumbList"];
  if (file === "thank-you") return ["WebPage"];
  return ["WebPage", "BreadcrumbList"];
}

// Every page URL of both copy sets, paired on file name and section; plus filter, pager, cross-language and 404 cases.
export function buildRoutes(): Expect[] {
  const pages = Object.fromEntries(LOCALES.map((l) => [l, copyPages(l)])) as Record<Locale, CopyPage[]>;
  const routes: Expect[] = [];
  for (const locale of LOCALES) {
    for (const p of pages[locale]) {
      const pair = pages[OTHER[locale]].find((x) => x.file === p.file && x.section === p.section)?.url ?? null;
      const noindex = p.file === "thank-you";
      routes.push({ path: p.url, locale, file: p.file, section: p.section, status: 200, schema: schemaFor(p.file), noindex, pair, pairNoindex: noindex });
    }
  }
  const filtered = (locale: Locale, base: string, q: string, file: string, schema: string[]): Expect => {
    const clean = routes.find((r) => r.path === base)!;
    return { path: base + q, locale, file, status: 200, schema, pair: clean.pair, filtered: true };
  };
  const missing = (locale: Locale, p: string): Expect => ({ path: p, locale, file: "404", status: 404, schema: [], pair: null });
  routes.push(
    filtered("en", "/about-us/meet-the-team/", "?label=aspen-digital", "team", ["WebPage"]),
    filtered("en", "/case-studies/", "?service=performance-marketing", "case-studies", ["CollectionPage"]),
    filtered("en", "/contact/", "?service=brand-strategy", "contact", ["ContactPage"]),
    filtered("nl", "/nl/over-ons/team/", "?label=aspen-digital", "team", ["WebPage"]),
    filtered("nl", "/nl/cases/", "?service=performance-marketing", "case-studies", ["CollectionPage"]),
    filtered("nl", "/nl/contact/", "?service=brand-strategy", "contact", ["ContactPage"]),
    missing("en", "/this-page-does-not-exist/"),
    missing("en", "/case-study/no-such-case/"),
    missing("en", "/services/no-such-service/"),
    missing("en", "/blog/page/2/"),
    // A Dutch-only post has no English URL, and the English-only post no Dutch one.
    missing("en", "/blog/verschil-seo-en-sea/"),
    missing("nl", "/nl/bestaat-niet/"),
    missing("nl", "/nl/cases/bestaat-niet/"),
    missing("nl", "/nl/diensten/bestaat-niet/"),
    missing("nl", "/nl/blog/page/2/"),
    missing("nl", "/nl/blog/nearshore-vs-offshore-development/"),
  );
  return routes;
}

// URLs of each language in the strategy sitemap (page list and case study tables); "<slug>" patterns are skipped.
export function sitemapMdUrls(): Record<Locale, string[]> {
  const out: Record<Locale, string[]> = { en: [], nl: [] };
  for (const line of readFileSync(path.join(DOCS, "strategy/sitemap.md"), "utf8").split("\n")) {
    if (!/^\| P\d/.test(line)) continue;
    for (const url of line.match(/`(\/[^`]*)`/g)?.map((u) => u.slice(1, -1)) ?? []) {
      if (url.includes("<")) continue;
      const locale: Locale = url === "/nl/" || url.startsWith("/nl/") ? "nl" : "en";
      if (!out[locale].includes(url)) out[locale].push(url);
    }
  }
  return out;
}

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, "\u00a0")
    .replace(/&amp;/g, "&");
const norm = (s: string) => s.replace(/\[CONFIRM:\s*([^\]]*)\]/g, "$1").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/\s+/g, " ").trim();
const textOf = (html: string) => norm(decode(html.replace(/<[^>]+>/g, "")));

// The language switch's accessible name as global.md states it.
export function switchName(locale: Locale): string {
  const text = readFileSync(path.join(DOCS, "copy", locale, "global.md"), "utf8");
  return /^- \[fixed\] Other language accessible name \([^)]*\): (.+)$/m.exec(text)?.[1]?.trim() ?? "";
}

type CopyFacts = { title: string; description: string; h1: string; para: string };

// Title, description, H1 and the first rendered paragraph from a copy file (one section of legal.md per page).
export function copyFacts(locale: Locale, file: string, section = 0): CopyFacts {
  const all = readFileSync(path.join(DOCS, "copy", locale, `${file}.md`), "utf8").split("\n");
  const starts = all.flatMap((l, i) => (l.startsWith("- Title: `") ? [i] : []));
  const lines = all.slice(starts[section], starts[section + 1] ?? all.length);
  const field = (re: RegExp) => lines.map((l) => l.match(re)?.[1]).find(Boolean) ?? "";
  const h1i = lines.findIndex((l) => l.includes("(h1)"));
  const para =
    lines
      .slice(h1i + 1)
      .filter((l) => / \(p\): /.test(l) && !/Last updated|Laatst bijgewerkt|Excerpt|\{/.test(l))
      .map((l) => l.slice(l.indexOf("(p): ") + 5))[0] ?? "";
  return { title: norm(field(/^- Title: `([^`]+)`/)), description: norm(field(/^- Meta description: `([^`]+)`/)), h1: norm((lines[h1i] ?? "").slice((lines[h1i] ?? "").indexOf("): ") + 3)), para: norm(para) };
}

const one = (html: string, re: RegExp) => html.match(re)?.[1];
const attrOf = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1];

// hreflang links in the head, as "hreflang href" strings in document order.
export const hreflangLinks = (html: string) =>
  [...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/gi)].map((m) => `${m[1]} ${decode(m[2]!)}`);

// Text a visitor reads or hears: body text outside scripts and styles, plus alt, aria-label, title and placeholder
// values, plus the title and description.
export function visibleText(html: string): string {
  const body = (one(html, /<body[^>]*>([\s\S]*)<\/body>/) ?? html).replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ");
  const attrs = [...body.matchAll(/\s(?:alt|aria-label|title|placeholder)="([^"]*)"/gi)].map((m) => m[1]);
  const head = [one(html, /<title>([^<]*)<\/title>/), one(html, /<meta name="description" content="([^"]*)"/)];
  return decode([body.replace(/<[^>]+>/g, " "), ...attrs, ...head].join(" \n "));
}

// Formal address in Dutch (the copy uses "je"); the copy holds no formal line, so the allow-list is empty.
const FORMAL_ALLOWED: string[] = [];

export function textProblems(locale: Locale, html: string): string[] {
  const text = visibleText(html);
  const fail: string[] = [];
  const show = (m: RegExpMatchArray) => JSON.stringify(text.slice(Math.max(0, m.index! - 25), m.index! + 25).replace(/\s+/g, " "));
  const rules: [string, RegExp][] = [
    ["em or en dash", /[\u2013\u2014]/g],
    ["faux dash", / - | -- |--/g],
    ["curly quote", /[\u2018\u2019\u201c\u201d]/g],
    ["raw placeholder", /\[CONFIRM/g],
    ["template slot", /[{}]/g],
  ];
  if (locale === "nl") rules.push(["formal address", /(?<![\p{L}\p{N}'-])(?:u|uw)(?![\p{L}\p{N}'-])/giu]);
  for (const [name, re] of rules) {
    const hits = [...text.matchAll(re)].filter((m) => !(name === "formal address" && FORMAL_ALLOWED.some((a) => show(m).includes(a))));
    if (hits.length) fail.push(`${hits.length} ${name}: ${show(hits[0]!)}`);
  }
  return fail;
}

export type Mode = { base: string; indexable: boolean; gtm?: boolean };

// Copy template slot shapes ("{label name}", "{countries, joined with commas}") anywhere in the raw response, scripts,
// JSON-LD and meta tags included (QA-m7).
const SLOT = /\{[a-z][a-z0-9 ,'-]*\}/g;

const gtmOn = (m: Mode) => m.indexable && m.gtm === true;

// Requests the page CSP must let through with GTM on, per directive: Google's CSP list for Tag Manager and GA4 with its
// ads features, Google Signals included (developers.google.com/tag-platform/security/guides/csp, read 2026-12-18), the
// GA4 region endpoint on analytics.google.com, and the Dutch Google domain for audience hits (QA2-m1).
export const GTM_MUST_ALLOW: Record<string, string[]> = {
  "script-src": ["https://www.googletagmanager.com"],
  "connect-src": [
    "https://www.googletagmanager.com",
    "https://region1.google-analytics.com",
    "https://region1.analytics.google.com",
    "https://stats.g.doubleclick.net",
    "https://www.google.com",
    "https://www.google.nl",
    "https://pagead2.googlesyndication.com",
  ],
  "img-src": ["https://www.googletagmanager.com", "https://region1.google-analytics.com", "https://stats.g.doubleclick.net", "https://www.google.com", "https://www.google.nl"],
  "frame-src": ["https://www.googletagmanager.com"],
};
const GOOGLE_TOKEN = /google|doubleclick|gstatic/;

// CSP host-source match for an https origin: an exact host, or "*." for any subdomain of the rest.
export function cspAllows(directive: string, origin: string): boolean {
  const host = new URL(origin).hostname;
  return directive
    .split(" ")
    .slice(1)
    .some((t) => {
      const m = /^https:\/\/(\*\.)?([a-z0-9.-]+)$/.exec(t);
      if (!m) return false;
      return m[1] ? host.endsWith(`.${m[2]}`) : host === m[2];
    });
}

// Security headers on public HTML (api-design.md section 2, QA-M2), and the nonce on every executable script.
export function headerProblems(m: Mode, headers: Headers, html: string): string[] {
  const fail: string[] = [];
  const csp = headers.get("content-security-policy");
  if (!csp) return ["Content-Security-Policy missing"];
  const dir = (name: string) => csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? "";
  if (dir("frame-ancestors") !== "frame-ancestors 'none'") fail.push(`CSP frame-ancestors "${dir("frame-ancestors")}"`);
  const script = dir("script-src");
  const nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(script)?.[1];
  if (!nonce) fail.push("CSP script-src without a nonce");
  if (/unsafe-inline|unsafe-eval|strict-dynamic|\*/.test(script)) fail.push(`CSP script-src too wide: "${script}"`);
  if (/unsafe-inline/.test(dir("style-src"))) fail.push("CSP style-src allows unsafe-inline");
  for (const want of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'self'"]) if (!csp.includes(want)) fail.push(`CSP lacks ${want}`);
  if (gtmOn(m)) {
    for (const [d, urls] of Object.entries(GTM_MUST_ALLOW)) for (const u of urls) if (!cspAllows(dir(d), u)) fail.push(`CSP lacks the GTM host: ${d} ${u}`);
    const extra = script.split(" ").filter((t) => GOOGLE_TOKEN.test(t) && t !== "https://www.googletagmanager.com");
    if (extra.length) fail.push(`CSP script-src allows ${extra.join(" ")}`);
  } else if (GOOGLE_TOKEN.test(csp)) fail.push("CSP allows the GTM host where GTM is off");
  const scripts = [...html.matchAll(/<script\b([^>]*)>/g)].map((x) => x[1]!).filter((a) => !/type="application\/(?:ld\+)?json"/.test(a));
  const without = scripts.filter((a) => !nonce || !a.includes(`nonce="${nonce}"`));
  if (without.length) fail.push(`${without.length} script without the CSP nonce`);
  if (/<[a-z][^>]*\sstyle="/i.test(html)) fail.push("style attribute in the page (the CSP blocks it)");
  if (headers.get("x-frame-options") !== "DENY") fail.push(`X-Frame-Options "${headers.get("x-frame-options")}"`);
  if (headers.get("referrer-policy") !== "strict-origin-when-cross-origin") fail.push(`Referrer-Policy "${headers.get("referrer-policy")}"`);
  if (headers.get("x-content-type-options") !== "nosniff") fail.push("X-Content-Type-Options missing");
  if (!/camera=\(\)/.test(headers.get("permissions-policy") ?? "")) fail.push("Permissions-Policy missing");
  // HSTS only over https (HSTS=on); this check runs against an http SITE_URL.
  if (m.base.startsWith("http:") && headers.get("strict-transport-security")) fail.push("Strict-Transport-Security on an http origin");
  return fail;
}

const expectedHreflang = (m: Mode, e: Expect): string[] => {
  if (!m.indexable || e.status !== 200 || e.noindex || e.filtered || !e.pair || e.pairNoindex) return [];
  const en = e.locale === "en" ? e.path : e.pair;
  const nl = e.locale === "nl" ? e.path : e.pair;
  return [`en ${m.base}${en}`, `nl ${m.base}${nl}`, `x-default ${m.base}${en}`];
};

// Returns the list of failures for one fetched page; empty means it passed.
export function checkPage(m: Mode, e: Expect, status: number, headers: Headers, html: string): string[] {
  const f = copyFacts(e.locale, e.file, e.section);
  const fail: string[] = [];
  if (status !== e.status) fail.push(`status ${status}, wanted ${e.status}`);
  const lang = one(html, /<html lang="([^"]*)"/);
  if (lang !== e.locale) fail.push(`html lang "${lang}"`);
  const title = decode(one(html, /<title>([^<]*)<\/title>/) ?? "");
  if (title !== f.title) fail.push(`title "${title}", wanted "${f.title}"`);
  const desc = decode(one(html, /<meta name="description" content="([^"]*)"/) ?? "");
  if (desc !== f.description) fail.push(`description differs from copy`);
  const h1s = html.match(/<h1[\s>]/g)?.length ?? 0;
  if (h1s !== 1) fail.push(`${h1s} h1 elements`);
  const h1 = textOf(one(html, /<h1[^>]*>([\s\S]*?)<\/h1>/) ?? "");
  if (h1 !== f.h1) fail.push(`h1 "${h1}", wanted "${f.h1}"`);
  const body = textOf(one(html, /<main[^>]*>([\s\S]*?)<\/main>/) ?? "");
  if (!f.para || !body.includes(f.para)) fail.push(`main copy missing: "${f.para.slice(0, 60)}"`);
  if (/[\ue000-\ue003]/.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) fail.push("placeholder delimiter outside the page data");
  const slots = html.match(SLOT);
  if (slots) fail.push(`${slots.length} template slot in the response: ${slots[0]}`);
  fail.push(...headerProblems(m, headers, html));
  if (html.includes("[CONFIRM")) fail.push("raw [CONFIRM marker in output");
  fail.push(...textProblems(e.locale, html));

  // Robots: noindex everywhere off production; on production per page type (technical SEO section 5).
  const robots = one(html, /<meta name="robots" content="([^"]*)"/);
  const wantRobots = !m.indexable ? "noindex, nofollow" : e.status === 404 ? "noindex" : e.noindex ? "noindex, follow" : "index, follow, max-image-preview:large";
  if (robots !== wantRobots) fail.push(`robots meta "${robots}", wanted "${wantRobots}"`);
  const xrt = headers.get("x-robots-tag");
  const wantXrt = !m.indexable ? "noindex, nofollow" : wantRobots.startsWith("noindex") ? wantRobots : null;
  if (xrt !== wantXrt) fail.push(`X-Robots-Tag "${xrt}", wanted "${wantXrt}"`);

  // Canonical: absolute, self, no query (section 4); none on the 404.
  const canonicals = [...html.matchAll(/<link rel="canonical" href="([^"]*)"/g)].map((x) => x[1]);
  const wantCanonical = e.status === 200 ? m.base + e.path.split("?")[0] : undefined;
  if (canonicals.length > 1 || canonicals[0] !== wantCanonical) fail.push(`canonical ${JSON.stringify(canonicals)}, wanted "${wantCanonical}"`);

  // Language switch: to the counterpart, else the other language's home (manager ruling); lang and hreflang of the target.
  const nav = one(html, /<nav class="v2-lang"[^>]*>([\s\S]*?)<\/nav>/);
  const link = nav ? one(nav, /(<a\s[^>]*>)/) : undefined;
  const other = OTHER[e.locale];
  const wantSwitch = e.pair ?? HOME[other];
  if (!link) fail.push("language switch missing");
  else {
    if (decode(attrOf(link, "href") ?? "") !== wantSwitch) fail.push(`language switch to "${attrOf(link, "href")}", wanted "${wantSwitch}"`);
    if (attrOf(link, "lang") !== other || attrOf(link, "hreflang") !== other) fail.push(`language switch lang/hreflang "${attrOf(link, "lang")}"/"${attrOf(link, "hreflang")}"`);
    // WCAG 2.5.3: the accessible name holds the visible text, and both come from global.md (QA-m1).
    const visible = textOf(one(nav!, /<a\s[^>]*>([\s\S]*?)<\/a>/) ?? "");
    const name = decode(attrOf(link, "aria-label") ?? "");
    const fromCopy = switchName(e.locale);
    if (!visible || !name.toLowerCase().includes(visible.toLowerCase())) fail.push(`language switch accessible name "${name}" lacks its text "${visible}"`);
    else if (name !== fromCopy) fail.push(`language switch accessible name "${name}", copy says "${fromCopy}"`);
  }

  // hreflang: exactly {en, nl, x-default}, absolute, only on indexable pairs (section 3).
  const got = hreflangLinks(html);
  const want = expectedHreflang(m, e);
  if (JSON.stringify(got) !== JSON.stringify(want)) fail.push(`hreflang ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`);

  if (e.status === 200) {
    if (decode(one(html, /<meta property="og:title" content="([^"]*)"/) ?? "") !== f.title) fail.push("og:title missing or wrong");
    if (!one(html, /<meta property="og:url" content="([^"]*)"/)) fail.push("og:url missing");
    if (one(html, /<meta property="og:locale" content="([^"]*)"/) !== OG_LOCALE[e.locale]) fail.push("og:locale wrong");
    const ld = one(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    try {
      const graph = (JSON.parse(ld ?? "") as { "@graph": { "@type": string; inLanguage?: unknown }[] })["@graph"];
      const types = graph.map((n) => n["@type"]);
      for (const t of e.schema) if (!types.includes(t)) fail.push(`JSON-LD has no ${t}`);
      const page = graph.find((n) => ["WebPage", "CollectionPage", "AboutPage", "ContactPage"].includes(n["@type"]));
      if (page && page.inLanguage !== e.locale) fail.push(`JSON-LD inLanguage "${String(page.inLanguage)}"`);
    } catch {
      fail.push("JSON-LD missing or not valid JSON");
    }
  } else if (html.includes("application/ld+json")) fail.push("JSON-LD on an error page");
  return fail;
}

// Minimal XML well-formedness: declaration, balanced tags, quoted attributes, escaped text, one root.
export function xmlProblems(xml: string): string[] {
  if (!xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')) return ["no XML declaration"];
  const stack: string[] = [];
  let roots = 0;
  const re = /<\?[^?]*\?>|<!--[\s\S]*?-->|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<&]*(?:&(?:amp|lt|gt|quot|apos);[^"<&]*)*")*)\s*(\/?)>|([^<]+)|(<)/g;
  for (const m of xml.matchAll(re)) {
    if (m[6]) return [`stray "<" at ${m.index}`];
    if (m[5] !== undefined) {
      if (/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(m[5]) || m[5].includes(">")) return [`unescaped text at ${m.index}`];
      if (!stack.length && m[5].trim()) return [`text outside the root at ${m.index}`];
      continue;
    }
    if (!m[2]) continue;
    if (m[1]) {
      if (stack.pop() !== m[2]) return [`</${m[2]}> closes the wrong element at ${m.index}`];
    } else if (!m[4]) {
      if (!stack.length) roots++;
      stack.push(m[2]);
    } else if (!stack.length) roots++;
  }
  if (stack.length) return [`unclosed <${stack.at(-1)}>`];
  return roots === 1 ? [] : [`${roots} root elements`];
}

const locsOf = (xml: string) => [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => decode(m[1]!));

// One language sitemap against the pages expected from the copy (set equality, so a missing or extra URL fails).
export function checkSitemap(m: Mode, locale: Locale, xml: string, expected: Expect[]): string[] {
  const fail = xmlProblems(xml).map((p) => `sitemap-${locale}.xml not well-formed: ${p}`);
  const want = expected.filter((e) => e.locale === locale && e.status === 200 && !e.noindex && !e.filtered).map((e) => m.base + e.path);
  const got = locsOf(xml);
  const extra = got.filter((u) => !want.includes(u));
  const lost = want.filter((u) => !got.includes(u));
  if (got.length !== new Set(got).size) fail.push(`sitemap-${locale}.xml lists a URL twice`);
  if (extra.length) fail.push(`sitemap-${locale}.xml lists ${extra.length} unexpected: ${extra[0]}`);
  if (lost.length) fail.push(`sitemap-${locale}.xml misses ${lost.length}: ${lost[0]}`);
  // Alternates per URL equal the page's hreflang set.
  for (const block of xml.split("<url>").slice(1)) {
    const loc = locsOf(block)[0] ?? "";
    const e = expected.find((x) => m.base + x.path === loc && !x.filtered);
    const alts = [...block.matchAll(/<xhtml:link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map((a) => `${a[1]} ${decode(a[2]!)}`);
    if (e && JSON.stringify(alts) !== JSON.stringify(expectedHreflang(m, e))) fail.push(`sitemap-${locale}.xml alternates of ${loc} differ from hreflang`);
    if (!/<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(block)) fail.push(`sitemap-${locale}.xml: no lastmod for ${loc}`);
  }
  return fail;
}

export function checkRobotsTxt(m: Mode, status: number, body: string): string[] {
  const fail: string[] = [];
  if (status !== 200) fail.push(`robots.txt ${status}`);
  const want = m.indexable ? `User-agent: *\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${m.base}/sitemap.xml\n` : "User-agent: *\nAllow: /\n";
  if (body !== want) fail.push(`robots.txt ${JSON.stringify(body)}, wanted ${JSON.stringify(want)}`);
  if (/^Disallow: \/\s*$/m.test(body)) fail.push("robots.txt blocks the whole site");
  return fail;
}

async function get(url: string, init?: RequestInit) {
  const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20000), ...init });
  return { status: res.status, headers: res.headers, body: await res.text() };
}

// Sitemaps: an index of the two language files on production (valid XML, ETag); 404 everywhere else.
async function checkSitemaps(m: Mode, routes: Expect[]): Promise<string[]> {
  const fail: string[] = [];
  const files = ["/sitemap.xml", "/sitemap-en.xml", "/sitemap-nl.xml"];
  if (!m.indexable) {
    for (const f of files) {
      const r = await get(m.base + f);
      if (r.status !== 404) fail.push(`${f} answered ${r.status} off production, wanted 404`);
    }
    return fail;
  }
  const index = await get(m.base + "/sitemap.xml");
  if (index.status !== 200) fail.push(`sitemap.xml ${index.status}`);
  if (!index.headers.get("content-type")?.startsWith("application/xml")) fail.push(`sitemap.xml type ${index.headers.get("content-type")}`);
  if (!index.headers.get("etag")) fail.push("sitemap.xml has no ETag");
  fail.push(...xmlProblems(index.body).map((p) => `sitemap.xml not well-formed: ${p}`));
  const want = [`${m.base}/sitemap-en.xml`, `${m.base}/sitemap-nl.xml`];
  if (JSON.stringify(locsOf(index.body)) !== JSON.stringify(want)) fail.push(`sitemap.xml lists ${JSON.stringify(locsOf(index.body))}`);
  for (const locale of LOCALES) {
    const r = await get(`${m.base}/sitemap-${locale}.xml`);
    if (r.status !== 200 || !r.headers.get("content-type")?.startsWith("application/xml")) fail.push(`sitemap-${locale}.xml ${r.status} ${r.headers.get("content-type")}`);
    fail.push(...checkSitemap(m, locale, r.body, routes));
    console.log(`info | sitemap-${locale}.xml | ${locsOf(r.body).length} URLs`);
  }
  return fail;
}

// Media route: a known key answers 200 with an immutable cache and a strong ETag; unknown and malformed keys 404.
async function checkMedia(base: string, html: string): Promise<string[]> {
  const fail: string[] = [];
  const src = one(html, /(\/media\/(?:dev|prod)\/media\/[0-9a-f-]{36}\/[0-9a-f]{16}-\d+\.avif)/);
  if (!src) return ["no media URL found on the home page"];
  const ok = await fetch(base + src, { signal: AbortSignal.timeout(20000) });
  const etag = ok.headers.get("etag") ?? "";
  if (ok.status !== 200) fail.push(`media ${ok.status}`);
  if (ok.headers.get("content-type") !== "image/avif") fail.push(`media type ${ok.headers.get("content-type")}`);
  if (ok.headers.get("cache-control") !== "public, max-age=31536000, immutable") fail.push(`media cache "${ok.headers.get("cache-control")}"`);
  if (!/^"[0-9a-f]{16}-\d+"$/.test(etag)) fail.push(`media ETag "${etag}" is not strong`);
  await ok.arrayBuffer();
  const again = await fetch(base + src, { headers: { "if-none-match": etag }, signal: AbortSignal.timeout(20000) });
  if (again.status !== 304) fail.push(`If-None-Match gave ${again.status}`);
  for (const bad of [src.replace(/[0-9a-f]{16}-/, "0000000000000000-"), "/media/dev/media/not-a-key.png", "/media/..%2F..%2Fpackage.json", "/media/dev/media/00000000-0000-0000-0000-000000000000/0000000000000000-original.exe"]) {
    const r = await get(base + bad);
    if (r.status !== 404) fail.push(`${bad} answered ${r.status}, wanted 404`);
  }
  return fail;
}

// hreflang across pages: every set is reciprocal (each URL in it lists the same set) and points at a 200 page.
export function checkReciprocal(m: Mode, pages: Map<string, { status: number; set: string[] }>, expectedPairs: number): string[] {
  const fail: string[] = [];
  let carrying = 0;
  for (const [url, p] of pages) {
    if (!p.set.length) continue;
    carrying++;
    if (!p.set.includes(`en ${url}`) && !p.set.includes(`nl ${url}`)) fail.push(`${url}: hreflang set does not list the page itself`);
    for (const entry of p.set) {
      const href = entry.slice(entry.indexOf(" ") + 1);
      if (!href.startsWith(m.base + "/")) fail.push(`${url}: hreflang href ${href} is not absolute on ${m.base}`);
      const target = pages.get(href);
      if (!target || target.status !== 200) fail.push(`${url}: hreflang target ${href} is not a 200 page`);
      else if (JSON.stringify(target.set) !== JSON.stringify(p.set)) fail.push(`${url}: ${href} does not link back with the same set`);
    }
  }
  const want = m.indexable ? expectedPairs * 2 : 0;
  console.log(`info | hreflang | ${carrying} pages carry a set (${carrying / 2} pairs), expected ${want}`);
  if (carrying !== want) fail.push(`${carrying} pages carry hreflang, expected ${want}`);
  return fail;
}

function modeOf(args: string[]): Mode {
  const base = (args.find((a) => /^https?:\/\//.test(a)) ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(base)) {
    console.error("usage: tsx src/check-site.ts <base-url> [--indexable [--gtm]] [--self-test]");
    process.exit(2);
  }
  return { base, indexable: args.includes("--indexable"), gtm: args.includes("--gtm") };
}

async function main() {
  const args = process.argv.slice(2);
  const m = modeOf(args);
  if (args.includes("--self-test")) return selfTest(m);
  const routes = buildRoutes();

  // Floors: every URL of sitemap.md has a route from the copy files, per language (25 pages and posts each).
  const md = sitemapMdUrls();
  let failed = 0;
  for (const locale of LOCALES) {
    const own = routes.filter((r) => r.locale === locale && r.status === 200 && !r.filtered).map((r) => r.path);
    const lost = md[locale].filter((u) => !own.includes(u));
    const ok = lost.length === 0 && own.length === 25;
    console.log(`${ok ? "ok  " : "FAIL"} | ${locale} URL list | ${own.length} pages from the copy, ${md[locale].length} in sitemap.md${lost.length ? ` | missing ${lost.join(", ")}` : ""}`);
    failed += ok ? 0 : 1;
  }

  const seen = new Map<string, { status: number; set: string[] }>();
  let homeHtml = "";
  for (const e of routes) {
    const r = await get(m.base + e.path);
    if (e.path === "/") homeHtml = r.body;
    const fail = checkPage(m, e, r.status, r.headers, r.body);
    if (!e.filtered) seen.set(m.base + e.path, { status: r.status, set: hreflangLinks(r.body) });
    const title = decode(one(r.body, /<title>([^<]*)<\/title>/) ?? "");
    console.log(`${fail.length ? "FAIL" : "ok  "} | ${r.status} | ${e.path} | ${title}${fail.length ? " | " + fail.join("; ") : ""}`);
    failed += fail.length ? 1 : 0;
  }
  const pairs = routes.filter((e) => e.locale === "en" && expectedHreflang({ ...m, indexable: true }, e).length).length;
  const extra: [string, string[]][] = [
    ["hreflang reciprocal", checkReciprocal(m, seen, pairs)],
    ["robots.txt", await (async () => {
      const r = await get(m.base + "/robots.txt");
      return checkRobotsTxt(m, r.status, r.body);
    })()],
    ["sitemaps", await checkSitemaps(m, routes)],
    ["media route", await checkMedia(m.base, homeHtml)],
  ];
  for (const [name, fail] of extra) {
    console.log(`${fail.length ? "FAIL" : "ok  "} | ${name}${fail.length ? " | " + fail.slice(0, 5).join("; ") : ""}`);
    failed += fail.length ? 1 : 0;
  }
  const cases = LOCALES.length + routes.length + extra.length;
  console.log(`info | mode ${m.indexable ? "indexable" : "not indexable"} | ${routes.filter((r) => r.locale === "nl").length} Dutch and ${routes.filter((r) => r.locale === "en").length} English cases`);
  console.log(failed ? `RESULT FAIL | ${failed} of ${cases} cases` : `RESULT PASS | ${cases} of ${cases} cases`);
  process.exit(failed ? 1 : 0);
}

// Failure text each known-bad case must produce, so a case cannot pass by failing for another reason.
const WANT: Record<string, string> = {
  "wrong status": "status 404",
  "wrong title": "title \"Home | Bloodline\"",
  "second h1": "2 h1 elements",
  "h1 text changed": "h1 \"Old",
  "main copy removed": "main copy missing",
  "raw confirm marker": "raw [CONFIRM",
  "wire delimiter printed": "placeholder delimiter",
  "robots meta changed": "robots meta \"nofollow\"",
  "X-Robots-Tag changed": "X-Robots-Tag",
  "canonical missing": "canonical []",
  "JSON-LD broken": "JSON-LD missing",
  "description changed": "description differs",
  "nl: English title on a Dutch page": "wanted \"Merkstrategie",
  "nl: html lang en": "html lang \"en\"",
  "nl: canonical to the English page": "/services/brand-strategy/\"], wanted",
  "nl: switch to the home, not the pair": "language switch to \"/\"",
  "nl: switch without hreflang": "lang/hreflang \"en\"/\"undefined\"",
  "nl: em dash in the text": "em or en dash",
  "nl: spaced hyphen as a dash": "faux dash",
  "nl: curly quotes": "curly quote",
  "nl: formal address": "formal address",
  "nl: formal possessive in an alt": "formal address",
  "nl: x-default on the Dutch-only post": "hreflang [\"x-default",
  "nl: Dutch-only post switches to the English blog": "language switch to \"/blog/\"",
  "en: English-only post links a Dutch page": "language switch to \"/nl/blog/\"",
  "nl: hreflang dropped": "hreflang [], wanted",
  "nl: x-default missing": "hreflang [\"en ",
  "nl: relative hreflang": "\"nl /nl/diensten/merkstrategie/\"",
  "nl: hreflang on a non-indexable host": "hreflang [\"x-default",
  "robots.txt: Disallow all": "robots.txt blocks the whole site",
  "robots.txt: sitemap line flipped": "robots.txt \"",
  "sitemap: lists Thank you": "unexpected: ",
  "sitemap: a post missing": "misses 1:",
  "sitemap: not well-formed": "not well-formed",
  "sitemap: x-default on the Dutch-only post": "alternates of ",
  "hreflang not reciprocal": "does not link back",
  "hreflang counted off production": "pages carry hreflang, expected 0",
  "CSP missing": "Content-Security-Policy missing",
  "CSP allows framing": "CSP frame-ancestors",
  "CSP with unsafe-inline scripts": "CSP script-src too wide",
  "inline script without the nonce": "script without the CSP nonce",
  "GTM host where GTM is off": "CSP allows the GTM host",
  "Signals host where GTM is off": "CSP allows the GTM host",
  "GTM host missing where GTM is on": "CSP lacks the GTM host",
  "round 1 CSP: Signals collect blocked": "CSP lacks the GTM host: connect-src https://stats.g.doubleclick.net",
  "round 1 CSP: audience image blocked": "CSP lacks the GTM host: img-src https://www.google.com",
  "Google host other than Tag Manager in script-src": "CSP script-src allows https://www.google.com",
  "style attribute in the page": "style attribute",
  "X-Frame-Options missing": "X-Frame-Options",
  "HSTS on http": "Strict-Transport-Security on an http origin",
  "template slot in the page data": "template slot in the response",
  "template slot in JSON-LD": "template slot in the response",
  "template slot in visible text": "template slot",
  "slot token printed": "placeholder delimiter",
  "language switch name without its text": "lacks its text",
  "language switch name not from the copy": "copy says",
};

// Known-bad cases: each mutation of a real page or surface must make the checker fail with its own failure text.
async function selfTest(m: Mode) {
  const routes = buildRoutes();
  const pick = (p: string) => routes.find((r) => r.path === p)!;
  const load = async (e: Expect) => {
    const r = await get(m.base + e.path);
    if (checkPage(m, e, r.status, r.headers, r.body).length) {
      console.log(`ERROR | the unmodified page ${e.path} does not pass; fix that first`);
      process.exit(2);
    }
    return r;
  };
  const home = pick("/");
  const nlSvc = pick("/nl/diensten/merkstrategie/");
  const nlPost = pick("/nl/blog/verschil-seo-en-sea/");
  const enPost = pick("/blog/nearshore-vs-offshore-development/");
  const [h, s, b2, b3] = [await load(home), await load(nlSvc), await load(nlPost), await load(enPost)];
  const hdr = (base: Headers, k: string, v: string | null) => {
    const x = new Headers(base);
    if (v === null) x.delete(k);
    else x.set(k, v);
    return x;
  };
  const inMain = (html: string, add: string) => html.replace("</main>", `<p>${add}</p></main>`);
  const cspOf = h.headers.get("content-security-policy") ?? "";
  const csp = (v: string) => hdr(h.headers, "content-security-policy", v);
  // The GTM-on policy as shipped in fix round 1 (before QA2-m1): no Signals or google.com hosts.
  const ROUND1 = (v: string) =>
    v
      .replace(/connect-src [^;]*/, "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com")
      .replace(/img-src [^;]*/, "img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com");
  const enTitle = copyFacts("en", "service-brand-strategy").title;
  const xd = `<link rel="alternate" hreflang="x-default" href="${m.base}/" />`;
  const bad: [string, Expect, number, Headers, string][] = [
    ["wrong status", home, 404, h.headers, h.body],
    ["wrong title", home, 200, h.headers, h.body.replace(/<title>[^<]*/, "<title>Home | Bloodline")],
    ["second h1", home, 200, h.headers, h.body.replace("</main>", "<h1>Extra</h1></main>")],
    ["h1 text changed", home, 200, h.headers, h.body.replace(/(<h1[^>]*>)/, "$1Old ")],
    ["main copy removed", home, 200, h.headers, h.body.replace(/<main([^>]*)>[\s\S]*?<\/main>/, "<main$1><h1>One team of specialists, connected by one Bloodline.</h1></main>")],
    ["raw confirm marker", home, 200, h.headers, inMain(h.body, "[CONFIRM: x]")],
    ["wire delimiter printed", home, 200, h.headers, inMain(h.body, "\ue000x\ue001")],
    ["robots meta changed", home, 200, h.headers, h.body.replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="nofollow"')],
    ["X-Robots-Tag changed", home, 200, hdr(h.headers, "x-robots-tag", m.indexable ? "noindex" : null), h.body],
    ["canonical missing", home, 200, h.headers, h.body.replace(/<link rel="canonical"[^>]*>/, "")],
    ["JSON-LD broken", home, 200, h.headers, h.body.replace('<script type="application/ld+json">{', '<script type="application/ld+json">{,')],
    ["description changed", home, 200, h.headers, h.body.replace(/<meta name="description" content="/, '<meta name="description" content="X')],
    // Dutch known-bads.
    ["nl: English title on a Dutch page", nlSvc, 200, s.headers, s.body.replace(/<title>[^<]*/, `<title>${enTitle}`)],
    ["nl: html lang en", nlSvc, 200, s.headers, s.body.replace('<html lang="nl"', '<html lang="en"')],
    ["nl: canonical to the English page", nlSvc, 200, s.headers, s.body.replace(/(<link rel="canonical" href=")[^"]*/, `$1${m.base}/services/brand-strategy/`)],
    ["nl: switch to the home, not the pair", nlSvc, 200, s.headers, s.body.replace('href="/services/brand-strategy/" lang="en"', 'href="/" lang="en"')],
    ["nl: switch without hreflang", nlSvc, 200, s.headers, s.body.replace(/(<nav class="v2-lang"[\s\S]*?) hrefLang="en"/i, "$1")],
    ["nl: em dash in the text", nlSvc, 200, s.headers, inMain(s.body, "groei \u2014 merk")],
    ["nl: spaced hyphen as a dash", nlSvc, 200, s.headers, inMain(s.body, "groei - merk")],
    ["nl: curly quotes", nlSvc, 200, s.headers, inMain(s.body, "\u201cmerk\u201d")],
    ["nl: formal address", nlSvc, 200, s.headers, inMain(s.body, "Wij nemen contact met u op.")],
    ["nl: formal possessive in an alt", nlSvc, 200, s.headers, s.body.replace("</main>", '<img alt="Uw merk" src="/x.png"></main>')],
    ["nl: x-default on the Dutch-only post", nlPost, 200, b2.headers, b2.body.replace("</title>", `</title>${xd}`)],
    ["nl: Dutch-only post switches to the English blog", nlPost, 200, b2.headers, b2.body.replace('href="/" lang="en"', 'href="/blog/" lang="en"')],
    ["en: English-only post links a Dutch page", enPost, 200, b3.headers, b3.body.replace('href="/nl/" lang="nl"', 'href="/nl/blog/" lang="nl"')],
    // Headers, slots and the language switch name (fix round 1).
    ["CSP missing", home, 200, hdr(h.headers, "content-security-policy", null), h.body],
    ["CSP allows framing", home, 200, hdr(h.headers, "content-security-policy", (h.headers.get("content-security-policy") ?? "").replace("frame-ancestors 'none'", "frame-ancestors *")), h.body],
    ["CSP with unsafe-inline scripts", home, 200, hdr(h.headers, "content-security-policy", (h.headers.get("content-security-policy") ?? "").replace("script-src 'self'", "script-src 'self' 'unsafe-inline'")), h.body],
    ["inline script without the nonce", home, 200, h.headers, h.body.replace("</head>", "<script>void 0</script></head>")],
    ...(gtmOn(m)
      ? ([
          ["GTM host missing where GTM is on", home, 200, csp(cspOf.replace(/ https:\/\/[^ ;]*(?:googletagmanager|google-analytics)[^ ;]*/g, "")), h.body],
          ["round 1 CSP: Signals collect blocked", home, 200, csp(ROUND1(cspOf)), h.body],
          ["round 1 CSP: audience image blocked", home, 200, csp(ROUND1(cspOf)), h.body],
          ["Google host other than Tag Manager in script-src", home, 200, csp(cspOf.replace("script-src 'self'", "script-src 'self' https://www.google.com")), h.body],
        ] as [string, Expect, number, Headers, string][])
      : ([
          ["GTM host where GTM is off", home, 200, csp(cspOf.replace("script-src 'self'", "script-src 'self' https://www.googletagmanager.com")), h.body],
          ["Signals host where GTM is off", home, 200, csp(cspOf.replace("img-src 'self' data:", "img-src 'self' data: https://*.g.doubleclick.net")), h.body],
        ] as [string, Expect, number, Headers, string][])),
    ["style attribute in the page", home, 200, h.headers, h.body.replace(/<h2 class="v2-h2/, '<h2 style="margin-top:0" class="v2-h2')],
    ["X-Frame-Options missing", home, 200, hdr(h.headers, "x-frame-options", null), h.body],
    ["HSTS on http", home, 200, hdr(h.headers, "strict-transport-security", "max-age=31536000"), h.body],
    ["template slot in the page data", home, 200, h.headers, h.body.replace('<script type="application/json" id="__DATA__">{', '<script type="application/json" id="__DATA__">{"x":"Meet the {label name} team",')],
    ["template slot in JSON-LD", home, 200, h.headers, h.body.replace('<script type="application/ld+json">{', '<script type="application/ld+json">{"name":"{client name}",')],
    ["template slot in visible text", home, 200, h.headers, inMain(h.body, "Meet the {Label} team")],
    ["slot token printed", home, 200, h.headers, inMain(h.body, "Meet the \ue002a98749e4\ue003 team")],
    ["language switch name without its text", home, 200, h.headers, h.body.replace('aria-label="NL, Nederlands"', 'aria-label="Nederlands"')],
    ["language switch name not from the copy", nlSvc, 200, s.headers, s.body.replace('aria-label="EN, English"', 'aria-label="EN English"')],
  ];
  if (m.indexable) {
    const set = hreflangLinks(s.body);
    if (set.length !== 3) {
      console.log("ERROR | the Dutch service page carries no hreflang set in indexable mode");
      process.exit(2);
    }
    bad.push(
      ["nl: hreflang dropped", nlSvc, 200, s.headers, s.body.replace(/<link rel="alternate" hreflang[^>]*>/g, "")],
      ["nl: x-default missing", nlSvc, 200, s.headers, s.body.replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, "")],
      ["nl: relative hreflang", nlSvc, 200, s.headers, s.body.replace(`hreflang="nl" href="${m.base}`, 'hreflang="nl" href="')],
    );
  } else {
    bad.push(["nl: hreflang on a non-indexable host", nlSvc, 200, s.headers, s.body.replace("</title>", `</title>${xd}`)]);
  }

  let missed = 0;
  const verdict = (name: string, fail: string[]) => {
    const want = WANT[name];
    const hit = want !== undefined && fail.find((f) => f.includes(want));
    console.log(`${hit ? "caught" : "MISSED"} | ${name} | ${hit || (fail[0] ?? "no failure")}`);
    missed += hit ? 0 : 1;
  };
  for (const [name, e, status, headers, body] of bad) verdict(name, checkPage(m, e, status, headers, body));

  // Surfaces: robots.txt, sitemaps and reciprocity.
  const surface: [string, string[]][] = [];
  const robots = await get(m.base + "/robots.txt");
  surface.push(["robots.txt: Disallow all", checkRobotsTxt(m, robots.status, robots.body.replace(/Allow: \/|Disallow: \/admin\//, "Disallow: /"))]);
  surface.push(["robots.txt: sitemap line flipped", checkRobotsTxt(m, robots.status, m.indexable ? robots.body.replace(/\nSitemap:.*\n/, "\n") : `${robots.body}Sitemap: ${m.base}/sitemap.xml\n`)]);
  if (m.indexable) {
    const nl = (await get(m.base + "/sitemap-nl.xml")).body;
    if (checkSitemap(m, "nl", nl, routes).length) {
      console.log("ERROR | the real Dutch sitemap does not pass; fix that first");
      process.exit(2);
    }
    const url = (p: string) => `  <url>\n    <loc>${m.base}${p}</loc>\n    <lastmod>2026-12-18</lastmod>\n  </url>\n`;
    surface.push(["sitemap: lists Thank you", checkSitemap(m, "nl", nl.replace("</urlset>", `${url("/nl/bedankt/")}</urlset>`), routes)]);
    surface.push(["sitemap: a post missing", checkSitemap(m, "nl", nl.replace(/  <url>\n    <loc>[^<]*verschil-seo-en-sea\/<\/loc>[\s\S]*?<\/url>\n/, ""), routes)]);
    surface.push(["sitemap: not well-formed", checkSitemap(m, "nl", nl.replace("</urlset>", "<url><loc>a & b</loc></url></urlset>"), routes)]);
    surface.push(["sitemap: x-default on the Dutch-only post", checkSitemap(m, "nl", nl.replace(/(verschil-seo-en-sea\/<\/loc>\n\s*<lastmod>[^<]*<\/lastmod>)/, `$1\n    <xhtml:link rel="alternate" hreflang="x-default" href="${m.base}/" />`), routes)]);
    const pages = new Map<string, { status: number; set: string[] }>([
      [`${m.base}/nl/diensten/merkstrategie/`, { status: 200, set: hreflangLinks(s.body) }],
      [`${m.base}/services/brand-strategy/`, { status: 200, set: [] }],
    ]);
    surface.push(["hreflang not reciprocal", checkReciprocal(m, pages, 1)]);
  } else {
    const set = [`en ${m.base}/`, `nl ${m.base}/nl/`, `x-default ${m.base}/`];
    const pages = new Map([`${m.base}/`, `${m.base}/nl/`].map((u) => [u, { status: 200, set }]));
    surface.push(["hreflang counted off production", checkReciprocal(m, pages, 23)]);
  }
  for (const [name, fail] of surface) verdict(name, fail);

  const total = bad.length + surface.length;
  const DECLARED = (m.indexable ? 49 : 43) + (gtmOn(m) ? 3 : 1);
  if (total !== DECLARED) {
    console.log(`ERROR | ran ${total} known-bad cases, declared ${DECLARED}`);
    process.exit(2);
  }
  console.log(missed ? `SELF-TEST FAIL | ${missed} of ${DECLARED} known-bad cases passed` : `SELF-TEST PASS | ${DECLARED} of ${DECLARED} known-bad cases caught`);
  process.exit(missed ? 1 : 0);
}

void main();
