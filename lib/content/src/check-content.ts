// Reads every template's data from the database in both render modes and checks it against the seeded floors.
// Usage: tsx src/check-content.ts (DATABASE_URL from the environment or the root .env)
import { closeDb, getDb, loadRootEnv, schema } from "@workspace/db";
import type { Locale } from "@workspace/i18n";
import { eq } from "drizzle-orm";
import type { ConfirmMode } from "./rich-text/render";
import {
  type ContentContext,
  launchIssues,
  loadAbout,
  loadBlogIndex,
  loadCaseStudyIndex,
  loadCaseStudyPage,
  loadContact,
  loadGlobal,
  loadHome,
  loadLegal,
  loadNotFound,
  loadPostPage,
  loadServicePage,
  loadServicesOverview,
  loadTeam,
  loadThankYou,
} from "./queries/index";

const failures: string[] = [];
let checks = 0;
function expect(ok: boolean, what: string) {
  checks++;
  if (!ok) failures.push(what);
}

const RAW = "[CONFIRM";
const MARK = "<span data-confirm>";
const htmlOf = (data: unknown) => {
  const out: string[] = [];
  const walk = (v: unknown, key = "") => {
    if (typeof v === "string" && /html$/i.test(key)) out.push(v);
    else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(data);
  return out.join("\n");
};

// Values that differ by locale: the Bloodline Apps country line and the posts of each language (B3 English only, B2 Dutch only).
const LOCALE_FACTS: Record<Locale, { appsCountries: string; posts: string[] }> = {
  en: { appsCountries: "South Africa, Netherlands", posts: ["website-migration-seo-checklist", "nearshore-vs-offshore-development"] },
  nl: { appsCountries: "Zuid-Afrika, Nederland", posts: ["websitemigratie-seo-checklist", "verschil-seo-en-sea"] },
};

async function run(mode: ConfirmMode, locale: Locale) {
  const ctx: ContentContext = { db: getDb(), locale, confirm: mode, now: new Date("2026-12-18T12:00:00Z") };
  const facts = LOCALE_FACTS[locale];
  const tag = `${locale} ${mode}`;
  const pages: Record<string, unknown> = {};

  const global = await loadGlobal(ctx);
  pages.global = global;
  expect(global.hasPublishedPost, `${tag} | global: no published post`);
  expect(Boolean(global.settings.publicEmail), `${tag} | global: no public email`);

  const home = await loadHome(ctx);
  pages.home = home;
  expect(home.services.length === 6, `${tag} | home: ${home.services.length} services, expected 6`);
  expect(home.labels.length === 5, `${tag} | home: ${home.labels.length} labels, expected 5`);
  const counts = home.regions.map((r) => r.locations.length).join("+");
  expect(counts === "3+4", `${tag} | home: offices ${counts}, expected 3+4`);
  expect(home.regions.every((r) => r.image && r.image.alt.length > 0), `${tag} | home: a family image or its alt is missing`);
  expect(home.caseStudies.length >= 1, `${tag} | home: no case study marked for home`);
  // No logo has permission recorded yet (register item 8), so none may show.
  expect(home.clientLogos.length === 0, `${tag} | home: ${home.clientLogos.length} client logos shown without permission`);
  expect(Object.keys(home.copy).length >= 90, `${tag} | home: ${Object.keys(home.copy).length} copy lines, floor 90`);

  const overview = await loadServicesOverview(ctx);
  pages.services = overview;
  expect(overview.services.length === 6, `${tag} | services: ${overview.services.length}, expected 6`);
  expect(overview.services.every((s) => s.labels.length > 0), `${tag} | services: a service has no label`);
  for (const s of overview.services) {
    const page = await loadServicePage(ctx, s.slug);
    pages[`service ${s.slug}`] = page;
    expect(page !== null, `${tag} | service ${s.slug}: not found`);
    if (!page) continue;
    expect(page.service.introHtml.length > 0, `${tag} | service ${s.slug}: empty intro`);
    expect(page.service.processSteps.length === 4, `${tag} | service ${s.slug}: ${page.service.processSteps.length} process steps`);
    expect(page.service.keyServices.length > 0, `${tag} | service ${s.slug}: no key services`);
    expect(page.service.seo.metaTitle.length > 0 && !page.service.seo.metaTitle.endsWith("| Bloodline"), `${tag} | service ${s.slug}: meta title`);
  }
  expect((await loadServicePage(ctx, "no-such-service")) === null, `${tag} | service: unknown slug did not return null`);

  const about = await loadAbout(ctx);
  pages.about = about;
  expect(about.labels.every((l) => l.countries.length > 0 && l.descriptionHtml.length > 0), `${tag} | about: a label lacks countries or text`);
  const apps = about.labels.find((l) => l.key === "bloodline-apps");
  expect(apps?.countries.join(", ") === facts.appsCountries, `${tag} | about: Bloodline Apps countries "${apps?.countries.join(", ")}"`);

  const team = await loadTeam(ctx);
  pages.team = team;
  // Members stay drafts until consent is recorded (strategy Q17).
  const people = await ctx.db.select({ id: schema.teamMembers.id, consent: schema.teamMembers.consentRecordedAt }).from(schema.teamMembers).where(eq(schema.teamMembers.status, "published"));
  const without = team.members.filter((m) => !people.find((p) => p.id === m.id)?.consent).length;
  expect(without === 0, `${tag} | team: ${without} members shown without consent`);
  expect(team.members.length === people.length, `${tag} | team: ${team.members.length} members shown, ${people.length} published`);
  expect(team.members.every((m) => m.photo?.alt), `${tag} | team: a member shown without a photo or alt text`);
  expect(team.labels.length === 5, `${tag} | team: ${team.labels.length} label chips`);
  expect((await loadTeam(ctx, "nope")).filter.unknown, `${tag} | team: unknown label not flagged`);

  const index = await loadCaseStudyIndex(ctx);
  pages["case studies"] = index;
  expect(index.caseStudies.length === 7, `${tag} | case studies: ${index.caseStudies.length}, expected 7`);
  expect(index.services.length >= 2, `${tag} | case studies: ${index.services.length} filter chips`);
  const filtered = await loadCaseStudyIndex(ctx, index.services[0]?.key);
  expect(filtered.caseStudies.length > 0 && filtered.caseStudies.length < 7, `${tag} | case studies: service filter gave ${filtered.caseStudies.length}`);
  expect((await loadCaseStudyIndex(ctx, "nope")).filter.unknown, `${tag} | case studies: unknown filter not flagged`);
  for (const c of index.caseStudies) {
    const page = await loadCaseStudyPage(ctx, c.slug);
    pages[`case ${c.slug}`] = page;
    expect(page !== null, `${tag} | case ${c.slug}: not found`);
    if (!page) continue;
    const s = page.caseStudy.sections;
    expect([s.about, s.challenge, s.strategy, s.results].every((x) => x.length > 0), `${tag} | case ${c.slug}: an empty section`);
    expect(page.caseStudy.metrics.length === 0, `${tag} | case ${c.slug}: figures shown before confirmation`);
    expect(page.caseStudy.more.length === 3, `${tag} | case ${c.slug}: ${page.caseStudy.more.length} more cases`);
    expect(Boolean(page.caseStudy.hero?.alt), `${tag} | case ${c.slug}: hero alt missing`);
  }

  const blog = await loadBlogIndex(ctx);
  pages.blog = blog;
  const slugs = blog.posts.map((p) => p.slug).sort();
  expect(JSON.stringify(slugs) === JSON.stringify([...facts.posts].sort()), `${tag} | blog: posts ${slugs.join(", ")}, expected ${facts.posts.join(", ")}`);
  for (const p of blog.posts) {
    const page = await loadPostPage(ctx, p.slug);
    pages[`post ${p.slug}`] = page;
    expect(Boolean(page?.post.bodyHtml), `${tag} | post ${p.slug}: empty body`);
    expect(page?.post.cover === null, `${tag} | post ${p.slug}: a cover is set (ruling E1 expects none)`);
  }
  const early = await loadBlogIndex({ ...ctx, now: new Date("2026-12-01T00:00:00Z") });
  expect(early.posts.length === 0, `${tag} | blog: posts dated 15 December showed on 1 December`);

  const contact = await loadContact(ctx);
  pages.contact = contact;
  expect(contact.serviceOptions.length === 6, `${tag} | contact: ${contact.serviceOptions.length} options`);
  pages["thank you"] = await loadThankYou(ctx);
  for (const legal of ["privacy", "terms"] as const) {
    const page = await loadLegal(ctx, legal);
    pages[legal] = page;
    expect(page.bodyHtml === null, `${tag} | ${legal}: a body is set before the client's text arrived`);
  }
  pages["404"] = await loadNotFound(ctx);

  // R6: rendered HTML never shows the brackets; highlight mode marks values, fallback mode ships none.
  const html = htmlOf(pages);
  expect(!html.includes(RAW), `${tag} | rendered HTML contains ${RAW}`);
  if (mode === "highlight") expect(html.includes(MARK), `${tag} | no ${MARK} in rendered HTML`);
  else {
    expect(!html.includes(MARK), `${tag} | ${MARK} in rendered HTML`);
    const all = JSON.stringify(pages);
    expect(!all.includes(RAW), `${tag} | a field still holds ${RAW}`);
  }
  return Object.keys(pages).length;
}

async function main() {
  loadRootEnv();
  let pages = 0;
  for (const locale of ["en", "nl"] as const) {
    pages += await run("highlight", locale);
    await run("fallback", locale);
    const issues = await launchIssues({ db: getDb(), locale });
    const covers = issues.filter((i) => i.kind === "cover-missing").length;
    const alts = issues.filter((i) => i.kind === "alt-missing").length;
    // Both posts of each language have no cover yet (E1, and the Dutch B2 alt slot).
    expect(covers === 2 && alts === 2, `${locale} launch: ${covers} missing covers and ${alts} missing alts, expected 2 and 2 (E1)`);
    expect(issues.some((i) => i.kind === "confirm"), `${locale} launch: no unconfirmed value listed`);
    console.log(`read | ${locale} | launch issues ${issues.length} (${covers} covers, ${alts} alts)`);
    const where = new Map<string, number>();
    for (const i of issues) where.set(`${i.kind} | ${i.where}`, (where.get(`${i.kind} | ${i.where}`) ?? 0) + 1);
    for (const [w, n] of where) console.log(`launch | ${locale} | ${w} | ${n}`);
  }
  console.log(`read | ${pages} template reads per mode, 2 modes, 2 locales`);
  for (const f of failures) console.log(`FAIL | ${f}`);
  if (failures.length) {
    console.log(`FAIL | ${failures.length} of ${checks} checks`);
    return 1;
  }
  console.log(`PASS | ${checks} checks`);
  return 0;
}

main()
  .then(async (code) => {
    await closeDb();
    process.exit(code);
  })
  .catch(async (e: unknown) => {
    console.log(`FAIL | read | ${(e as Error).message}`);
    await closeDb();
    process.exit(1);
  });
