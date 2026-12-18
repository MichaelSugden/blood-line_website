// Route, head and media checks against a running site, with expectations read from the copy files.
// Usage: tsx src/check-site.ts <base-url> [--self-test]
// The base URL must equal SITE_URL on the server, so canonical URLs can be compared.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const COPY_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs/copy/en");

type Expect = { path: string; file: string; section?: number; status: number; schema: string[]; robots?: string };

// Every English URL in sitemap.md lines 28 to 60, plus filter, pager and 404 cases.
const ROUTES: Expect[] = [
  { path: "/", file: "home", status: 200, schema: ["Organization", "WebSite", "WebPage"] },
  { path: "/services/", file: "services", status: 200, schema: ["CollectionPage", "BreadcrumbList"] },
  ...["brand-strategy", "performance-marketing", "content-production", "technology-data-conversion", "offshore-development", "marketing-consultancy"].map(
    (s): Expect => ({ path: `/services/${s}/`, file: `service-${s}`, status: 200, schema: ["Service", "BreadcrumbList"] }),
  ),
  { path: "/about-us/", file: "about", status: 200, schema: ["AboutPage", "BreadcrumbList"] },
  { path: "/about-us/meet-the-team/", file: "team", status: 200, schema: ["WebPage", "BreadcrumbList"] },
  { path: "/about-us/meet-the-team/?label=aspen-digital", file: "team", status: 200, schema: ["WebPage"] },
  { path: "/case-studies/", file: "case-studies", status: 200, schema: ["CollectionPage", "BreadcrumbList"] },
  { path: "/case-studies/?service=performance-marketing", file: "case-studies", status: 200, schema: ["CollectionPage"] },
  ...[
    ["viatu-ux-researcher-and-designer", "viatu"],
    ["admyt-product-design-management-consultant", "admyt"],
    ["woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization", "woonenzo"],
    ["foravida", "foravida"],
    ["nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy", "nibc"],
    ["jack-links-case-study", "jack-links"],
    ["indeed-case-study", "indeed"],
  ].map(([slug, file]): Expect => ({ path: `/case-study/${slug}/`, file: `case-${file}`, status: 200, schema: ["Article", "BreadcrumbList"] })),
  { path: "/blog/", file: "blog", status: 200, schema: ["CollectionPage", "BreadcrumbList"] },
  { path: "/blog/website-migration-seo-checklist/", file: "blog-b1", status: 200, schema: ["BlogPosting", "BreadcrumbList"] },
  { path: "/blog/nearshore-vs-offshore-development/", file: "blog-b3", status: 200, schema: ["BlogPosting", "BreadcrumbList"] },
  { path: "/contact/", file: "contact", status: 200, schema: ["ContactPage", "BreadcrumbList"] },
  { path: "/contact/?service=brand-strategy", file: "contact", status: 200, schema: ["ContactPage"] },
  { path: "/thank-you/", file: "thank-you", status: 200, schema: ["WebPage"] },
  { path: "/privacy-policy/", file: "legal", section: 0, status: 200, schema: ["WebPage", "BreadcrumbList"] },
  { path: "/terms-of-service/", file: "legal", section: 1, status: 200, schema: ["WebPage", "BreadcrumbList"] },
  { path: "/this-page-does-not-exist/", file: "404", status: 404, schema: [] },
  { path: "/case-study/no-such-case/", file: "404", status: 404, schema: [] },
  { path: "/services/no-such-service/", file: "404", status: 404, schema: [] },
  { path: "/blog/?page=2", file: "404", status: 404, schema: [] },
];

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

type CopyFacts = { title: string; description: string; h1: string; para: string };

// Title, description, H1 and the first rendered paragraph from a copy file (one section of legal.md per page).
export function copyFacts(file: string, section = 0): CopyFacts {
  const all = readFileSync(path.join(COPY_DIR, `${file}.md`), "utf8").split("\n");
  const starts = all.flatMap((l, i) => (l.startsWith("- Title: `") ? [i] : []));
  const lines = all.slice(starts[section], starts[section + 1] ?? all.length);
  const field = (re: RegExp) => lines.map((l) => l.match(re)?.[1]).find(Boolean) ?? "";
  const h1i = lines.findIndex((l) => l.includes("(h1)"));
  const para =
    lines
      .slice(h1i + 1)
      .filter((l) => / \(p\): /.test(l) && !/Last updated|Excerpt|\{/.test(l))
      .map((l) => l.slice(l.indexOf("(p): ") + 5))[0] ?? "";
  return { title: norm(field(/^- Title: `([^`]+)`/)), description: norm(field(/^- Meta description: `([^`]+)`/)), h1: norm((lines[h1i] ?? "").slice((lines[h1i] ?? "").indexOf("): ") + 3)), para: norm(para) };
}

const one = (html: string, re: RegExp) => html.match(re)?.[1];

// Returns the list of failures for one fetched page; empty means it passed.
export function checkPage(base: string, e: Expect, status: number, headers: Headers, html: string): string[] {
  const f = copyFacts(e.file, e.section);
  const fail: string[] = [];
  if (status !== e.status) fail.push(`status ${status}, wanted ${e.status}`);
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
  if (html.includes("[CONFIRM")) fail.push("raw [CONFIRM marker in output");
  if (/[\uE000\uE001]/.test(html.replace(/<script[\s\S]*?<\/script>/g, ""))) fail.push("placeholder delimiter outside the page data");
  const robots = one(html, /<meta name="robots" content="([^"]*)"/);
  if (robots !== (e.robots ?? "noindex, nofollow")) fail.push(`robots meta "${robots}"`);
  if (headers.get("x-robots-tag") !== "noindex, nofollow") fail.push(`X-Robots-Tag "${headers.get("x-robots-tag")}"`);
  const canonical = one(html, /<link rel="canonical" href="([^"]*)"/);
  const wantCanonical = e.status === 200 ? base + e.path.split("?")[0] : undefined;
  if (canonical !== wantCanonical) fail.push(`canonical "${canonical}", wanted "${wantCanonical}"`);
  if (e.status === 200) {
    if (decode(one(html, /<meta property="og:title" content="([^"]*)"/) ?? "") !== f.title) fail.push("og:title missing or wrong");
    if (!one(html, /<meta property="og:url" content="([^"]*)"/)) fail.push("og:url missing");
    const ld = one(html, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    try {
      const graph = (JSON.parse(ld ?? "") as { "@graph": { "@type": string }[] })["@graph"];
      const types = graph.map((n) => n["@type"]);
      for (const t of e.schema) if (!types.includes(t)) fail.push(`JSON-LD has no ${t}`);
    } catch {
      fail.push("JSON-LD missing or not valid JSON");
    }
  } else if (html.includes("application/ld+json")) fail.push("JSON-LD on an error page");
  return fail;
}

async function get(url: string, init?: RequestInit) {
  const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(20000), ...init });
  return { status: res.status, headers: res.headers, body: await res.text() };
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

async function main() {
  const base = (process.argv.slice(2).find((a) => /^https?:\/\//.test(a)) ?? "").replace(/\/$/, "");
  if (!/^https?:\/\//.test(base)) {
    console.error("usage: tsx src/check-site.ts <base-url> [--self-test]");
    process.exit(2);
  }
  if (process.argv.includes("--self-test")) return selfTest(base);
  let failed = 0;
  let homeHtml = "";
  for (const e of ROUTES) {
    const r = await get(base + e.path);
    if (e.path === "/") homeHtml = r.body;
    const fail = checkPage(base, e, r.status, r.headers, r.body);
    const title = decode(one(r.body, /<title>([^<]*)<\/title>/) ?? "");
    console.log(`${fail.length ? "FAIL" : "ok  "} | ${r.status} | ${e.path} | ${title}${fail.length ? " | " + fail.join("; ") : ""}`);
    failed += fail.length ? 1 : 0;
  }
  const media = await checkMedia(base, homeHtml);
  console.log(`${media.length ? "FAIL" : "ok  "} | media route${media.length ? " | " + media.join("; ") : ""}`);
  failed += media.length ? 1 : 0;
  const cases = ROUTES.length + 1;
  console.log(failed ? `RESULT FAIL | ${failed} of ${cases} cases` : `RESULT PASS | ${cases} of ${cases} cases`);
  process.exit(failed ? 1 : 0);
}

// Known-bad cases: each mutation of a real page must make the checker fail.
async function selfTest(base: string) {
  const home = ROUTES[0]!;
  const r = await get(base + "/");
  if (checkPage(base, home, r.status, r.headers, r.body).length) {
    console.log("ERROR | the unmodified home page does not pass; fix that first");
    process.exit(2);
  }
  const h = (k: string, v: string | null) => {
    const x = new Headers(r.headers);
    if (v === null) x.delete(k);
    else x.set(k, v);
    return x;
  };
  const bad: [string, number, Headers, string][] = [
    ["wrong status", 404, r.headers, r.body],
    ["wrong title", 200, r.headers, r.body.replace(/<title>[^<]*/, "<title>Home | Bloodline")],
    ["second h1", 200, r.headers, r.body.replace("</main>", "<h1>Extra</h1></main>")],
    ["h1 text changed", 200, r.headers, r.body.replace(/(<h1[^>]*>)/, "$1Old ")],
    ["main copy removed", 200, r.headers, r.body.replace(/<main([^>]*)>[\s\S]*?<\/main>/, "<main$1><h1>One team of specialists, connected by one Bloodline.</h1></main>")],
    ["raw confirm marker", 200, r.headers, r.body.replace("</main>", "[CONFIRM: x]</main>")],
    ["wire delimiter printed", 200, r.headers, r.body.replace("</main>", "\uE000x\uE001</main>")],
    ["robots index", 200, r.headers, r.body.replace(/<meta name="robots" content="[^"]*"/, '<meta name="robots" content="index, follow"')],
    ["no X-Robots-Tag", 200, h("x-robots-tag", null), r.body],
    ["canonical missing", 200, r.headers, r.body.replace(/<link rel="canonical"[^>]*>/, "")],
    ["JSON-LD broken", 200, r.headers, r.body.replace('<script type="application/ld+json">{', '<script type="application/ld+json">{,')],
    ["description changed", 200, r.headers, r.body.replace(/<meta name="description" content="/, '<meta name="description" content="X')],
  ];
  let missed = 0;
  for (const [name, status, headers, body] of bad) {
    const fail = checkPage(base, home, status, headers, body);
    console.log(`${fail.length ? "caught" : "MISSED"} | ${name}${fail.length ? " | " + fail[0] : ""}`);
    missed += fail.length ? 0 : 1;
  }
  const DECLARED = 12;
  if (bad.length !== DECLARED) {
    console.log(`ERROR | ran ${bad.length} known-bad cases, declared ${DECLARED}`);
    process.exit(2);
  }
  console.log(missed ? `SELF-TEST FAIL | ${missed} of ${DECLARED} known-bad cases passed` : `SELF-TEST PASS | ${DECLARED} of ${DECLARED} known-bad cases caught`);
  process.exit(missed ? 1 : 0);
}

void main();
