import { CONTENT_TYPES, type ContentStatus, type Dashboard, emptyQuery, LOCALE_KEYS, type StatusCounts } from "@workspace/api-zod";
import { launchIssues } from "@workspace/content";
import { schema } from "@workspace/db";
import { and, count, desc, eq, sql } from "drizzle-orm";
import type { ApiDeps } from "../deps";
import { handle, parse } from "../http";
import type { AddRoute } from "../routes";
import { TYPES } from "./content-types";

// Admin start screen: item counts per status, media without alt text, launch issues, and for Admins the submissions
// that need attention (worklog-b6b.md, deviation: a read-only route added for the dashboard).
export function registerDashboardRoutes(add: AddRoute, deps: ApiDeps) {
  const { db } = deps;
  add(
    "get",
    "/admin/dashboard",
    "editor",
    handle(async (req, res) => {
      parse(emptyQuery, req.query);
      const counts = {} as Dashboard["counts"];
      for (const name of CONTENT_TYPES) {
        const t = TYPES[name].table;
        const rows = (await db.select({ status: t.status!, n: count() }).from(t).groupBy(t.status!)) as { status: ContentStatus; n: number }[];
        const c: StatusCounts = { draft: 0, published: 0, archived: 0 };
        for (const r of rows) c[r.status] = Number(r.n);
        counts[name] = c;
      }
      const [media] = await db.select({ n: count() }).from(schema.media);
      const missing = await db.execute<{ n: number }>(sql`
        select count(*)::int as n from media m
        where not m.is_decorative
          and (select count(*) from media_translations t where t.media_id = m.id and btrim(t.alt) <> '') < ${LOCALE_KEYS.length}`);
      const issues: Dashboard["launchIssues"] = [];
      for (const locale of LOCALE_KEYS) for (const i of await launchIssues({ db, locale })) issues.push({ ...i, locale });
      const out: Dashboard = { counts, media: { total: Number(media?.n ?? 0), missingAlt: Number(missing.rows[0]?.n ?? 0) }, launchIssues: issues };
      if (req.auth!.user.role === "admin") {
        const cs = schema.contactSubmissions;
        const [fresh] = await db.select({ n: count() }).from(cs).where(eq(cs.status, "new"));
        const [failed] = await db.select({ n: count() }).from(cs).where(eq(cs.emailStatus, "failed"));
        const recent = await db
          .select({ id: cs.id, createdAt: cs.createdAt, name: cs.name, emailAttempts: cs.emailAttempts })
          .from(cs)
          .where(and(eq(cs.emailStatus, "failed")))
          .orderBy(desc(cs.createdAt))
          .limit(5);
        out.submissions = {
          new: Number(fresh?.n ?? 0),
          failed: Number(failed?.n ?? 0),
          recentFailed: recent.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
        };
      }
      res.json(out);
    }),
  );
}
