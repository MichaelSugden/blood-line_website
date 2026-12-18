// Known-bad inputs for every launch rule, plus must-pass inputs, fed to the same judges the check uses.
import { type Fetched, type Issue, type Item, judgeData, judgeUrl, type LaunchData, type LaunchEnv, noteLikeAlt, RULES, type Rule } from "./judge";
import { REQUIRED_FIELDS } from "./required";

const DECLARED = 85;
const DOC = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const tr = (locale: "en" | "nl", fields: Record<string, unknown>, media: string[] = []) => ({ locale, published: true, fields, media });
const both = (f: (l: string) => Record<string, unknown>, media: (l: string) => string[] = () => []) => [tr("en", f("en"), media("en")), tr("nl", f("nl"), media("nl"))];

// A small launch-ready site: every type, every image with alt text, every rule satisfied.
function cleanData(): LaunchData {
  const items: Item[] = [
    { type: "labels", id: "l1", name: "aspen-digital", status: "published", fields: { name: "Aspen Digital" }, translations: both((l) => ({ tagline: `Tagline ${l}` })), media: ["m-dark"], covers: { "label logo": "m-logo" } },
    { type: "locations", id: "loc1", name: "Amsterdam", status: "published", fields: {}, translations: both((l) => ({ city: `Amsterdam ${l}` })), media: [], covers: {} },
    { type: "services", id: "s1", name: "seo", status: "published", fields: { key: "seo" }, translations: both((l) => ({ name: `SEO ${l}`, intro: DOC("Intro") }), () => ["m-og"]), media: [], covers: {} },
    { type: "team_members", id: "t1", name: "Anna", status: "published", fields: { first_name: "Anna" }, translations: both(() => ({ role: "Lead" })), media: [], covers: { "team photo": "m-photo" }, cleared: true },
    { type: "case_studies", id: "c1", name: "nibc", status: "published", fields: { client_name: "NIBC" }, translations: both((l) => ({ title: `NIBC ${l}`, challenge: DOC("Text") })), media: ["m-card"], covers: { "case study hero image": "m-hero" } },
    { type: "posts", id: "p1", name: "checklist", status: "published", fields: {}, translations: both((l) => ({ title: `Post ${l}`, body: DOC("Body") })), media: [], covers: { "post cover image": "m-cover" }, authorId: "t1" },
    { type: "client_logos", id: "g1", name: "SPAR", status: "published", fields: { name: "SPAR" }, translations: [], media: [], covers: { "client logo": "m-spar" }, cleared: true, showOnHome: true },
  ];
  // Every field the publish rules require, filled; the values above win.
  for (const it of items) {
    const r = REQUIRED_FIELDS[it.type];
    if (!r) continue;
    for (const k of r.parent) it.fields[k] ??= `${k} value`;
    for (const t of it.translations) {
      for (const k of r.tr) t.fields[k] ??= `${k} ${t.locale}`;
      for (const k of r.rich) t.fields[k] ??= DOC(`${k} ${t.locale}`);
      for (const k of r.lists) t.fields[k] ??= [{ title: "Step", text: DOC("Step text") }];
    }
  }
  const keys = ["home", "services", "about", "team", "case_studies", "blog", "contact", "thank_you", "privacy", "terms", "not_found"];
  const fixedPages = keys.flatMap((key) =>
    (["en", "nl"] as const).map((locale) => ({
      key,
      locale,
      fields: { metaTitle: `${key} ${locale}`, metaDescription: "Description" },
      og: null,
      body: key === "privacy" || key === "terms" ? DOC("Legal text") : null,
    })),
  );
  const alt = (en: string, nl: string) => ({ alt: { en, nl }, caption: { en: null, nl: null } });
  const media = {
    "m-logo": { file: "aspen.svg", decorative: false, ...alt("Aspen Digital", "Aspen Digital") },
    "m-dark": { file: "aspen-dark.svg", decorative: false, ...alt("Aspen Digital", "Aspen Digital") },
    "m-og": { file: "seo-share.jpg", decorative: false, ...alt("A search results page", "Een pagina met zoekresultaten") },
    "m-photo": { file: "anna.jpg", decorative: false, ...alt("Anna, Lead", "Anna, Lead") },
    "m-card": { file: "nibc-card.jpg", decorative: false, ...alt("Line chart of organic traffic", "Lijngrafiek van organisch verkeer") },
    "m-hero": { file: "nibc-hero.jpg", decorative: false, ...alt("NIBC office", "Kantoor van NIBC") },
    "m-cover": { file: "cover.jpg", decorative: false, ...alt("A laptop on a desk", "Een laptop op een bureau") },
    "m-spar": { file: "spar.svg", decorative: false, ...alt("SPAR", "SPAR") },
    "m-share": { file: "share.jpg", decorative: false, ...alt("Bloodline logo on dark red", "Bloodline-logo op donkerrood") },
    "m-city": { file: "amsterdam.jpg", decorative: false, ...alt("Canal houses in Amsterdam at sunset", "Grachtenpanden in Amsterdam bij zonsondergang") },
    "m-deco": { file: "lines.svg", decorative: true, alt: {}, caption: {} },
  };
  return {
    items,
    fixedPages,
    fixedPageKeys: keys,
    settings: { fields: { organizationName: "Bloodline", publicEmail: "info@example.test" }, openingHours: { en: "Mon to Fri", nl: "Ma t/m vr" }, contactRecipients: ["office@example.test"], defaultOg: "m-share" },
    media,
    fixedMedia: [{ key: "home.family.europe", file: "amsterdam.jpg", mediaId: "m-city" }],
    catalog: { en: { home: { "1.heading": { text: "One team" } } }, nl: { home: { "1.heading": { text: "Een team" } } } },
    requiredLocales: { labels: ["en", "nl"], locations: ["en", "nl"], services: ["en", "nl"], team_members: ["en", "nl"], case_studies: ["en", "nl"], posts: [] },
    requiredFields: REQUIRED_FIELDS,
  };
}

const cleanEnv = (): LaunchEnv => ({
  APP_SECRET: "a".repeat(64),
  SITE_URL: "https://example.test",
  RESEND_API_KEY: "test-value",
  MAIL_FROM: "no-reply@example.test",
  CONTACT_TO: "office@example.test",
  SITE_INDEXABLE: "true",
  GTM_ID: "GTM-TEST000",
});

const page = (title: string): Fetched => ({
  status: 200,
  headers: { "content-type": "text/html", "strict-transport-security": "max-age=31536000" },
  body: `<html><head><meta name="robots" content="index, follow"><title>${title}</title><script>gtag('consent','default',{})</script></head></html>`,
});
function cleanHttp(): Record<string, Fetched> {
  const xml = (body: string): Fetched => ({ status: 200, headers: { "content-type": "application/xml" }, body });
  return {
    "/": page("Home"),
    "/nl/": page("Home NL"),
    "/about/": page("About"),
    "/nl/over-ons/": page("Over ons"),
    "/robots.txt": { status: 200, headers: {}, body: "User-agent: *\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: https://example.test/sitemap.xml\n" },
    "/sitemap.xml": xml(`<sitemapindex><sitemap><loc>https://example.test/sitemap-en.xml</loc></sitemap><sitemap><loc>https://example.test/sitemap-nl.xml</loc></sitemap></sitemapindex>`),
    "/sitemap-en.xml": xml(`<urlset><url><loc>https://example.test/</loc></url><url><loc>https://example.test/about/</loc></url></urlset>`),
    "/sitemap-nl.xml": xml(`<urlset><url><loc>https://example.test/nl/</loc></url><url><loc>https://example.test/nl/over-ons/</loc></url></urlset>`),
  };
}

type Expect = Partial<Record<Rule, number>>;
type DataCase = { name: string; plant: (d: LaunchData, e: LaunchEnv) => void; expect: Expect };
type UrlCase = { name: string; plant: (h: Record<string, Fetched>, e: LaunchEnv) => void; production: boolean; expect: Expect };

const item = (d: LaunchData, id: string) => d.items.find((i) => i.id === id)!;
const media = (d: LaunchData, id: string) => d.media[id]!;
const altCase = (alt: string): DataCase => ({ name: `note-like alt "${alt}"`, plant: (d) => void (media(d, "m-cover").alt.en = alt), expect: { "alt-note": 1 } });

const DATA_CASES: DataCase[] = [
  { name: "clean site passes", plant: () => {}, expect: {} },
  { name: "confirm in a published translation", plant: (d) => void (item(d, "s1").translations[1]!.fields.name = "SEO [CONFIRM: naam]"), expect: { confirm: 1 } },
  { name: "confirm in a parent field", plant: (d) => void (item(d, "c1").fields.client_name = "[CONFIRM: client]"), expect: { confirm: 1 } },
  { name: "confirm inside rich text", plant: (d) => void (item(d, "p1").translations[0]!.fields.body = DOC("Grew [CONFIRM: 40%]")), expect: { confirm: 1 } },
  { name: "confirm in a fixed page body", plant: (d) => void (d.fixedPages.find((p) => p.key === "terms" && p.locale === "nl")!.body = DOC("Tekst [CONFIRM: datum]")), expect: { confirm: 1 } },
  { name: "confirm in opening hours (nl)", plant: (d) => void (d.settings!.openingHours.nl = "[CONFIRM: tijden]"), expect: { confirm: 1 } },
  { name: "confirm in a shown image caption", plant: (d) => void (media(d, "m-card").caption.en = "[CONFIRM: caption]"), expect: { confirm: 1 } },
  { name: "confirm in alt text", plant: (d) => void (media(d, "m-hero").alt.nl = "[CONFIRM: alt]"), expect: { confirm: 1 } },
  { name: "confirm in fixed copy, no fallback", plant: (d) => void (d.catalog.en.home!["2.line"] = { text: "Since [CONFIRM: 2010]" }), expect: { confirm: 1 } },
  { name: "confirm in fixed copy, with fallback", plant: (d) => void (d.catalog.nl.home!["2.line"] = { text: "Sinds [CONFIRM: 2010]", ifNotConfirmed: "Al jaren" }), expect: { confirm: 1 } },
  { name: "must pass: confirm in a draft item", plant: (d) => { const s = item(d, "s1"); s.status = "draft"; s.fields.key = "[CONFIRM: x]"; }, expect: {} },
  { name: "must pass: confirm in an unpublished translation of a draft", plant: (d) => { const s = item(d, "l1"); s.status = "draft"; s.translations[1]!.published = false; s.translations[1]!.fields.tagline = "[CONFIRM: x]"; }, expect: {} },
  { name: "shown image with no Dutch alt", plant: (d) => void delete media(d, "m-card").alt.nl, expect: { "alt-missing": 1 } },
  { name: "shown image with blank alt", plant: (d) => void (media(d, "m-og").alt.en = "   "), expect: { "alt-missing": 1 } },
  { name: "default share image without alt", plant: (d) => void (media(d, "m-share").alt = {}), expect: { "alt-missing": 2 } },
  { name: "fixed image without alt", plant: (d) => void delete media(d, "m-city").alt.en, expect: { "alt-missing": 1 } },
  { name: "shown image whose media row is gone", plant: (d) => void delete d.media["m-dark"], expect: { "alt-missing": 2 } },
  { name: "must pass: decorative image without alt", plant: (d) => void item(d, "c1").media.push("m-deco"), expect: {} },
  { name: "image of a hidden team member is not checked for alt", plant: (d) => { item(d, "t1").status = "draft"; media(d, "m-photo").alt = {}; }, expect: { "draft-reference": 3 } },
  altCase("TODO"),
  altCase("Photo to come"),
  altCase("description of the cover image, once a cover is chosen"),
  altCase("IMG_1234"),
  altCase("hero-image.jpg"),
  altCase("Alt: team photo"),
  altCase("placeholder"),
  altCase("image"),
  altCase("Adobe-Stock-1024x683"),
  { name: "post without cover", plant: (d) => void (item(d, "p1").covers["post cover image"] = null), expect: { "cover-missing": 1 } },
  { name: "case study without hero", plant: (d) => void (item(d, "c1").covers["case study hero image"] = null), expect: { "cover-missing": 1 } },
  { name: "visible team member without photo", plant: (d) => void (item(d, "t1").covers["team photo"] = null), expect: { "cover-missing": 1 } },
  { name: "label without logo", plant: (d) => void (item(d, "l1").covers["label logo"] = null), expect: { "cover-missing": 1 } },
  { name: "fixed image missing from the media library", plant: (d) => void (d.fixedMedia[0]!.mediaId = null), expect: { "cover-missing": 1 } },
  { name: "published service with Dutch unpublished", plant: (d) => void (item(d, "s1").translations[1]!.published = false), expect: { "locale-missing": 1 } },
  { name: "must pass: published post in English only", plant: (d) => void item(d, "p1").translations.pop(), expect: {} },
  { name: "must pass: published post in Dutch only", plant: (d) => void item(d, "p1").translations.shift(), expect: {} },
  { name: "published post with no language published", plant: (d) => void item(d, "p1").translations.forEach((t) => (t.published = false)), expect: { "locale-missing": 1 } },
  { name: "published post with an empty English title", plant: (d) => void (item(d, "p1").translations[0]!.fields.title = "  "), expect: { "field-missing": 1 } },
  { name: "published English-only post with an empty excerpt", plant: (d) => { const p = item(d, "p1"); p.translations.pop(); p.translations[0]!.fields.excerpt = null; }, expect: { "field-missing": 1 } },
  { name: "published post with a Dutch body without text", plant: (d) => void (item(d, "p1").translations[1]!.fields.body = DOC(" ")), expect: { "field-missing": 1 } },
  { name: "must pass: empty title in an unpublished Dutch post translation", plant: (d) => { const t = item(d, "p1").translations[1]!; t.published = false; t.fields.title = ""; }, expect: {} },
  { name: "published service with a process step without text", plant: (d) => void (item(d, "s1").translations[0]!.fields.process_steps = [{ title: "Step", text: "" }]), expect: { "field-missing": 1 } },
  { name: "published location with an empty country code", plant: (d) => void (item(d, "loc1").fields.country_code = ""), expect: { "field-missing": 1 } },
  { name: "fixed page missing its Dutch row", plant: (d) => void (d.fixedPages = d.fixedPages.filter((p) => !(p.key === "contact" && p.locale === "nl"))), expect: { "locale-missing": 1 } },
  { name: "privacy text missing in Dutch", plant: (d) => void (d.fixedPages.find((p) => p.key === "privacy" && p.locale === "nl")!.body = null), expect: { "legal-missing": 1 } },
  { name: "terms body with only blank text", plant: (d) => void (d.fixedPages.find((p) => p.key === "terms" && p.locale === "en")!.body = DOC("   ")), expect: { "legal-missing": 1 } },
  { name: "must pass: no recipients in settings, CONTACT_TO set (fallback)", plant: (d) => void (d.settings!.contactRecipients = []), expect: {} },
  { name: "must pass: CONTACT_TO empty, recipients in settings", plant: (_d, e) => void (e.CONTACT_TO = " , "), expect: {} },
  { name: "no recipients in settings and CONTACT_TO empty: one issue", plant: (d, e) => { d.settings!.contactRecipients = [" "]; e.CONTACT_TO = ""; }, expect: { contact: 1 } },
  { name: "no settings row and CONTACT_TO empty", plant: (d, e) => { d.settings = null; delete e.CONTACT_TO; }, expect: { "share-image": 1, contact: 1 } },
  { name: "no mail provider", plant: (_d, e) => void delete e.RESEND_API_KEY, expect: { mail: 1 } },
  { name: "no MAIL_FROM", plant: (_d, e) => void (e.MAIL_FROM = ""), expect: { mail: 1 } },
  { name: "APP_SECRET missing", plant: (_d, e) => void delete e.APP_SECRET, expect: { secret: 1 } },
  { name: "APP_SECRET 31 characters", plant: (_d, e) => void (e.APP_SECRET = "b".repeat(31)), expect: { secret: 1 } },
  { name: "SITE_URL http", plant: (_d, e) => void (e.SITE_URL = "http://example.test"), expect: { "site-url": 1 } },
  { name: "SITE_URL unset", plant: (_d, e) => void delete e.SITE_URL, expect: { "site-url": 1 } },
  { name: "SITE_URL with a trailing slash", plant: (_d, e) => void (e.SITE_URL = "https://example.test/"), expect: { "site-url": 1 } },
  { name: "no default share image", plant: (d) => void (d.settings!.defaultOg = null), expect: { "share-image": 1 } },
  { name: "draft author of a published post", plant: (d) => void (item(d, "t1").status = "draft"), expect: { "draft-reference": 3 } },
  { name: "logo marked for home without permission", plant: (d) => void (item(d, "g1").cleared = false), expect: { "draft-reference": 1 } },
  { name: "draft logo marked for home", plant: (d) => void (item(d, "g1").status = "draft"), expect: { "draft-reference": 1 } },
  { name: "team member published without consent", plant: (d) => void (item(d, "t1").cleared = false), expect: { "draft-reference": 3 } },
  { name: "published case study with hidden result figures", plant: (d) => void (item(d, "c1").hiddenFigures = 4), expect: { "figures-hidden": 1 } },
  { name: "must pass: draft case study with hidden result figures", plant: (d) => { const c = item(d, "c1"); c.status = "draft"; c.hiddenFigures = 4; }, expect: {} },
  { name: "must pass: case study with figures confirmed (none hidden)", plant: (d) => void (item(d, "c1").hiddenFigures = 0), expect: {} },
  { name: "GTM_ID unset", plant: (_d, e) => void delete e.GTM_ID, expect: { analytics: 1 } },
  { name: "GTM_ID blank", plant: (_d, e) => void (e.GTM_ID = "  "), expect: { analytics: 1 } },
  { name: "GTM_ID malformed", plant: (_d, e) => void (e.GTM_ID = "UA-12345-1"), expect: { analytics: 1 } },
];

const URL_CASES: UrlCase[] = [
  { name: "clean production surfaces pass", plant: () => {}, production: true, expect: {} },
  { name: "SITE_INDEXABLE false", plant: (_h, e) => void (e.SITE_INDEXABLE = "false"), production: true, expect: { indexable: 1 } },
  { name: "home page meta noindex", plant: (h) => void (h["/"] = { ...h["/"]!, body: h["/"]!.body.replace('content="index, follow"', 'content="noindex, nofollow"') }), production: true, expect: { indexable: 1, "x-robots": 1 } },
  { name: "robots.txt disallows everything", plant: (h) => void (h["/robots.txt"]!.body = "User-agent: *\nDisallow: /\nSitemap: https://example.test/sitemap.xml\n"), production: true, expect: { robots: 1 } },
  { name: "robots.txt without a sitemap line", plant: (h) => void (h["/robots.txt"]!.body = "User-agent: *\nDisallow: /admin/\n"), production: true, expect: { robots: 1 } },
  { name: "sitemap index 404", plant: (h) => void (h["/sitemap.xml"] = { status: 404, headers: {}, body: "" }), production: true, expect: { sitemaps: 1 } },
  { name: "Dutch sitemap 500", plant: (h) => void (h["/sitemap-nl.xml"] = { status: 500, headers: {}, body: "" }), production: true, expect: { sitemaps: 1 } },
  { name: "X-Robots-Tag noindex on a public page", plant: (h) => void (h["/about/"]!.headers["x-robots-tag"] = "noindex, nofollow"), production: true, expect: { "x-robots": 1 } },
  { name: "SITE_URL differs from the checked origin", plant: (_h, e) => void (e.SITE_URL = "https://other.example.test"), production: true, expect: { "site-url": 1 } },
  { name: "home page without consent defaults (GTM off on the server)", plant: (h) => void (h["/"]!.body = h["/"]!.body.replace(/<script>[^<]*<\/script>/, "")), production: true, expect: { analytics: 1 } },
  { name: "home page without HSTS", plant: (h) => void delete h["/"]!.headers["strict-transport-security"], production: true, expect: { hsts: 1 } },
  { name: "HSTS without max-age", plant: (h) => void (h["/"]!.headers["strict-transport-security"] = "includeSubDomains"), production: true, expect: { hsts: 1 } },
  { name: "must pass: no HSTS and no consent defaults outside production mode", plant: (h) => { delete h["/"]!.headers["strict-transport-security"]; h["/"]!.body = "<html></html>"; }, production: false, expect: {} },
  { name: "home page down (non-production mode)", plant: (h) => void (h["/"] = { status: 500, headers: {}, body: "" }), production: false, expect: { reachable: 1 } },
];

// Alt texts on the current site that must never read as notes.
const REAL_ALTS = ["EK", "SPAR", "BiFi", "NFB PWM", "Black and Decker", "Canal houses in Amsterdam at sunset", "Line chart of non-branded organic traffic to NIBC's domains, rising after the migration", "Admyt banner with a car icon and the line Simply Smarter Parking", "The Indeed direct mail box with a locked, see-through safe full of gold bars"];

function tally(issues: Issue[]): Map<Rule, number> {
  const m = new Map<Rule, number>();
  for (const i of issues) m.set(i.rule, (m.get(i.rule) ?? 0) + 1);
  return m;
}
function same(got: Map<Rule, number>, want: Expect): boolean {
  return RULES.every((r) => (got.get(r) ?? 0) === (want[r] ?? 0));
}
const show = (m: Map<Rule, number>) => [...m].map(([r, n]) => `${r} ${n}`).join(", ") || "none";

export async function selfTest(extraAlts: string[] = []): Promise<number> {
  let cases = 0;
  let failed = 0;
  const result = (name: string, ok: boolean, detail: string) => {
    cases++;
    if (!ok) failed++;
    console.log(`${ok ? "ok  " : "FAIL"} | ${name} | ${detail}`);
  };
  for (const c of DATA_CASES) {
    const d = cleanData();
    const e = cleanEnv();
    c.plant(d, e);
    const got = tally(judgeData(d, e));
    result(c.name, same(got, c.expect), `got ${show(got)}`);
  }
  for (const c of URL_CASES) {
    const h = cleanHttp();
    const e = cleanEnv();
    c.plant(h, e);
    const probe = async (p: string) => h[p] ?? { status: 404, headers: {}, body: "" };
    const got = tally(await judgeUrl(probe, "https://example.test", c.production, e));
    result(`url: ${c.name}`, same(got, c.expect), `got ${show(got)}`);
  }
  // Floor: the clean fixture really exercises every item type and every image.
  const d = cleanData();
  const types = new Set(d.items.map((i) => i.type)).size;
  result("floor: clean fixture covers 7 item types, 11 images, 22 fixed pages", types === 7 && Object.keys(d.media).length === 11 && d.fixedPages.length === 22, `${types} types, ${Object.keys(d.media).length} images, ${d.fixedPages.length} pages`);
  const posts = REQUIRED_FIELDS.posts;
  const ruleTypes = Object.keys(REQUIRED_FIELDS).length;
  result("floor: publish rules cover 7 types; posts need slug, title, excerpt and body", ruleTypes === 7 && ["slug", "title", "excerpt"].every((k) => posts?.tr.includes(k)) && posts?.rich.includes("body") === true, `${ruleTypes} types, posts ${JSON.stringify(posts)}`);
  const alts = [...REAL_ALTS, ...extraAlts];
  const flagged = alts.filter((a) => noteLikeAlt(a));
  result(`floor: ${alts.length} real alt texts are not note-like`, flagged.length === 0 && alts.length >= REAL_ALTS.length, flagged.length ? `flagged: ${flagged.join(" | ")}` : "none flagged");

  if (cases !== DECLARED) {
    console.log(`ERROR | ran ${cases} cases, declared ${DECLARED}`);
    return 2;
  }
  console.log(failed ? `RESULT FAIL | ${failed} of ${cases} self-test cases` : `RESULT PASS | ${cases} of ${DECLARED} self-test cases`);
  return failed ? 1 : 0;
}
