import { readFileSync } from "node:fs";
import path from "node:path";
import { FIXED_MEDIA } from "@workspace/content";
import { type CopyContent, isItemFile } from "@workspace/content/copy";
import { schema } from "@workspace/db";
import type { Storage } from "@workspace/storage";
import { and, eq } from "drizzle-orm";
import { type MediaAlt, type MediaResult, type MediaSeed, seedMedia } from "./media";
import { type Db, editedInAdmin, Sync } from "./sync";

const SEED_DATA = path.join(import.meta.dirname, "..", "..", "seed-data");
export const seedData = <T>(name: string): T => JSON.parse(readFileSync(path.join(SEED_DATA, name), "utf8")) as T;

type LabelSeed = { key: string; sortOrder: number; websiteUrl: string; logoFile: string; countries: string[] };
type LocationSeed = { city: string; displayName: string; countryCode: string; region: "europe" | "africa"; sortOrder: number };
type ServiceSeed = { key: string; anchor: string; labels: string[]; page: string; sortOrder: number };
type CaseSeed = {
  legacyWpId: number;
  slug: string;
  page: string;
  publishedAt: string;
  sortOrder: number;
  cardFile: string;
  sectionImages: { strategy: string; results: string } | null;
  services: string[];
  primaryService: string;
  labels: string[];
  showOnHome: boolean;
};
type TeamSeed = { legacyWpId: number; firstName: string; label: string; sortOrder: number };
type LogoSeed = { name: string; file: string; showOnHome: boolean; sortOrder: number };
type FixedMediaSeed = { key: string; file: string; altKey: string };
type PostSeed = { page: string; publishedAt: string };
type RedirectSeed = { counted: Record<string, number>; rows: { n: number; group: string; from: string; to: string; status: number }[] };
type SettingsSeed = { organizationName: string; publicEmail: string; sameAs: string[]; contactRecipients: string[] };

export type SeedReport = { sync: Sync; media: MediaResult[]; warnings: string[] };

const countryName = new Intl.DisplayNames(["en"], { type: "region" });
// "Amsterdam, Hilversum and Valencia": the home card join rule (home.md section 2).
const joinAnd = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

function check(ok: boolean, message: string) {
  if (!ok) throw new Error(`copy and seed data disagree: ${message}`);
}

// Seeds every content table for one locale from the mapped copy and the committed seed-data files.
export async function seedContent(db: Db, storage: Storage, copy: CopyContent): Promise<SeedReport> {
  const locale = copy.locale as "en";
  const sync = new Sync(db);
  const warnings: string[] = [];
  const pub = { status: "published" as const };
  const catalog = copy.catalog;
  const fixed = (page: string, key: string) => {
    const entry = catalog[page]?.[key];
    if (!entry) throw new Error(`catalog entry ${page} ${key} missing`);
    return entry.text;
  };

  const labelsSeed = seedData<LabelSeed[]>("labels.json");
  const locationsSeed = seedData<LocationSeed[]>("locations.json");
  const servicesSeed = seedData<ServiceSeed[]>("services.json");
  const casesSeed = seedData<CaseSeed[]>("case-studies.json");
  const teamSeed = seedData<TeamSeed[]>("team-members.json");
  const logosSeed = seedData<LogoSeed[]>("client-logos.json");
  const fixedMediaSeed = seedData<FixedMediaSeed[]>("fixed-media.json");
  const postsSeed = seedData<PostSeed[]>("posts.json");
  const mediaSeed = seedData<MediaSeed[]>("media.json");
  const redirectsSeed = seedData<RedirectSeed>("redirects.json");
  const settingsSeed = seedData<SettingsSeed>("site-settings.json");

  // Media: alt text by the role each file plays; one file can serve one alt only.
  const alts = new Map<string, MediaAlt>();
  const setAlt = (file: string, alt: MediaAlt) => {
    const prev = alts.get(file);
    if (prev && JSON.stringify(prev) !== JSON.stringify(alt)) throw new Error(`${file}: two different alt texts`);
    alts.set(file, alt);
  };
  for (const l of labelsSeed) setAlt(l.logoFile, { decorative: true });
  for (const c of casesSeed) {
    const cc = copy.caseStudies.find((x) => x.page === c.page) ?? fail(`no copy for ${c.page}`);
    setAlt(c.cardFile, { decorative: false, alt: { [locale]: cc.heroAlt } });
    if (c.sectionImages) {
      for (const part of ["strategy", "results"] as const) {
        const img = cc.sectionImages[part] ?? fail(`${c.page}: no ${part} image alt in the copy`);
        setAlt(c.sectionImages[part], { decorative: false, alt: { [locale]: img.alt }, caption: { [locale]: img.caption } });
      }
    }
  }
  for (const l of logosSeed) setAlt(l.file, { decorative: false, alt: { [locale]: l.name } });
  // The home page finds its fixed images by file name, so lib/content and the seed data must agree.
  check(
    JSON.stringify(Object.entries(FIXED_MEDIA)) === JSON.stringify(fixedMediaSeed.map((f) => [f.key, f.file])),
    "FIXED_MEDIA in lib/content differs from fixed-media.json",
  );
  for (const f of fixedMediaSeed) setAlt(f.file, { decorative: false, alt: { [locale]: fixed("home", f.altKey) } });

  const mediaIds = new Map<string, string>();
  const media: MediaResult[] = [];
  for (const m of mediaSeed) {
    const alt = alts.get(m.file) ?? fail(`${m.file} is in media.json but no seeded record uses it`);
    const r = await seedMedia(sync, db, storage, m, alt, [locale]);
    mediaIds.set(m.file, r.id);
    media.push(r);
  }
  for (const file of alts.keys()) if (!mediaIds.has(file)) fail(`${file} is used but not in media.json`);
  const mediaId = (file: string) => mediaIds.get(file) ?? fail(`media ${file} not seeded`);

  // Labels.
  const labelIds = new Map<string, string>();
  const labelLocked = new Map<string, boolean>();
  check(labelsSeed.length === copy.labels.length, `${labelsSeed.length} labels in seed data, ${copy.labels.length} in the copy`);
  for (const l of labelsSeed) {
    const lc = copy.labels.find((x) => x.anchor === l.key) ?? fail(`label ${l.key} not in about.md`);
    const row = await sync.row(schema.labels, "labels", eq(schema.labels.key, l.key), {
      key: l.key,
      name: lc.name,
      logoMediaId: mediaId(l.logoFile),
      logoDarkMediaId: null,
      sortOrder: l.sortOrder,
      ...pub,
    }, { locked: editedInAdmin });
    labelIds.set(l.key, row.id as string);
    labelLocked.set(l.key, editedInAdmin(row));
    await sync.row(
      schema.labelTranslations,
      "label_translations",
      and(eq(schema.labelTranslations.labelId, row.id as string), eq(schema.labelTranslations.locale, locale)),
      {
        labelId: row.id,
        locale,
        discipline: lc.discipline,
        tagline: lc.tagline,
        description: lc.description,
        websiteUrl: l.websiteUrl,
        isPublished: true,
      },
      { locked: () => editedInAdmin(row) },
    );
  }
  const labelId = (key: string) => labelIds.get(key) ?? fail(`unknown label ${key}`);
  const labelByName = (name: string) => copy.labels.find((l) => l.name === name)?.anchor ?? fail(`no label named ${name}`);

  // Locations, matched on the English city.
  const locationIds = new Map<string, string>();
  for (const loc of locationsSeed) {
    const [t] = await db
      .select()
      .from(schema.locationTranslations)
      .where(and(eq(schema.locationTranslations.locale, "en"), eq(schema.locationTranslations.city, loc.city)));
    const values = { countryCode: loc.countryCode, region: loc.region, address: null, sortOrder: loc.sortOrder, ...pub };
    const row = t
      ? await sync.row(schema.locations, "locations", eq(schema.locations.id, t.locationId), values, { locked: editedInAdmin })
      : await sync.row(schema.locations, "locations", eq(schema.locations.id, crypto.randomUUID()), values);
    locationIds.set(loc.city, row.id as string);
    await sync.row(
      schema.locationTranslations,
      "location_translations",
      and(eq(schema.locationTranslations.locationId, row.id as string), eq(schema.locationTranslations.locale, locale)),
      { locationId: row.id, locale, city: loc.city, displayName: loc.displayName, isPublished: true },
      { locked: () => editedInAdmin(row) },
    );
  }
  // Home cards: cities and countries of each region must read as the copy writes them.
  for (const [region, card] of [
    ["europe", "1"],
    ["africa", "2"],
  ] as const) {
    const locs = locationsSeed.filter((l) => l.region === region);
    const cities = joinAnd(locs.map((l) => l.city));
    check(fixed("home", `2.card-${card}-cities`) === cities, `home card ${card} cities "${cities}"`);
    const countries = [...new Set(locs.map((l) => countryName.of(l.countryCode)))].join(", ");
    check(fixed("home", `2.card-${card}-heading`) === countries, `home card ${card} countries "${countries}"`);
  }
  // Label countries, as derived from location_labels, must read as the copy writes them.
  for (const l of labelsSeed) {
    const lc = copy.labels.find((x) => x.anchor === l.key)!;
    const names = l.countries.map((c) => countryName.of(c));
    check(JSON.stringify(names) === JSON.stringify(lc.countries), `${l.key} countries ${names.join(", ")} vs ${lc.countries.join(", ")}`);
  }
  // Which labels sit in which office is not in the intake: every office in the label's countries (worklog-b2.md).
  // location_labels owned per location: the labels in each office, with the label's country order as sort order.
  for (const loc of locationsSeed) {
    const rows = labelsSeed
      .filter((l) => l.countries.includes(loc.countryCode))
      .map((l) => ({ labelId: labelId(l.key), sortOrder: l.countries.indexOf(loc.countryCode) }));
    await sync.set(schema.locationLabels, "location_labels", "locationId", locationIds.get(loc.city)!, rows, ["locationId", "labelId"]);
  }

  // Services.
  const serviceIds = new Map<string, string>();
  const serviceByName = new Map<string, string>();
  const contactOptions = Object.values(catalog.contact ?? {}).filter((e) => e.field === "CT1.form_option_label");
  check(contactOptions.length === servicesSeed.length, "contact form options count");
  for (const s of servicesSeed) {
    const sc = copy.services.find((x) => x.page === s.page) ?? fail(`no copy for ${s.page}`);
    check(sc.slug === s.key, `${s.page} slug ${sc.slug} is not the key ${s.key}`);
    check(contactOptions[s.sortOrder]?.text === sc.formLabel, `${s.page} form option "${sc.formLabel}" differs from contact.md`);
    const row = await sync.row(schema.services, "services", eq(schema.services.key, s.key), {
      key: s.key,
      anchor: s.anchor,
      icon: null,
      sortOrder: s.sortOrder,
      ...pub,
    }, { locked: editedInAdmin });
    const locked = () => editedInAdmin(row);
    serviceIds.set(s.key, row.id as string);
    serviceByName.set(sc.name, s.key);
    await sync.row(
      schema.serviceTranslations,
      "service_translations",
      and(eq(schema.serviceTranslations.serviceId, row.id as string), eq(schema.serviceTranslations.locale, locale)),
      {
        serviceId: row.id,
        locale,
        slug: sc.slug,
        name: sc.name,
        // The copy has one name and one teaser line per service; short_name and summary take them (worklog-b2.md).
        shortName: sc.name,
        subtitle: sc.subtitle,
        intro: sc.intro,
        summary: sc.subtitle,
        keyServices: sc.keyServices,
        idealFor: sc.idealFor,
        processSteps: sc.processSteps,
        formLabel: sc.formLabel,
        isPublished: true,
        metaTitle: sc.metaTitle,
        metaDescription: sc.metaDescription,
        ogMediaId: null,
      },
      { locked },
    );
    await sync.set(
      schema.serviceLabels,
      "service_labels",
      "serviceId",
      row.id as string,
      s.labels.map((k, i) => ({ labelId: labelId(k), sortOrder: i })),
      ["serviceId", "labelId"],
      locked(),
    );
    for (const f of sc.unstoredFallbacks) warnings.push(`fallback not stored (text field): ${f}`);
  }
  const serviceId = (key: string) => serviceIds.get(key) ?? fail(`unknown service ${key}`);

  // Case studies.
  const caseIds = new Map<string, string>();
  for (const c of casesSeed) {
    const cc = copy.caseStudies.find((x) => x.page === c.page) ?? fail(`no copy for ${c.page}`);
    check(cc.slug === c.slug, `${c.page} slug differs from the current site`);
    const row = await sync.row(schema.caseStudies, "case_studies", eq(schema.caseStudies.legacyWpId, c.legacyWpId), {
      clientName: cc.clientName,
      cardMediaId: mediaId(c.cardFile),
      heroMediaId: mediaId(c.cardFile),
      aboutMediaId: null,
      challengeMediaId: null,
      strategyMediaId: c.sectionImages ? mediaId(c.sectionImages.strategy) : null,
      resultsMediaId: c.sectionImages ? mediaId(c.sectionImages.results) : null,
      primaryServiceId: serviceId(c.primaryService),
      showOnHome: c.showOnHome,
      figuresConfirmedAt: null,
      publishedAt: new Date(c.publishedAt),
      sortOrder: c.sortOrder,
      legacyWpId: c.legacyWpId,
      ...pub,
    }, { locked: editedInAdmin });
    const locked = () => editedInAdmin(row);
    caseIds.set(cc.clientName, row.id as string);
    await sync.row(
      schema.caseStudyTranslations,
      "case_study_translations",
      and(eq(schema.caseStudyTranslations.caseStudyId, row.id as string), eq(schema.caseStudyTranslations.locale, locale)),
      {
        caseStudyId: row.id,
        locale,
        slug: cc.slug,
        title: cc.title,
        cardTitle: cc.cardTitle,
        // The copy has one summary; it serves as the intro line and the card text (worklog-b2.md).
        subtitle: cc.cardSummary,
        cardSummary: cc.cardSummary,
        metrics: cc.metrics,
        aboutCompany: cc.aboutCompany,
        challenge: cc.challenge,
        strategy: cc.strategy,
        results: cc.results,
        metaTitle: cc.metaTitle,
        metaDescription: cc.metaDescription,
        ogMediaId: null,
        isPublished: true,
      },
      { locked },
    );
    if (!c.services.includes(c.primaryService)) fail(`${c.page}: primary service is not one of its services`);
    await sync.set(
      schema.caseStudyServices,
      "case_study_services",
      "caseStudyId",
      row.id as string,
      c.services.map((k, i) => ({ serviceId: serviceId(k), sortOrder: i })),
      ["caseStudyId", "serviceId"],
      locked(),
    );
    await sync.set(
      schema.caseStudyLabels,
      "case_study_labels",
      "caseStudyId",
      row.id as string,
      c.labels.map((k, i) => ({ labelId: labelId(k), sortOrder: i })),
      ["caseStudyId", "labelId"],
      locked(),
    );
    for (const f of cc.unstoredFallbacks) warnings.push(`fallback not stored (text field): ${f}`);
  }

  // Client logos: drafts until permission is recorded (register item 8).
  for (const l of logosSeed) {
    await sync.row(schema.clientLogos, "client_logos", eq(schema.clientLogos.name, l.name), {
      name: l.name,
      logoMediaId: mediaId(l.file),
      websiteUrl: null,
      showOnHome: l.showOnHome,
      relatedCaseStudyId: null,
      sortOrder: l.sortOrder,
      permissionConfirmedAt: null,
      status: "draft",
    }, { locked: editedInAdmin });
  }

  // Team members: first name and label only, drafts until consent is recorded (strategy Q17).
  for (const t of teamSeed) {
    const row = await sync.row(schema.teamMembers, "team_members", eq(schema.teamMembers.legacyWpId, t.legacyWpId), {
      firstName: t.firstName,
      lastName: null,
      photoMediaId: null,
      locationId: null,
      linkedinUrl: null,
      consentRecordedAt: null,
      sortOrder: t.sortOrder,
      legacyWpId: t.legacyWpId,
      status: "draft",
    }, { locked: editedInAdmin });
    const locked = () => editedInAdmin(row);
    await sync.set(schema.teamMemberLabels, "team_member_labels", "teamMemberId", row.id as string, [{ labelId: labelId(t.label), sortOrder: 0 }], ["teamMemberId", "labelId"], locked());
    await sync.row(
      schema.teamMemberTranslations,
      "team_member_translations",
      and(eq(schema.teamMemberTranslations.teamMemberId, row.id as string), eq(schema.teamMemberTranslations.locale, locale)),
      { teamMemberId: row.id, locale, role: null, isPublished: false },
      { locked },
    );
  }

  // Posts, matched on the English slug.
  for (const p of postsSeed) {
    const pc = copy.posts.find((x) => x.page === p.page) ?? fail(`no copy for ${p.page}`);
    if (pc.coverAltDefect) warnings.push(`E1 cover alt is a note, no cover and no alt seeded: ${pc.coverAltDefect}`);
    const [t] = await db
      .select()
      .from(schema.postTranslations)
      .where(and(eq(schema.postTranslations.locale, "en"), eq(schema.postTranslations.slug, pc.slug)));
    const values = {
      coverMediaId: null,
      authorTeamMemberId: null,
      labelId: pc.labelName ? labelId(labelByName(pc.labelName)) : null,
      relatedCaseStudyId: pc.relatedCaseClient ? (caseIds.get(pc.relatedCaseClient) ?? fail(`no case for ${pc.relatedCaseClient}`)) : null,
      publishedAt: new Date(p.publishedAt),
      ...pub,
    };
    const row = t
      ? await sync.row(schema.posts, "posts", eq(schema.posts.id, t.postId), values, { locked: editedInAdmin })
      : await sync.row(schema.posts, "posts", eq(schema.posts.id, crypto.randomUUID()), values);
    const locked = () => editedInAdmin(row);
    await sync.row(
      schema.postTranslations,
      "post_translations",
      and(eq(schema.postTranslations.postId, row.id as string), eq(schema.postTranslations.locale, locale)),
      {
        postId: row.id,
        locale,
        slug: pc.slug,
        title: pc.title,
        excerpt: pc.excerpt,
        body: pc.body,
        metaTitle: pc.metaTitle,
        metaDescription: pc.metaDescription,
        ogMediaId: null,
        isPublished: true,
      },
      { locked },
    );
    const services = pc.relatedServiceName ? [serviceByName.get(pc.relatedServiceName) ?? fail(`no service named ${pc.relatedServiceName}`)] : [];
    await sync.set(schema.postServices, "post_services", "postId", row.id as string, services.map((k) => ({ serviceId: serviceId(k) })), ["postId", "serviceId"], locked());
  }

  // Fixed page SEO rows (body stays empty until the client's legal text arrives, register item 10).
  for (const f of copy.fixedSeo) {
    await sync.row(
      schema.fixedPageTranslations,
      "fixed_page_translations",
      and(eq(schema.fixedPageTranslations.pageKey, f.pageKey as "home"), eq(schema.fixedPageTranslations.locale, locale)),
      { pageKey: f.pageKey, locale, metaTitle: f.metaTitle, metaDescription: f.metaDescription, ogMediaId: null, noindex: f.noindex, body: null },
      { locked: editedInAdmin },
    );
  }

  // Site settings: one row.
  const [settings] = await db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
  const hours = { ...((settings?.openingHours as Record<string, string>) ?? {}), [locale]: fixed("global", "5.office-hours") };
  check(fixed("global", "5.email-link") === settingsSeed.publicEmail, "public email differs from global.md");
  await sync.row(schema.siteSettings, "site_settings", eq(schema.siteSettings.id, 1), {
    id: 1,
    organizationName: settingsSeed.organizationName,
    legalName: null,
    publicEmail: settingsSeed.publicEmail,
    openingHours: hours,
    sameAs: settingsSeed.sameAs,
    defaultOgMediaId: null,
    contactRecipients: settingsSeed.contactRecipients,
  });

  // Redirects: the 301 rows of the SEO table (keep rows are live pages, not redirects).
  for (const r of redirectsSeed.rows) {
    await sync.row(schema.redirects, "redirects", eq(schema.redirects.fromPath, r.from), {
      fromPath: r.from,
      toPath: r.to,
      statusCode: r.status,
      source: "migration",
      note: `technical-seo-requirements.md 2.4 row ${r.n} (group ${r.group})`,
    });
  }

  // Every item copy file must have been seeded.
  const seededPages = new Set([...servicesSeed.map((s) => s.page), ...casesSeed.map((c) => c.page), ...postsSeed.map((p) => p.page)]);
  const itemPages = [...copy.services, ...copy.caseStudies, ...copy.posts].map((x) => x.page).filter(isItemFile);
  for (const p of itemPages) if (!seededPages.has(p)) fail(`copy file ${p}.md has no seed record`);

  return { sync, media, warnings };
}

function fail(message: string): never {
  throw new Error(message);
}
