// One-off extract: turns the public facts the seed needs from the intake folder (outside the repository) into
// scripts/seed-data/*.json, so a deployment seeds without the intake folder. Only fields the pages show, plus legacy
// ids for idempotent matching and old URL redirects, are written.
// Usage: tsx src/extract-intake.ts --intake <00-intake folder> --seo <technical-seo-requirements.md> [--out <folder>]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i > 0 ? process.argv[i + 1] : undefined;
  if (!v) {
    console.error(`usage: tsx src/extract-intake.ts --intake <folder> --seo <file>; missing --${name}`);
    process.exit(2);
  }
  return v;
}

const intake = arg("intake");
const seoFile = arg("seo");
// --out writes elsewhere (used by the proof); the default is the committed seed-data folder.
const outIndex = process.argv.indexOf("--out");
const out = outIndex > 0 ? (process.argv[outIndex + 1] ?? "") : path.join(import.meta.dirname, "..", "seed-data");
const assets = path.join(import.meta.dirname, "..", "..", "assets");
const readJson = <T>(rel: string): T => JSON.parse(readFileSync(path.join(intake, "existing-site", rel), "utf8")) as T;

const fail = (msg: string): never => {
  console.error(`FAIL | extract | ${msg}`);
  process.exit(1);
};

const decode = (s: string) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");

type WpMedia = { id: number; source_url: string; mime_type: string };
type WpTeam = { id: number; title: { rendered: string }; company: number[] };
type WpCase = { id: number; slug: string; date_gmt: string; featured_media: number };
type WpTerm = { id: number; slug: string };
type SitePage = { links: { href: string }[] };

const media = [...readJson<WpMedia[]>("rest/media-1.json"), ...readJson<WpMedia[]>("rest/media-2.json")];
// Intake file name convention: YYYY_MM_<name> from the uploads path (stack-decision.md section 5).
const fileOf = (m: WpMedia) => m.source_url.replace(/^.*\/uploads\/(\d{4})\/(\d{2})\//, "$1_$2_");
const mediaByFile = new Map(media.map((m) => [fileOf(m), m]));
const mediaById = new Map(media.map((m) => [m.id, m]));

const site = readJson<Record<string, SitePage>>("site-data.json");
const siteLinks = new Set(Object.values(site).flatMap((p) => p.links.map((l) => l.href)));
const linkedIn = "https://www.linkedin.com/company/bloodline-agency";
if (!readFileSync(path.join(intake, "existing-site", "site-data.json"), "utf8").includes(linkedIn)) {
  fail("LinkedIn URL not found in site-data.json");
}

// Labels in the V2 order. Logos are the files V2 shows on the label cards; URLs as linked on the current site.
const LABELS = [
  { key: "aspen-digital", wpTerm: 26, websiteUrl: "https://www.aspendigital.nl/", logo: "2026_01_aspen-logo-w.png" },
  { key: "bloodline-apps", wpTerm: null, websiteUrl: "https://bloodlineapps.com/nl/", logo: "2026_01_Logo2-Medium-e1770041103425.png" },
  { key: "digitl-sky", wpTerm: 27, websiteUrl: "https://digitlsky.com/", logo: "2026_01_DS-LOGO-1-scaled-e1748337784464.png" },
  { key: "vandenbusken", wpTerm: 28, websiteUrl: "https://vandenbusken.nl/", logo: "2026_01_Logo_VDB_white.png" },
  { key: "rank-monitor", wpTerm: null, websiteUrl: "https://rankmonitor.com/", logo: "2026_01_rank_monitor-logo_2024-light_horizontaal.png" },
];
for (const l of LABELS) if (!siteLinks.has(l.websiteUrl)) fail(`label URL ${l.websiteUrl} not linked on the current site`);
const terms = readJson<WpTerm[]>("rest/company.json");
for (const l of LABELS) if (l.wpTerm && terms.find((t) => t.id === l.wpTerm)?.slug !== l.key) fail(`company term ${l.wpTerm} is not ${l.key}`);

// Offices from the inventory, in the contact page order. Which label works from which office is not in the intake:
// each label is linked to every office in its countries (flagged in worklog-b2.md).
const LOCATIONS = [
  { city: "Amsterdam", displayName: "Amsterdam", countryCode: "NL", region: "europe" },
  { city: "Hilversum", displayName: "Hilversum", countryCode: "NL", region: "europe" },
  { city: "Valencia", displayName: "Valencia", countryCode: "ES", region: "europe" },
  { city: "Cape Town", displayName: "Cape Town", countryCode: "ZA", region: "africa" },
  { city: "George", displayName: "George", countryCode: "ZA", region: "africa" },
  { city: "East London", displayName: "East London", countryCode: "ZA", region: "africa" },
  { city: "Gqeberha", displayName: "Gqeberha (Port Elizabeth)", countryCode: "ZA", region: "africa" },
];
// Country order per label as the copy lists it (home.md section 7, about.md section 4).
const LABEL_COUNTRIES: Record<string, string[]> = {
  "aspen-digital": ["NL"],
  "bloodline-apps": ["ZA", "NL"],
  "digitl-sky": ["ZA"],
  vandenbusken: ["NL"],
  "rank-monitor": ["NL", "ES", "ZA"],
};

// Services in the overview and contact form order; anchors from the copy notes, labels from the Q9 proposal
// (copy worklog section 7).
const SERVICES = [
  { key: "brand-strategy", anchor: "strategic-growth", labels: ["vandenbusken"] },
  { key: "performance-marketing", anchor: "performance-marketing", labels: ["aspen-digital", "rank-monitor", "digitl-sky"] },
  { key: "content-production", anchor: "content-creation", labels: ["digitl-sky"] },
  { key: "technology-data-conversion", anchor: "technology", labels: ["bloodline-apps", "rank-monitor"] },
  { key: "offshore-development", anchor: "flexible-development", labels: ["bloodline-apps"] },
  {
    key: "marketing-consultancy",
    anchor: "collaborative",
    labels: ["aspen-digital", "bloodline-apps", "digitl-sky", "vandenbusken", "rank-monitor"],
  },
];

// Disciplines, primary discipline and labels from each case file's notes; home cards as in V2 (Indeed not shown, Q23).
const CASE_MAP: Record<string, { page: string; services: string[]; primary: string; labels: string[]; showOnHome: boolean; images?: { strategy: string; results: string } }> = {
  "viatu-ux-researcher-and-designer": { page: "case-viatu", services: ["brand-strategy", "technology-data-conversion"], primary: "technology-data-conversion", labels: [], showOnHome: true },
  "admyt-product-design-management-consultant": { page: "case-admyt", services: ["content-production"], primary: "content-production", labels: [], showOnHome: true },
  "woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization": { page: "case-woonenzo", services: ["brand-strategy", "performance-marketing"], primary: "performance-marketing", labels: [], showOnHome: true },
  foravida: { page: "case-foravida", services: ["brand-strategy", "performance-marketing"], primary: "performance-marketing", labels: ["aspen-digital"], showOnHome: true },
  "nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy": {
    page: "case-nibc",
    services: ["performance-marketing"],
    primary: "performance-marketing",
    labels: ["aspen-digital"],
    showOnHome: true,
    // Chart 1 (non-branded traffic) sits in the strategy, chart 2 (positions) in the results (case-nibc.md notes).
    images: { strategy: "2026_04_aspen-case-non-branded-traffic-alle.jpeg", results: "2026_04_aspen-case-graph2.png" },
  },
  "jack-links-case-study": { page: "case-jack-links", services: ["brand-strategy", "performance-marketing", "content-production"], primary: "content-production", labels: [], showOnHome: true },
  // The copy names no primary discipline for Indeed: the first listed is used (flagged).
  "indeed-case-study": { page: "case-indeed", services: ["brand-strategy", "performance-marketing", "content-production"], primary: "brand-strategy", labels: [], showOnHome: false },
};

// Client logos in the inventory order. Twelve have trimmed copies in assets/logos (design worklog); the other seven
// use the original upload. Names as V2 writes them where V2 shows the logo, else as the inventory writes them.
const LOGOS: { name: string; original: string; trimmed?: string; showOnHome?: boolean }[] = [
  { name: "Weber", original: "2026_07_Weber-2026-WIT-8-3-300x148-1.png", trimmed: "Weber-2026-WIT-8-3-300x148-1.png", showOnHome: true },
  { name: "Stanley", original: "2026_07_Stanley-300x139-1.png", trimmed: "Stanley-300x139-1.png", showOnHome: true },
  { name: "Miele", original: "2026_07_Miele-300x139-1.png" },
  { name: "DeWalt", original: "2026_07_DeWalt.png" },
  { name: "Black and Decker", original: "2026_07_BlackDecker-logo.png", trimmed: "BlackDecker-logo.png", showOnHome: true },
  { name: "BiFi", original: "2026_07_Bifi.png" },
  { name: "Allianz", original: "2026_07_Allianz.png", trimmed: "Allianz.png", showOnHome: true },
  { name: "West Pack Lifestyle", original: "2026_07_West-Pack-Lifestyle-Logo-03-scaled.png", trimmed: "West-Pack-Lifestyle-Logo-03-scaled.png" },
  { name: "SPAR", original: "2026_07_SPAR_retailer-Logo.wine_-scaled-e1784543535162.png" },
  { name: "Simply Sinks", original: "2026_07_simply-sinks-logo-wht-gld.png", trimmed: "simply-sinks-logo-wht-gld.png" },
  { name: "Raubex Infra", original: "2026_07_Raubex-Infra-Logo-White.png", trimmed: "Raubex-Infra-Logo-White.png" },
  { name: "NFB PWM", original: "2026_07_NFB-PWM-Single-Colour-Horizontal-Stack-Logo-transparent-RGB.png", trimmed: "NFB-PWM-Single-Colour-Horizontal-Stack-Logo-transparent-RGB.png" },
  { name: "Morgan Group", original: "2026_07_Morgan-Group_Logo-Long.jpg" },
  { name: "Cerebos", original: "2026_07_CEREBOS-LOGO-PNG-WHITE1-scaled.png", trimmed: "CEREBOS-LOGO-PNG-WHITE1-scaled.png", showOnHome: true },
  { name: "Cape Tiles", original: "2026_07_Cape-Tiles-White.png", trimmed: "Cape-Tiles-White.png" },
  { name: "Ronnies Motors", original: "2026_07_284-2-Ronnies-Motors-logo-original-transparent-2-500x55-1.png" },
  { name: "BridgeFund", original: "2026_07_bridgefund-logo.png" },
  { name: "EK", original: "2026_07_ek_hp_logo-e1770802019153.png", trimmed: "ek_hp_logo-e1770802019153.png" },
  { name: "ASICS", original: "2026_07_asics-logo.png", trimmed: "asics-logo.png", showOnHome: true },
];

// Images the fixed home copy uses (home.md section 2), served through the media pipeline.
const FIXED_MEDIA = [
  { key: "home.family.europe", file: "2026_02_Amsterdam-city-predictions-01-Adobe-Stock-1024x683-1.jpg", altKey: "2.card-1-image-alt" },
  { key: "home.family.africa", file: "2026_02_South-africa.avif", altKey: "2.card-2-image-alt" },
];

// Post plan (register item 18), with the copy draft date as the publish date until set in admin.
const POSTS = [
  { page: "blog-b1", publishedAt: "2026-12-15T00:00:00.000Z" },
  { page: "blog-b3", publishedAt: "2026-12-15T00:00:00.000Z" },
  // Dutch only.
  { page: "blog-b2", publishedAt: "2026-12-15T00:00:00.000Z" },
];

// Media rows: every file a seeded record points at, with its legacy id and URL (team photos sit in team-members.json).
type MediaOut = { file: string; folder: "media" | "logos"; legacyWpId: number | null; legacyUrl: string | null };
const mediaOut = new Map<string, MediaOut>();
const addMedia = (file: string, folder: "media" | "logos" = "media", legacyFile = file) => {
  if (mediaOut.has(file)) return;
  if (!existsSync(path.join(assets, folder, file))) fail(`assets/${folder}/${file} does not exist`);
  const wp = mediaByFile.get(legacyFile) ?? fail(`no media record for ${legacyFile}`);
  mediaOut.set(file, { file, folder, legacyWpId: wp.id, legacyUrl: wp.source_url });
};

for (const l of LABELS) addMedia(l.logo);
for (const f of FIXED_MEDIA) addMedia(f.file);
const logos = LOGOS.map((l, i) => {
  // A trimmed copy keeps the original's legacy id and URL, so the old upload URL redirects to it.
  if (l.trimmed) addMedia(l.trimmed, "logos", l.original);
  else addMedia(l.original);
  return { name: l.name, file: l.trimmed ?? l.original, showOnHome: l.showOnHome ?? false, sortOrder: i };
});

const cases = readJson<WpCase[]>("rest/case-study.json").map((c, i) => {
  const map = CASE_MAP[c.slug] ?? fail(`case study ${c.slug} has no mapping`);
  const card = mediaById.get(c.featured_media) ?? fail(`featured media ${c.featured_media} missing`);
  addMedia(fileOf(card));
  if (map.images) {
    addMedia(map.images.strategy);
    addMedia(map.images.results);
  }
  return {
    legacyWpId: c.id,
    slug: c.slug,
    page: map.page,
    publishedAt: `${c.date_gmt}.000Z`,
    sortOrder: i,
    cardFile: fileOf(card),
    sectionImages: map.images ?? null,
    services: map.services,
    primaryService: map.primary,
    labels: map.labels,
    showOnHome: map.showOnHome,
  };
});

// Portrait per team member (old site id to file in assets/media), confirmed against the old site's records. Ids and not
// names, because two members share the name Bart and two the name Rick.
const TEAM_PHOTOS: Record<number, string> = {
  2089: "2026_06_Rosa.jpeg",
  2024: "2026_05_Tayla.jpeg",
  2022: "2026_05_Michael.jpeg",
  2020: "2026_05_Tiaan.jpeg",
  2018: "2026_05_Cara.jpeg",
  2016: "2026_05_Jolene.jpeg",
  2014: "2026_05_Cindy.jpeg",
  2012: "2026_05_Chloe.jpeg",
  2010: "2026_05_Jean-Claude.jpeg",
  2008: "2026_05_Keagan.jpeg",
  2006: "2026_05_Andrew.jpeg",
  2004: "2026_05_Leecha-e1779719999112.jpeg",
  2002: "2026_05_Kayleigh.jpeg",
  2000: "2026_05_Brian.jpeg",
  1998: "2026_05_Ezekiel.jpeg",
  1996: "2026_05_Zenande.jpeg",
  1994: "2026_05_Nakita.jpeg",
  1992: "2026_05_Chandre.jpeg",
  1990: "2026_05_Michaela.jpeg",
  1988: "2026_05_Dylan.jpeg",
  1986: "2026_05_Vaughan-e1779718844700.jpeg",
  1984: "2026_05_Courtney.jpeg",
  1982: "2026_05_Sisipho-e1779718601972.jpeg",
  1980: "2026_05_Alexi-edited-v1.jpeg",
  1977: "2026_05_Sanne.jpeg",
  1975: "2026_05_Roger.jpeg",
  1972: "2026_05_Rick-de-Bie.jpeg",
  1970: "2026_05_Kaj.jpeg",
  1961: "2026_05_Justen.jpeg",
  1959: "2026_05_Jory.jpeg",
  1957: "2026_05_johannes.jpeg",
  1955: "2026_05_Jeroen-edited-v1.jpeg",
  1953: "2026_05_Bart-Hilferink.jpeg",
  1951: "2026_05_bart-rinsma.jpeg",
  1949: "2026_05_Rijk-e1779714701938.jpeg",
  1947: "2026_05_Rick-e1779714622689.jpeg",
  1945: "2026_05_Merel-e1779714385660.jpeg",
  1943: "2026_05_Marjolein.jpeg",
  1942: "2026_05_Jan.jpeg",
  1939: "2026_05_Margret.jpeg",
  1937: "2026_05_Ilias-e1779713582971.jpeg",
  1934: "2026_05_Lars-e1779713484808.jpeg",
  1920: "2026_05_Arnout-edited-v1.jpeg",
};
// Date the client confirmed the team's consent (YYYY-MM-DD). With a date the seed publishes every member; null keeps drafts.
const TEAM_CONSENT_RECORDED_AT: string | null = null;
const plainName = (s: string) => s.normalize("NFD").replace(/[^a-z-]/gi, "").toLowerCase();

const team = readJson<WpTeam[]>("rest/team-member.json").map((t, i) => {
  if (t.company.length !== 1) fail(`team member ${t.id} has ${t.company.length} company terms`);
  const label = LABELS.find((l) => l.wpTerm === t.company[0]) ?? fail(`unknown company term ${t.company[0]}`);
  const firstName = decode(t.title.rendered);
  const photo = TEAM_PHOTOS[t.id] ?? fail(`team member ${t.id} has no photo`);
  if (!existsSync(path.join(assets, "media", photo))) fail(`assets/media/${photo} does not exist`);
  // The file name starts with the whole first name: "Michaela" is not the photo of Michael.
  const name = plainName(firstName);
  const base = plainName(photo.slice("2026_05_".length).replace(/(-e\d+)?\.jpeg$/, ""));
  if (base !== name && !base.startsWith(`${name}-`)) fail(`team member ${t.id} (${firstName}) is mapped to ${photo}`);
  return { legacyWpId: t.id, firstName, label: label.key, sortOrder: i, photo, ...(TEAM_CONSENT_RECORDED_AT ? { consentRecordedAt: TEAM_CONSENT_RECORDED_AT } : {}) };
});
if (new Set(team.map((t) => t.photo)).size !== team.length) fail("two team members share a photo");

// Redirect table: rows of technical-seo-requirements.md section 2.4, counted by action, checked against the total line.
const seo = readFileSync(seoFile, "utf8");
const section = seo.slice(seo.indexOf("### 2.4 Final redirect table"), seo.indexOf("## 3. hreflang"));
const total = /\*\*Total: (\d+) rows: (\d+) keep, (\d+) x 301, (\d+) x 410\.\*\*/.exec(section) ?? fail("total line not found");
const rows = [...section.matchAll(/^\| (\d+) \| ([A-G]) [^|]+\| `([^`]+)` \| (keep|301|410) \| `?([^`|]*)`? \| [^|]*\|$/gm)].map((m) => ({
  n: Number(m[1]),
  group: m[2]!,
  from: m[3]!,
  action: m[4]!,
  to: m[5]!.trim(),
}));
const tableLines = section.split("\n").filter((l) => /^\| \d+ \|/.test(l)).length;
if (tableLines !== rows.length) fail(`${tableLines} numbered table lines, ${rows.length} read as rows`);
rows.forEach((r, i) => r.n !== i + 1 && fail(`row ${i + 1} is numbered ${r.n}`));
const count = (a: string) => rows.filter((r) => r.action === a).length;
const stated = { rows: Number(total[1]), keep: Number(total[2]), moved: Number(total[3]), gone: Number(total[4]) };
const counted = { rows: rows.length, keep: count("keep"), moved: count("301"), gone: count("410") };
if (JSON.stringify(stated) !== JSON.stringify(counted)) fail(`stated ${JSON.stringify(stated)}, counted ${JSON.stringify(counted)}`);
for (const r of rows) if (r.action === "keep" && r.from !== r.to) fail(`keep row ${r.n} changes ${r.from} to ${r.to}`);
const redirects = {
  source: "01-deliverables/seo/technical-seo-requirements.md section 2.4",
  counted,
  rows: rows.filter((r) => r.action !== "keep").map((r) => ({ n: r.n, group: r.group, from: r.from, to: r.to, status: Number(r.action) })),
};

const write = (name: string, data: unknown) => writeFileSync(path.join(out, name), `${JSON.stringify(data, null, 2)}\n`);
write("labels.json", LABELS.map((l, i) => ({ key: l.key, sortOrder: i, websiteUrl: l.websiteUrl, logoFile: l.logo, countries: LABEL_COUNTRIES[l.key] })));
write("locations.json", LOCATIONS.map((l, i) => ({ ...l, sortOrder: i })));
write("services.json", SERVICES.map((s, i) => ({ ...s, page: `service-${s.key}`, sortOrder: i })));
write("case-studies.json", cases);
write("team-members.json", team);
write("client-logos.json", logos);
write("fixed-media.json", FIXED_MEDIA);
write("posts.json", POSTS);
write("media.json", [...mediaOut.values()]);
write("redirects.json", redirects);
write("site-settings.json", { organizationName: "Bloodline", publicEmail: "info@bloodline.agency", sameAs: [linkedIn], contactRecipients: [] });
console.log(
  `extract | ${LABELS.length} labels, ${LOCATIONS.length} locations, ${SERVICES.length} services, ${cases.length} case studies, ` +
    `${team.length} team members, ${logos.length} client logos, ${mediaOut.size} media files, ` +
    `${redirects.rows.length} redirects (table ${counted.rows} rows: ${counted.keep} keep, ${counted.moved} x 301, ${counted.gone} x 410)`,
);
