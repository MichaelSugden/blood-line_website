import { LOCALE_KEYS, pageBody, seoTextProblem, settingsBody } from "@workspace/api-zod";
import { graphemeLength, SITE_SUFFIX } from "@workspace/content/copy";
import { confirmPlain } from "@workspace/content/rich-text";
import { schema } from "@workspace/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { audit } from "../audit";
import type { ApiDeps } from "../deps";
import { ApiError, handle, notFound, parse } from "../http";
import type { AddRoute } from "../routes";

// Fixed pages and site settings (api-design.md 5.3, data-model.md 4.13 and 4.14).

const LEGAL = new Set(["privacy", "terms"]);
const fpt = schema.fixedPageTranslations;

async function pageView(db: ApiDeps["db"], key?: string) {
  const rows = await db.select().from(fpt).where(key ? eq(fpt.pageKey, key as "home") : undefined);
  const keys = [...new Set(rows.map((r) => r.pageKey))].sort();
  return keys.map((k) => {
    const own = rows.filter((r) => r.pageKey === k);
    return {
      pageKey: k,
      // One version for the page: both language rows move together.
      version: Math.max(...own.map((r) => r.version)),
      translations: Object.fromEntries(
        own.map((r) => [
          r.locale,
          { metaTitle: r.metaTitle, metaDescription: r.metaDescription, ogMediaId: r.ogMediaId, noindex: r.noindex, ...(LEGAL.has(k) ? { body: r.body } : {}), updatedAt: r.updatedAt.toISOString() },
        ]),
      ),
    };
  });
}

function settingsView(row: typeof schema.siteSettings.$inferSelect, admin: boolean) {
  const { contactRecipients, id: _id, ...rest } = row;
  return { ...rest, updatedAt: row.updatedAt.toISOString(), ...(admin ? { contactRecipients } : {}) };
}

export function registerSiteRoutes(add: AddRoute, deps: ApiDeps) {
  const { db } = deps;

  add(
    "get",
    "/admin/pages",
    "editor",
    handle(async (_req, res) => {
      res.json({ items: await pageView(db) });
    }),
  );

  // SEO fields for Editors and Admins; the legal page bodies for Admins only (auth-and-roles.md section 2).
  add(
    "put",
    "/admin/pages/:pageKey",
    "editor",
    handle(async (req, res) => {
      const key = String((req.params as { pageKey?: string }).pageKey ?? "");
      const [current] = await pageView(db, key);
      if (!current) throw notFound();
      const body = parse(pageBody, req.body);
      if (current.version !== body.version) throw new ApiError(409, "version_conflict", "the page was changed by someone else; reload it", undefined, { current });
      const fields: Record<string, string> = {};
      for (const l of LOCALE_KEYS) {
        const tr = body.translations[l];
        const stored = current.translations[l] as { body?: unknown } | undefined;
        if (!LEGAL.has(key) && tr.body !== undefined && tr.body !== null) fields[`${l}.body`] = "not_allowed";
        if (LEGAL.has(key) && tr.body !== undefined && req.auth!.user.role !== "admin" && JSON.stringify(tr.body) !== JSON.stringify(stored?.body ?? null)) {
          throw new ApiError(403, "forbidden_field", "the legal text can only be changed by an Admin", { [`${l}.body`]: "admin_only" });
        }
        if (!tr.metaTitle.trim()) fields[`${l}.metaTitle`] = "missing";
        else if (graphemeLength(confirmPlain(tr.metaTitle) + SITE_SUFFIX) > 60) fields[`${l}.metaTitle`] = "too_long";
        if (!tr.metaDescription.trim()) fields[`${l}.metaDescription`] = "missing";
        else if (graphemeLength(confirmPlain(tr.metaDescription)) > 155) fields[`${l}.metaDescription`] = "too_long";
        if (seoTextProblem(tr.metaTitle, "title")) fields[`${l}.metaTitle`] = "invalid_characters";
        if (seoTextProblem(tr.metaDescription, "description")) fields[`${l}.metaDescription`] = "invalid_characters";
      }
      if (Object.keys(fields).length) throw new ApiError(422, "publish_rules_failed", "the page fields break a publish rule", fields);
      const ogIds = LOCALE_KEYS.map((l) => body.translations[l].ogMediaId).filter((x): x is string => Boolean(x));
      if (ogIds.length) {
        const found = await db.select({ id: schema.media.id }).from(schema.media).where(inArray(schema.media.id, ogIds));
        for (const l of LOCALE_KEYS) {
          const og = body.translations[l].ogMediaId;
          if (og && !found.some((f) => f.id === og)) throw new ApiError(400, "validation_failed", "a referenced record does not exist", { [`${l}.ogMediaId`]: "not_found" });
        }
      }
      const userId = req.auth!.user.id;
      await db.transaction(async (tx) => {
        for (const l of LOCALE_KEYS) {
          const tr = body.translations[l];
          const done = await tx
            .update(fpt)
            .set({
              metaTitle: tr.metaTitle,
              metaDescription: tr.metaDescription,
              ogMediaId: tr.ogMediaId,
              noindex: tr.noindex,
              ...(LEGAL.has(key) && tr.body !== undefined ? { body: tr.body } : {}),
              version: body.version + 1,
              updatedBy: userId,
            })
            .where(and(eq(fpt.pageKey, key as "home"), eq(fpt.locale, l), sql`${fpt.version} <= ${body.version}`))
            .returning();
          if (!done.length) throw new ApiError(409, "version_conflict", "the page was changed by someone else; reload it");
        }
        await audit(tx, { userId, action: "update", entityType: "fixed_page", entityId: key, details: { locales: [...LOCALE_KEYS] } });
      });
      const [after] = await pageView(db, key);
      res.json(after);
    }),
  );

  // Editors read the organisation data without the recipients (api-design.md 5.3).
  add(
    "get",
    "/admin/settings",
    "editor",
    handle(async (req, res) => {
      const [row] = await db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
      if (!row) throw notFound();
      res.json(settingsView(row, req.auth!.user.role === "admin"));
    }),
  );

  add(
    "put",
    "/admin/settings",
    "admin",
    handle(async (req, res) => {
      const body = parse(settingsBody, req.body);
      if (body.defaultOgMediaId) {
        const [m] = await db.select({ id: schema.media.id }).from(schema.media).where(eq(schema.media.id, body.defaultOgMediaId));
        if (!m) throw new ApiError(400, "validation_failed", "a referenced record does not exist", { defaultOgMediaId: "not_found" });
      }
      const userId = req.auth!.user.id;
      const { version, ...values } = body;
      const row = await db.transaction(async (tx) => {
        const [done] = await tx
          .update(schema.siteSettings)
          .set({ ...values, version: sql`${schema.siteSettings.version} + 1`, updatedBy: userId })
          .where(and(eq(schema.siteSettings.id, 1), eq(schema.siteSettings.version, version)))
          .returning();
        if (!done) {
          const [cur] = await tx.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
          throw new ApiError(409, "version_conflict", "the settings were changed by someone else; reload them", undefined, cur ? { current: settingsView(cur, true) } : undefined);
        }
        await audit(tx, { userId, action: "update", entityType: "site_settings", entityId: "1", details: { fields: Object.keys(values) } });
        return done;
      });
      res.json(settingsView(row, true));
    }),
  );
}
