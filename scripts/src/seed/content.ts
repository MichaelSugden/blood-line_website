import { readFileSync } from "node:fs";
import path from "node:path";
import { FIXED_MEDIA } from "@workspace/content";
import { type CopyContent, isItemFile } from "@workspace/content/copy";
import { schema } from "@workspace/db";
import type { Storage } from "@workspace/storage";
import { and, eq } from "drizzle-orm";
import { type MediaAlt, type MediaResult, type MediaSeed, seedMedia } from "./media";
import { seedDataDir } from "./paths";
import { type Db, editedInAdmin, Sync } from "./sync";

export const seedData = <T>(name: string): T => JSON.parse(readFileSync(path.join(seedDataDir(), name), "utf8")) as T;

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
// photo: a file in assets/media. consentRecordedAt (YYYY-MM-DD or a full ISO time) publishes the member; without it, a draft.
type TeamSeed = { legacyWpId: number; firstName: string; label: string; sortOrder: number; photo: string; consentRecordedAt?: string };
type LogoSeed = { name: string; file: string; showOnHome: boolean; sortOrder: number };
type FixedMediaSeed = { key: string; file: string; altKey: string };
type PostSeed = { page: string; publishedAt: string };
type RedirectSeed = { counted: Record<string, number>; rows: { n: number; group: string; from: string; to: string; status: number }[] };
type SettingsSeed = { organizationName: string; publicEmail: string; sameAs: string[]; contactRecipients: string[] };

export type SeedReport = { sync: Sync; media: MediaResult[]; warnings: string[] };

const countryName = (locale: string) => new Intl.DisplayNames([locale], { type: "region" });
// "Amsterdam, Hilversum and Valencia" (home.md section 2); Dutch joins the last city with "en".
const AND: Record<string, string> = { en: "and", nl: "en" };
const joinAnd = (items: string[], locale: string) =>
  items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} ${AND[locale]} ${items.at(-1)}`;

function check(ok: boolean, message: string) {
  if (!ok) throw new Error(`copy and seed data disagree: ${message}`);
}

type Loc = "en" | "nl";

function consentDate(t: TeamSeed): Date | null {
  if (!t.consentRecordedAt) return null;
  const d = new Date(t.consentRecordedAt);
  const valid = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/.test(t.consentRecordedAt) && !Number.isNaN(d.getTime()) && d.getTime() <= Date.now();
  if (!valid) fail(`team member ${t.legacyWpId}: consentRecordedAt "${t.consentRecordedAt}" is not a date up to today`);
  return d;
}

// Team members: first name, label and photo. Published in every language once consent is recorded, a draft until then
// (strategy Q17).
async function seedTeam(sync: Sync, db: Db, storage: Storage, locales: Loc[], labelId: (key: string) => string): Promise<{ media: MediaResult[]; warnings: string[] }> {
  const team = seedData<TeamSeed[]>("team-members.json");
  check(new Set(team.map((t) => t.photo)).size === team.length, "every team member needs a photo of their own");
  const media: MediaResult[] = [];
  const edited: string[] = [];
  for (const t of team) {
    const where = eq(schema.teamMembers.legacyWpId, t.legacyWpId);
    const [existing] = await db.select().from(schema.teamMembers).where(where);
    // A member edited in the admin keeps their photo, so the seed's file is not stored for nothing.
    let photoMediaId = existing?.photoMediaId ?? null;
    if (existing && editedInAdmin(existing)) edited.push(t.firstName);
    else {
      // The alt text is the first name alone. No old URL is kept: some old file names carry a surname.
      const alt = Object.fromEntries(locales.map((l) => [l, t.firstName]));
      const photo = await seedMedia(sync, db, storage, { file: t.photo, folder: "media", legacyWpId: null, legacyUrl: null }, { decorative: false, alt }, locales);
      media.push(photo);
      photoMediaId = photo.id;
    }
    const consentRecordedAt = consentDate(t);
    const row = await sync.row(schema.teamMembers, "team_members", where, {
      firstName: t.firstName,
      lastName: null,
      photoMediaId,
      locationId: null,
      linkedinUrl: null,
      consentRecordedAt,
      sortOrder: t.sortOrder,
      legacyWpId: t.legacyWpId,
      status: consentRecordedAt ? "published" : "draft",
    }, { locked: editedInAdmin });
    const locked = () => editedInAdmin(row);
    await sync.set(schema.teamMemberLabels, "team_member_labels", "teamMemberId", row.id as string, [{ labelId: labelId(t.label), sortOrder: 0 }], ["teamMemberId", "labelId"], locked());
    for (const locale of locales) {
      await sync.row(
        schema.teamMemberTranslations,
        "team_member_translations",
        and(eq(schema.teamMemberTranslations.teamMemberId, row.id as string), eq(schema.teamMemberTranslations.locale, locale)),
        { teamMemberId: row.id, locale, role: null, isPublished: Boolean(consentRecordedAt) },
        { locked },
      );
    }
  }
  return { media, warnings: edited.length ? [`${edited.length} team members were changed in the admin and stay as they are: ${edited.join(", ")}`] : [] };
}

// Team members and their photos only, on a database that already has the labels.
export async function seedTeamOnly(db: Db, storage: Storage, locales: Loc[]): Promise<SeedReport> {
  const sync = new Sync(db);
  const labels = new Map((await db.select({ id: schema.labels.id, key: schema.labels.key }).from(schema.labels)).map((l) => [l.key, l.id]));
  const team = await seedTeam(sync, db, storage, locales, (key) => labels.get(key) ?? fail(`label ${key} is not in the database; run the full seed first`));
  return { sync, ...team };
}

// Seeds every content table from the mapped copy of each locale (English first) and the committed seed-data files.
export async function seedContent(db: Db, storage: Storage, copies: CopyContent[]): Promise<SeedReport> {
  const copy = copies[0]!;
  if (copy.locale !== "en") throw new Error("the English copy must come first");
  const locales = copies.map((c) => c.locale as Loc);
  const sync = new Sync(db);
  const warnings: string[] = [];
  const pub = { status: "published" as const };
  const fixedIn = (c: CopyContent, page: string, key: string) => {
    const entry = c.catalog[page]?.[key];
    if (!entry) throw new Error(`catalog entry ${c.locale} ${page} ${key} missing`);
    return entry.text;
  };
  // One value per locale, read from that locale's copy.
  const perLocale = <T>(f: (c: CopyContent) => T): Record<string, T> => Object.fromEntries(copies.map((c) => [c.locale, f(c)]));
  const caseCopy = (c: CopyContent, page: string) => c.caseStudies.find((x) => x.page === page) ?? fail(`no ${c.locale} copy for ${page}`);

  const labelsSeed = seedData<LabelSeed[]>("labels.json");
  const locationsSeed = seedData<LocationSeed[]>("locations.json");
  const servicesSeed = seedData<ServiceSeed[]>("services.json");
  const casesSeed = seedData<CaseSeed[]>("case-studies.json");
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
    setAlt(c.cardFile, { decorative: false, alt: perLocale((cp) => caseCopy(cp, c.page).heroAlt) });
    if (c.sectionImages) {
      for (const part of ["strategy", "results"] as const) {
        const img = (cp: CopyContent) => caseCopy(cp, c.page).sectionImages[part] ?? fail(`${c.page}: no ${part} image alt in the ${cp.locale} copy`);
        setAlt(c.sectionImages[part], { decorative: false, alt: perLocale((cp) => img(cp).alt), caption: perLocale((cp) => img(cp).caption) });
      }
    }
  }
  for (const l of logosSeed) setAlt(l.file, { decorative: false, alt: perLocale(() => l.name) });
  // The home page finds its fixed images by file name, so lib/content and the seed data must agree.
  check(
    JSON.stringify(Object.entries(FIXED_MEDIA)) === JSON.stringify(fixedMediaSeed.map((f) => [f.key, f.file])),
    "FIXED_MEDIA in lib/content differs from fixed-media.json",
  );
  for (const f of fixedMediaSeed) setAlt(f.file, { decorative: false, alt: perLocale((cp) => fixedIn(cp, "home", f.altKey)) });

  const mediaIds = new Map<string, string>();
  const media: MediaResult[] = [];
  for (const m of mediaSeed) {
    const alt = alts.get(m.file) ?? fail(`${m.file} is in media.json but no seeded record uses it`);
    const r = await seedMedia(sync, db, storage, m, alt, locales);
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
    for (const cp of copies) {
      const locale = cp.locale as Loc;
      const t = cp.labels.find((x) => x.anchor === l.key) ?? fail(`label ${l.key} not in ${locale} about.md`);
      check(t.name === lc.name, `label ${l.key} is named "${t.name}" in ${locale}, "${lc.name}" in en`);
      await sync.row(
        schema.labelTranslations,
        "label_translations",
        and(eq(schema.labelTranslations.labelId, row.id as string), eq(schema.labelTranslations.locale, locale)),
        {
          labelId: row.id,
          locale,
          discipline: t.discipline,
          tagline: t.tagline,
          description: t.description,
          websiteUrl: l.websiteUrl,
          isPublished: true,
        },
        { locked: () => editedInAdmin(row) },
      );
    }
  }
  const labelId = (key: string) => labelIds.get(key) ?? fail(`unknown label ${key}`);
  const labelByName = (name: string) => copy.labels.find((l) => l.name === name)?.anchor ?? fail(`no label named ${name}`);

  // Locations, matched on the English city. Other locales take the city names of their home card lines, in seed order;
  // the display name is the city unless English writes it differently (Gqeberha, contact.md section 3).
  const cityNames = new Map<string, Record<string, { city: string; displayName: string }>>();
  for (const [region, card] of [
    ["europe", "1"],
    ["africa", "2"],
  ] as const) {
    const locs = locationsSeed.filter((l) => l.region === region);
    for (const cp of copies) {
      const line = fixedIn(cp, "home", `2.card-${card}-cities`);
      const names = line.split(new RegExp(`, | ${AND[cp.locale]} `));
      check(names.length === locs.length, `${cp.locale} home card ${card} lists ${names.length} cities, seed data ${locs.length}`);
      locs.forEach((loc, i) => {
        const city = names[i]!;
        if (cp.locale === "en") check(city === loc.city, `home card ${card} city "${city}" vs "${loc.city}"`);
        const displayName = loc.displayName === loc.city ? city : loc.displayName;
        cityNames.set(loc.city, { ...cityNames.get(loc.city), [cp.locale]: { city, displayName } });
      });
    }
  }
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
    for (const locale of locales) {
      const names = cityNames.get(loc.city)?.[locale] ?? fail(`no ${locale} name for ${loc.city}`);
      await sync.row(
        schema.locationTranslations,
        "location_translations",
        and(eq(schema.locationTranslations.locationId, row.id as string), eq(schema.locationTranslations.locale, locale)),
        { locationId: row.id, locale, city: names.city, displayName: names.displayName, isPublished: true },
        { locked: () => editedInAdmin(row) },
      );
    }
  }
  // Home cards: cities and countries of each region must read as the copy writes them.
  for (const [region, card] of [
    ["europe", "1"],
    ["africa", "2"],
  ] as const) {
    const locs = locationsSeed.filter((l) => l.region === region);
    for (const cp of copies) {
      const cities = joinAnd(locs.map((l) => cityNames.get(l.city)![cp.locale]!.city), cp.locale);
      check(fixedIn(cp, "home", `2.card-${card}-cities`) === cities, `${cp.locale} home card ${card} cities "${cities}"`);
      const countries = [...new Set(locs.map((l) => countryName(cp.locale).of(l.countryCode)))].join(", ");
      check(fixedIn(cp, "home", `2.card-${card}-heading`) === countries, `${cp.locale} home card ${card} countries "${countries}"`);
    }
  }
  // Label countries, as derived from location_labels, must read as the copy writes them.
  for (const l of labelsSeed) {
    for (const cp of copies) {
      const lc = cp.labels.find((x) => x.anchor === l.key)!;
      const names = l.countries.map((c) => countryName(cp.locale).of(c));
      check(JSON.stringify(names) === JSON.stringify(lc.countries), `${cp.locale} ${l.key} countries ${names.join(", ")} vs ${lc.countries.join(", ")}`);
    }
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
  // Service names per locale, so a post's "related service" line finds its record in any language.
  const serviceByName = new Map<string, string>();
  const contactOptions = (cp: CopyContent) => Object.values(cp.catalog.contact ?? {}).filter((e) => e.field === "CT1.form_option_label");
  for (const cp of copies) check(contactOptions(cp).length === servicesSeed.length, `${cp.locale} contact form options count`);
  for (const s of servicesSeed) {
    const sc = copy.services.find((x) => x.page === s.page) ?? fail(`no copy for ${s.page}`);
    check(sc.slug === s.key, `${s.page} slug ${sc.slug} is not the key ${s.key}`);
    const row = await sync.row(schema.services, "services", eq(schema.services.key, s.key), {
      key: s.key,
      anchor: s.anchor,
      icon: null,
      sortOrder: s.sortOrder,
      ...pub,
    }, { locked: editedInAdmin });
    const locked = () => editedInAdmin(row);
    serviceIds.set(s.key, row.id as string);
    for (const cp of copies) {
      const locale = cp.locale as Loc;
      const t = cp.services.find((x) => x.page === s.page) ?? fail(`no ${locale} copy for ${s.page}`);
      check(contactOptions(cp)[s.sortOrder]?.text === t.formLabel, `${locale} ${s.page} form option "${t.formLabel}" differs from contact.md`);
      serviceByName.set(t.name, s.key);
      await sync.row(
        schema.serviceTranslations,
        "service_translations",
        and(eq(schema.serviceTranslations.serviceId, row.id as string), eq(schema.serviceTranslations.locale, locale)),
        {
          serviceId: row.id,
          locale,
          slug: t.slug,
          name: t.name,
          // The copy has one name and one teaser line per service; short_name and summary take them (worklog-b2.md).
          shortName: t.name,
          subtitle: t.subtitle,
          intro: t.intro,
          summary: t.subtitle,
          keyServices: t.keyServices,
          idealFor: t.idealFor,
          processSteps: t.processSteps,
          formLabel: t.formLabel,
          isPublished: true,
          metaTitle: t.metaTitle,
          metaDescription: t.metaDescription,
          ogMediaId: null,
        },
        { locked },
      );
      for (const f of t.unstoredFallbacks) warnings.push(`fallback not stored (text field): ${locale} ${f}`);
    }
    await sync.set(
      schema.serviceLabels,
      "service_labels",
      "serviceId",
      row.id as string,
      s.labels.map((k, i) => ({ labelId: labelId(k), sortOrder: i })),
      ["serviceId", "labelId"],
      locked(),
    );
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
    for (const cp of copies) {
      const locale = cp.locale as Loc;
      const t = caseCopy(cp, c.page);
      check(t.clientName === cc.clientName, `${locale} ${c.page} client "${t.clientName}"`);
      await sync.row(
        schema.caseStudyTranslations,
        "case_study_translations",
        and(eq(schema.caseStudyTranslations.caseStudyId, row.id as string), eq(schema.caseStudyTranslations.locale, locale)),
        {
          caseStudyId: row.id,
          locale,
          slug: t.slug,
          title: t.title,
          cardTitle: t.cardTitle,
          // The copy has one summary; it serves as the intro line and the card text (worklog-b2.md).
          subtitle: t.cardSummary,
          cardSummary: t.cardSummary,
          metrics: t.metrics,
          aboutCompany: t.aboutCompany,
          challenge: t.challenge,
          strategy: t.strategy,
          results: t.results,
          metaTitle: t.metaTitle,
          metaDescription: t.metaDescription,
          ogMediaId: null,
          isPublished: true,
        },
        { locked },
      );
      for (const f of t.unstoredFallbacks) warnings.push(`fallback not stored (text field): ${locale} ${f}`);
    }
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

  const team = await seedTeam(sync, db, storage, locales, labelId);
  media.push(...team.media);
  warnings.push(...team.warnings);

  // Posts, matched on the slug of the first locale that has the post (English, or Dutch for a Dutch-only post).
  // A locale without a copy file for the post gets no translation row, so the post has no URL there.
  for (const p of postsSeed) {
    const versions = copies.flatMap((cp) => {
      const pc = cp.posts.find((x) => x.page === p.page);
      return pc ? [{ locale: cp.locale as Loc, pc }] : [];
    });
    const first = versions[0] ?? fail(`no copy for ${p.page}`);
    const relation = (pc: (typeof versions)[number]["pc"]) => ({
      label: pc.labelName ? labelByName(pc.labelName) : null,
      caseStudy: pc.relatedCaseClient,
      service: pc.relatedServiceName ? (serviceByName.get(pc.relatedServiceName) ?? fail(`no service named ${pc.relatedServiceName}`)) : null,
    });
    const rel = relation(first.pc);
    for (const v of versions) {
      if (v.pc.coverAltDefect) warnings.push(`E1 cover alt is a note, no cover and no alt seeded: ${v.pc.coverAltDefect}`);
      check(JSON.stringify(relation(v.pc)) === JSON.stringify(rel), `${v.locale} ${p.page} names another label, case or service than ${first.locale}`);
    }
    const [t] = await db
      .select()
      .from(schema.postTranslations)
      .where(and(eq(schema.postTranslations.locale, first.locale), eq(schema.postTranslations.slug, first.pc.slug)));
    const values = {
      coverMediaId: null,
      authorTeamMemberId: null,
      labelId: rel.label ? labelId(rel.label) : null,
      relatedCaseStudyId: rel.caseStudy ? (caseIds.get(rel.caseStudy) ?? fail(`no case for ${rel.caseStudy}`)) : null,
      publishedAt: new Date(p.publishedAt),
      ...pub,
    };
    const row = t
      ? await sync.row(schema.posts, "posts", eq(schema.posts.id, t.postId), values, { locked: editedInAdmin })
      : await sync.row(schema.posts, "posts", eq(schema.posts.id, crypto.randomUUID()), values);
    const locked = () => editedInAdmin(row);
    for (const { locale, pc } of versions) {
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
    }
    const services = rel.service ? [rel.service] : [];
    await sync.set(schema.postServices, "post_services", "postId", row.id as string, services.map((k) => ({ serviceId: serviceId(k) })), ["postId", "serviceId"], locked());
  }

  // Fixed page SEO rows (body stays empty until the client's legal text arrives, register item 10).
  for (const cp of copies) {
    const locale = cp.locale as Loc;
    for (const f of cp.fixedSeo) {
      await sync.row(
        schema.fixedPageTranslations,
        "fixed_page_translations",
        and(eq(schema.fixedPageTranslations.pageKey, f.pageKey as "home"), eq(schema.fixedPageTranslations.locale, locale)),
        { pageKey: f.pageKey, locale, metaTitle: f.metaTitle, metaDescription: f.metaDescription, ogMediaId: null, noindex: f.noindex, body: null },
        { locked: editedInAdmin },
      );
    }
  }

  // Site settings: one row.
  const [settings] = await db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
  const hours = { ...((settings?.openingHours as Record<string, string>) ?? {}), ...perLocale((cp) => fixedIn(cp, "global", "5.office-hours")) };
  for (const cp of copies) check(fixedIn(cp, "global", "5.email-link") === settingsSeed.publicEmail, `public email differs from ${cp.locale} global.md`);
  await sync.row(schema.siteSettings, "site_settings", eq(schema.siteSettings.id, 1), {
    id: 1,
    organizationName: settingsSeed.organizationName,
    legalName: null,
    publicEmail: settingsSeed.publicEmail,
    openingHours: hours,
    sameAs: settingsSeed.sameAs,
    defaultOgMediaId: null,
    contactRecipients: settingsSeed.contactRecipients,
  }, { locked: editedInAdmin });

  // Redirects: the 301 rows of the SEO table (keep rows are live pages, not redirects). Missing rows are inserted; an
  // existing row is never overwritten, so admin edits survive a reseed (B6 ruling).
  for (const r of redirectsSeed.rows) {
    await sync.row(
      schema.redirects,
      "redirects",
      eq(schema.redirects.fromPath, r.from),
      {
        fromPath: r.from,
        toPath: r.to,
        statusCode: r.status,
        source: "migration",
        note: `technical-seo-requirements.md 2.4 row ${r.n} (group ${r.group})`,
      },
      { locked: () => true },
    );
  }

  // Every item copy file must have been seeded.
  const seededPages = new Set([...servicesSeed.map((s) => s.page), ...casesSeed.map((c) => c.page), ...postsSeed.map((p) => p.page)]);
  for (const cp of copies) {
    const itemPages = [...cp.services, ...cp.caseStudies, ...cp.posts].map((x) => x.page).filter(isItemFile);
    for (const p of itemPages) if (!seededPages.has(p)) fail(`${cp.locale} copy file ${p}.md has no seed record`);
  }

  return { sync, media, warnings };
}

function fail(message: string): never {
  throw new Error(message);
}
