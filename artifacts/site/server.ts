import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createApiRouter } from "@workspace/api-server";
import { siteUrls } from "@workspace/content";
import { closeDb, getDb, loadRootEnv, runMigrations, schema } from "@workspace/db";
import { createStorage, StorageGuardError } from "@workspace/storage";
import { LOCALES } from "@workspace/i18n";
import { eq, isNotNull, sql } from "drizzle-orm";
import express, { type NextFunction, type Request, type Response } from "express";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import type { ViteDevServer } from "vite";
import type { RenderContext, RenderResult, SiteEnv } from "./src/entry-server";
import { robotsTxt, SITEMAP_FILES, sitemapFor, sitemapIndex } from "./src/server/machine";
import { codeRule, legacyUploadPath, needsHostFix, normalisePath } from "./src/server/redirects";

loadRootEnv();

const isProd = process.env.NODE_ENV === "production";
// In production this file runs from dist/index.mjs, one level below the site folder.
const siteRoot = isProd ? path.resolve(import.meta.dirname, "..") : import.meta.dirname;
const clientDir = path.join(siteRoot, "dist/client");
const port = Number(process.env.PORT ?? 3000);
// Cookies and credentials never reach the log.
const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: ["req.headers.cookie", "req.headers.authorization", "res.headers[\"set-cookie\"]"],
});

type EntryServer = { render: (url: string, rc: RenderContext) => Promise<RenderResult> };

// Canonical origin from SITE_URL (technical SEO section 4); a local fallback keeps development running.
function siteEnv(): SiteEnv {
  const raw = process.env.SITE_URL?.trim();
  let siteUrl = `http://localhost:${port}`;
  if (raw && /^https?:\/\/[^/?#]+$/.test(raw.replace(/\/$/, ""))) siteUrl = raw.replace(/\/$/, "");
  else logger.warn({ fallback: siteUrl }, "SITE_URL is not set or not an origin; canonical URLs use the fallback");
  const gtm = process.env.GTM_ID?.trim();
  return {
    siteUrl,
    indexable: process.env.SITE_INDEXABLE === "true",
    gtmId: gtm && /^GTM-[A-Z0-9]{4,12}$/.test(gtm) ? gtm : null,
  };
}

const MEDIA_TYPES: Record<string, string> = { avif: "image/avif", webp: "image/webp", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", svg: "image/svg+xml" };

// Keeps "<" out of the inline JSON so it cannot close the script element.
const serialise = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

function fillTemplate(template: string, r: RenderResult): string {
  return template
    .replace('<html lang="en">', `<html lang="${r.lang}"${r.review ? " data-review" : ""}>`)
    .replace("<!--app-head-->", r.head)
    .replace("<!--app-html-->", r.html)
    .replace(
      "<!--app-data-->",
      `<script type="application/json" id="__DATA__">${serialise(r.data)}</script>`,
    );
}

async function main() {
  if (process.env.SKIP_MIGRATIONS !== "1") {
    await runMigrations();
    logger.info("database migrations applied");
  }

  const env = siteEnv();
  const db = getDb();
  const storage = createStorage();

  const app = express();
  app.disable("x-powered-by");
  app.use(pinoHttp({ logger }));

  // Non-production header on every response while SITE_INDEXABLE is not true (api-design.md section 2); on production
  // the API and the admin are never indexed (technical SEO section 5).
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" });
    if (!env.indexable) res.set("X-Robots-Tag", "noindex, nofollow");
    else if (/^\/admin(?:\/|$)/.test(req.path)) res.set("X-Robots-Tag", "noindex, nofollow");
    else if (/^\/api(?:\/|$)/.test(req.path)) res.set("X-Robots-Tag", "noindex");
    next();
  });

  // Redirects before routing, at most one hop (technical SEO section 2.1): host and protocol, normalised path, table
  // row, code rule, canonical form.
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    try {
      const raw = req.originalUrl;
      const q = raw.indexOf("?");
      const path = q < 0 ? raw : raw.slice(0, q);
      const query = q < 0 ? "" : raw.slice(q);
      const isApi = /^\/api(?:\/|$)/.test(path);
      const hostFix = env.indexable && !isApi && needsHostFix(env.siteUrl, req.headers.host, req.get("x-forwarded-proto"));
      const origin = hostFix ? env.siteUrl : "";
      const moved = (to: string, status = 301) => {
        res.set("Cache-Control", "no-cache");
        res.redirect(status, to);
      };
      const lookup = normalisePath(path);
      if (lookup === null) return hostFix ? moved(origin + raw) : next();

      const [row] = await db.select().from(schema.redirects).where(eq(schema.redirects.fromPath, lookup));
      if (row) {
        void db
          .update(schema.redirects)
          .set({ hits: sql`${schema.redirects.hits} + 1`, lastHitAt: new Date() })
          .where(eq(schema.redirects.id, row.id))
          .catch((err: unknown) => req.log.warn({ err }, "redirect hit not counted"));
        if (row.statusCode === 410) return res.status(410).type("text/plain").set("Cache-Control", "no-cache").send("Gone");
        return moved(origin + row.toPath, row.statusCode);
      }

      const rule = codeRule(lookup);
      if (rule?.kind === "gone") return res.status(410).type("text/plain").set("Cache-Control", "no-cache").send("Gone");
      if (rule?.kind === "moved") return moved(origin + rule.to);
      if (rule?.kind === "upload") {
        // An old upload goes to the same file under /media/ when it was migrated; otherwise it is gone (section 2.3).
        const media = await db.select({ key: schema.media.storageKey, url: schema.media.legacyUrl }).from(schema.media).where(isNotNull(schema.media.legacyUrl));
        const hit = media.find((m) => m.url && legacyUploadPath(m.url) === rule.path);
        if (hit) return moved(`${origin}/media/${hit.key}`);
        return res.status(410).type("text/plain").set("Cache-Control", "no-cache").send("Gone");
      }

      if (hostFix || lookup !== path) return moved(origin + lookup + query);
      next();
    } catch (error) {
      next(error);
    }
  });

  // robots.txt and the XML sitemaps (technical SEO sections 5 and 6); no sitemap off production.
  app.get("/robots.txt", (_req: Request, res: Response) => {
    res.type("text/plain").set("Cache-Control", "no-cache").send(robotsTxt(env.siteUrl, env.indexable));
  });
  app.get(["/sitemap.xml", ...LOCALES.map((l) => SITEMAP_FILES[l])], async (req: Request, res: Response, next: NextFunction) => {
    if (!env.indexable) return next();
    try {
      const urls = await siteUrls(db);
      const locale = LOCALES.find((l) => SITEMAP_FILES[l] === req.path);
      const body = locale ? sitemapFor(env.siteUrl, urls, locale) : sitemapIndex(env.siteUrl, urls);
      res.type("application/xml").set("Cache-Control", "no-cache").send(body);
    } catch (error) {
      next(error);
    }
  });

  app.use("/api", createApiRouter());

  // Media by content addressed key (stack-decision.md section 5): year-long immutable cache, 404 for unknown keys.
  app.get("/media/*key", async (req: Request, res: Response, next: NextFunction) => {
    const parts = (req.params as { key?: string[] }).key ?? [];
    const key = parts.join("/");
    const ext = key.slice(key.lastIndexOf(".") + 1);
    try {
      const bytes = await storage.get(key);
      if (!bytes || !MEDIA_TYPES[ext]) {
        res.status(404).type("text/plain").set("Cache-Control", "no-cache").send("Not found");
        return;
      }
      const etag = `"${key.slice(key.lastIndexOf("/") + 1, key.lastIndexOf("."))}"`;
      res.set({ "Content-Type": MEDIA_TYPES[ext], "Cache-Control": "public, max-age=31536000, immutable", ETag: etag });
      if (ext === "svg") res.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'");
      if (req.headers["if-none-match"] === etag) {
        res.status(304).end();
        return;
      }
      res.status(200).end(Buffer.from(bytes));
    } catch (error) {
      if (error instanceof StorageGuardError) {
        res.status(404).type("text/plain").set("Cache-Control", "no-cache").send("Not found");
        return;
      }
      next(error);
    }
  });

  let vite: ViteDevServer | undefined;
  let prodTemplate = "";
  let prodEntry: EntryServer | undefined;

  if (isProd) {
    prodTemplate = await readFile(path.join(clientDir, "index.html"), "utf8");
    prodEntry = (await import(pathToFileURL(path.join(siteRoot, "dist/server/entry-server.js")).href)) as EntryServer;
    // Hashed build assets only; the HTML template is never served as a file.
    app.use(
      "/assets",
      express.static(path.join(clientDir, "assets"), { index: false, redirect: false, immutable: true, maxAge: "1y" }),
    );
    // The font file name carries its version; design images change only with a release.
    app.use("/fonts", express.static(path.join(clientDir, "fonts"), { index: false, redirect: false, immutable: true, maxAge: "1y" }));
    app.use("/design", express.static(path.join(clientDir, "design"), { index: false, redirect: false, maxAge: "1d" }));
  } else {
    const { createServer } = await import("vite");
    vite = await createServer({ root: siteRoot, server: { middlewareMode: true }, appType: "custom" });
    app.use(vite.middlewares);
  }

  // Server render every GET and HEAD that no earlier handler answered.
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    try {
      let template = prodTemplate;
      let entry = prodEntry;
      if (vite) {
        template = await vite.transformIndexHtml(req.originalUrl, await readFile(path.join(siteRoot, "index.html"), "utf8"));
        entry = (await vite.ssrLoadModule("/src/entry-server.tsx")) as EntryServer;
      }
      const result = await entry!.render(req.originalUrl, { db, env, cookie: req.headers.cookie });
      res.status(result.status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "Content-Language": result.lang });
      if (env.indexable && result.robots.startsWith("noindex")) res.set("X-Robots-Tag", result.robots);
      res.send(fillTemplate(template, result));
    } catch (error) {
      if (vite && error instanceof Error) vite.ssrFixStacktrace(error);
      next(error);
    }
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).type("text/plain").send("Not found");
  });

  app.use((error: unknown, req: Request, res: Response, _next: NextFunction) => {
    req.log.error({ err: error }, "request failed");
    if (!res.headersSent) res.status(500).type("text/plain").send("Internal server error");
  });

  const server = app.listen(port, () => logger.info({ port, mode: isProd ? "production" : "development" }, "site listening"));

  const shutdown = () => {
    logger.info("shutting down");
    server.close(async () => {
      await vite?.close();
      await closeDb();
      process.exit(0);
    });
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

main().catch((error: unknown) => {
  logger.fatal({ err: error }, "start-up failed");
  process.exit(1);
});
