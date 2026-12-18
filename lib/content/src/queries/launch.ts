import { schema } from "@workspace/db";
import { and, eq } from "drizzle-orm";
import { hasConfirm } from "../rich-text/confirm";
import { fixedCopy, type ContentContext } from "./common";

// Content that must be resolved before launch (R6 and copy defect E1), for the B7 launch check.
export type LaunchIssue = { kind: "confirm" | "cover-missing" | "alt-missing"; where: string; detail: string };

const json = (v: unknown) => (v === null || v === undefined ? "" : JSON.stringify(v));

export async function launchIssues(ctx: ContentContext): Promise<LaunchIssue[]> {
  const out: LaunchIssue[] = [];
  const confirm = (where: string, values: Record<string, unknown>) => {
    for (const [field, v] of Object.entries(values)) {
      const text = typeof v === "string" ? v : json(v);
      if (hasConfirm(text)) out.push({ kind: "confirm", where, detail: `${field} holds an unconfirmed value` });
    }
  };
  const { db, locale } = ctx;

  // Published posts need a cover image with alt text (ruling E1: the copy's alt lines were notes).
  const posts = await db
    .select()
    .from(schema.posts)
    .innerJoin(schema.postTranslations, eq(schema.postTranslations.postId, schema.posts.id))
    .where(and(eq(schema.posts.status, "published"), eq(schema.postTranslations.locale, locale), eq(schema.postTranslations.isPublished, true)));
  for (const { posts: p, post_translations: t } of posts) {
    const where = `post ${t.slug}`;
    if (!p.coverMediaId) {
      out.push({ kind: "cover-missing", where, detail: "no cover image" });
      out.push({ kind: "alt-missing", where, detail: "cover alt text missing" });
    } else {
      const [alt] = await db
        .select()
        .from(schema.mediaTranslations)
        .where(and(eq(schema.mediaTranslations.mediaId, p.coverMediaId), eq(schema.mediaTranslations.locale, locale)));
      if (!alt?.alt.trim()) out.push({ kind: "alt-missing", where, detail: "cover alt text missing" });
    }
    confirm(where, { title: t.title, excerpt: t.excerpt, body: t.body, metaTitle: t.metaTitle, metaDescription: t.metaDescription });
  }

  const services = await db
    .select()
    .from(schema.services)
    .innerJoin(schema.serviceTranslations, eq(schema.serviceTranslations.serviceId, schema.services.id))
    .where(and(eq(schema.services.status, "published"), eq(schema.serviceTranslations.locale, locale)));
  for (const { service_translations: t } of services) {
    const { serviceId: _s, locale: _l, ...fields } = t;
    confirm(`service ${t.slug}`, fields);
  }

  const cases = await db
    .select()
    .from(schema.caseStudies)
    .innerJoin(schema.caseStudyTranslations, eq(schema.caseStudyTranslations.caseStudyId, schema.caseStudies.id))
    .where(and(eq(schema.caseStudies.status, "published"), eq(schema.caseStudyTranslations.locale, locale)));
  for (const { case_studies: c, case_study_translations: t } of cases) {
    const { caseStudyId: _c, locale: _l, metrics, ...fields } = t;
    // Figures render only once confirmed, so metrics count only after confirmation.
    confirm(`case study ${t.slug}`, c.figuresConfirmedAt ? { ...fields, metrics } : fields);
  }

  const labels = await db
    .select()
    .from(schema.labels)
    .innerJoin(schema.labelTranslations, eq(schema.labelTranslations.labelId, schema.labels.id))
    .where(and(eq(schema.labels.status, "published"), eq(schema.labelTranslations.locale, locale)));
  for (const { labels: l, label_translations: t } of labels) {
    confirm(`label ${l.key}`, { discipline: t.discipline, tagline: t.tagline, description: t.description });
  }

  const captions = await db.select().from(schema.mediaTranslations).where(eq(schema.mediaTranslations.locale, locale));
  for (const m of captions) confirm(`media ${m.mediaId}`, { alt: m.alt, caption: m.caption });

  const [settings] = await db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
  if (settings) confirm("site settings", { openingHours: settings.openingHours[locale] });

  for (const page of ["global", "home", "services", "about", "team", "case-studies", "blog", "contact", "thank-you", "legal", "404"]) {
    for (const [key, e] of Object.entries(fixedCopy(locale, page))) {
      if (hasConfirm(e.text) && e.ifNotConfirmed === undefined) out.push({ kind: "confirm", where: `${page} copy`, detail: `${key} holds an unconfirmed value` });
    }
  }
  return out;
}
