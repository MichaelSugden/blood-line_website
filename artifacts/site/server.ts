import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { ContactFormState } from "@workspace/api-zod";
import { appSecret, clientIp, type ContactLocale, createApiRouter, createContactService, loadSession, proxyHops, readCookie, SESSION_COOKIE } from "@workspace/api-server";
import compression from "compression";
import { fixedCopy, isSafeLocation, loadServices, needsHostFix, redirectDecision, siteUrls } from "@workspace/content";
import { closeDb, getDb, getPool, loadRootEnv, runMigrations, schema, withDedicatedDb } from "@workspace/db";
import { mailFromEnv } from "@workspace/mail";
import { seedOnEmpty } from "@workspace/scripts/seed";
import { createStorage, StorageGuardError } from "@workspace/storage";
import { FIXED_PATHS, LOCALES, type Locale } from "@workspace/i18n";
import { eq, isNotNull, sql } from "drizzle-orm";
import express, { type NextFunction, type Request, type Response } from "express";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import type { ViteDevServer } from "vite";
import type { RenderContext, RenderResult, SiteEnv } from "./src/entry-server";
import { ADMIN_CSP, adminDevCsp, adminHtmlHeaders, allowedOrigins } from "./src/server/admin";
import type { Lead } from "./src/server/head";
import { firstUse, LEAD_COOKIE, leadCookieValue, readLead } from "./src/server/lead";
import { robotsTxt, SITEMAP_FILES, sitemapFor, sitemapIndex } from "./src/server/machine";
import { addNonce, hstsValue, newNonce, PERMISSIONS_POLICY, PLAIN_CSP, siteCsp } from "./src/server/security";

loadRootEnv();

const isProd = process.env.NODE_ENV === "production";
// In production this file runs from dist/index.mjs, one level below the site folder.
const siteRoot = isProd ? path.resolve(import.meta.dirname, "..") : import.meta.dirname;
const clientDir = path.join(siteRoot, "dist/client");
// The admin app package, found through its name so the bundled server finds it too.
const adminRoot = path.dirname(createRequire(import.meta.url).resolve("@workspace/admin/package.json"));
const ADMIN_HMR_PORT = Number(process.env.ADMIN_HMR_PORT ?? 24679);
const port = Number(process.env.PORT ?? 3000);
// All interfaces by default: Replit forwards to the port only when it is not bound to localhost.
const host = process.env.HOST?.trim() || "0.0.0.0";
// Cookies, credentials and client addresses never reach the log.
const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers.cookie",
    "req.headers.authorization",
    "res.headers[\"set-cookie\"]",
    "req.remoteAddress",
    "req.headers[\"x-forwarded-for\"]",
    "req.headers[\"x-real-ip\"]",
  ],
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

// Template and head scripts carry the request's CSP nonce; the body and the page data never hold a script.
function fillTemplate(template: string, r: RenderResult, nonce: string): string {
  return addNonce(template, nonce)
    .replace('<html lang="en">', `<html lang="${r.lang}"${r.review ? " data-review" : ""}>`)
    .replace("<!--app-head-->", addNonce(r.head, nonce))
    .replace("<!--app-html-->", r.html)
    .replace(
      "<!--app-data-->",
      `<script type="application/json" id="__DATA__">${serialise(r.data)}</script>`,
    );
}

// Version of the privacy line shown beside the form (data-model.md 4.15): a hash of its text and link per language.
function privacyVersion(locale: Locale): string {
  const c = fixedCopy(locale, "contact");
  const line = `${c["2.privacy-line"]?.text ?? ""}|${c["2.privacy-link"]?.href ?? ""}`;
  return `copy-${createHash("sha256").update(line).digest("hex").slice(0, 12)}`;
}

const wantsJson = (req: Request) => (req.get("accept") ?? "").split(",").some((p) => p.trim().startsWith("application/json"));

async function main() {
  // Refuses to start in production without APP_SECRET, a valid TRUST_PROXY_HOPS and, for resend, the mail settings.
  const secret = appSecret(process.env, isProd);
  if (secret.generated) logger.warn("APP_SECRET is not set: a random secret is used until restart (development only)");
  const hops = proxyHops(process.env);
  const mail = mailFromEnv(process.env, logger);
  if (mail.provider.name === "log") logger[isProd ? "warn" : "info"]({ provider: "log" }, "contact notifications are written to the log, not sent");

  if (process.env.SKIP_MIGRATIONS !== "1") {
    const m = await runMigrations();
    logger.info(m, m.action === "baselined" ? "existing schema matches the migrations: recorded them as applied" : "database migrations applied");
  }

  const env = siteEnv();
  const hsts = hstsValue(env.siteUrl, process.env);
  const secureCookies = env.siteUrl.startsWith("https://");
  const db = getDb();
  const storage = createStorage();

  // First content in a new database (SEED_ON_EMPTY=1): seeds only while every content table is empty.
  if (process.env.SEED_ON_EMPTY === "1") {
    const r = await withDedicatedDb((seedDb) => seedOnEmpty(seedDb, storage));
    if (r.seeded) logger.info({ changes: r.report.sync.changes, media: r.report.media.length, seconds: r.seconds, storage: storage.backend }, "content seeded into the empty database");
    else logger.info({ filledTables: r.filledTables, totalTables: r.totalTables }, "content present: seed on empty skipped");
  }

  const contact = createContactService({
    db,
    pool: getPool(),
    secret: secret.secret,
    mail,
    logger,
    topics: async (locale) => (await loadServices({ db, locale })).map((s) => s.key),
    // The notification is read by the team in English.
    topicLabel: async (key) => {
      const fixed = fixedCopy("en", "contact");
      if (key === "full-service") return fixed["2.field-4-option-7"]?.text ?? key;
      if (key === "other") return fixed["2.field-4-option-8"]?.text ?? key;
      return (await loadServices({ db, locale: "en" })).find((s) => s.key === key)?.formLabel ?? key;
    },
    privacyVersion,
  });
  const stopSweep = contact.startSweep();

  const app = express();
  app.disable("x-powered-by");
  app.use(pinoHttp({ logger }));
  // Public pages and the admin's built files are compressed; the API, admin pages and media files are not (no secrets
  // next to reflected input).
  const compressible = (p: string) => /^\/admin\/assets\//.test(p) || !/^\/(?:api|admin|media)(?:\/|$)/.test(p);
  app.use(compression({ filter: (req, res) => compressible(req.path ?? "") && compression.filter(req, res) }));

  // Non-production header on every response while SITE_INDEXABLE is not true (api-design.md section 2); on production
  // the API and the admin are never indexed (technical SEO section 5).
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin" });
    if (!env.indexable) res.set("X-Robots-Tag", "noindex, nofollow");
    else if (/^\/admin(?:\/|$)/.test(req.path)) res.set("X-Robots-Tag", "noindex, nofollow");
    else if (/^\/api(?:\/|$)/.test(req.path)) res.set("X-Robots-Tag", "noindex");
    if (/^\/(?:api|admin)(?:\/|$)/.test(req.path)) res.set({ "X-Frame-Options": "DENY", "Cross-Origin-Resource-Policy": "same-origin" });
    // Public answers: no framing and a strict policy; pages replace the CSP with their own (QA-M2).
    else res.set({ "X-Frame-Options": "DENY", "Permissions-Policy": PERMISSIONS_POLICY, "Content-Security-Policy": PLAIN_CSP });
    if (hsts) res.set("Strict-Transport-Security", hsts);
    next();
  });

  // Site health (api-design.md section 6): 200 without a database call; ?db=1 runs select 1 with a 2 s limit.
  app.get("/healthz", async (req: Request, res: Response) => {
    res.set("Cache-Control", "no-store");
    if (req.query.db !== "1") return void res.status(200).json({ ok: true });
    try {
      await Promise.race([getPool().query("select 1"), new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 2000).unref())]);
      res.status(200).json({ ok: true, db: true });
    } catch (err) {
      req.log.warn({ err }, "health check: database not reachable");
      res.status(503).json({ ok: false, db: false });
    }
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
      // Every Location stays on the site, or is an absolute https URL from a stored row (QA-M1).
      const moved = (to: string, status = 301) => {
        if (!isSafeLocation(to, env.siteUrl)) {
          req.log.warn({ rule: "unsafe_location" }, "redirect refused: the target would leave the site");
          return next();
        }
        res.set("Cache-Control", "no-cache");
        res.redirect(status, to);
      };
      const decision = await redirectDecision(db, path);
      // "//host", "/\\host" and similar never redirect; they render the 404 page.
      if (decision.kind === "unsafe") return next();
      if (decision.kind === "none") return hostFix ? moved(origin + raw) : next();
      if (decision.kind === "row") {
        void db
          .update(schema.redirects)
          .set({ hits: sql`${schema.redirects.hits} + 1`, lastHitAt: new Date() })
          .where(eq(schema.redirects.id, decision.id))
          .catch((err: unknown) => req.log.warn({ err }, "redirect hit not counted"));
        if (decision.status === 410) return res.status(410).type("text/plain").set("Cache-Control", "no-cache").send("Gone");
        return moved(origin + decision.to, decision.status);
      }
      if (decision.kind === "gone") return res.status(410).type("text/plain").set("Cache-Control", "no-cache").send("Gone");
      if (decision.kind === "moved") return moved(origin + decision.to);
      if (decision.kind === "upload") {
        if (decision.to) return moved(origin + decision.to);
        return res.status(410).type("text/plain").set("Cache-Control", "no-cache").send("Gone");
      }
      return moved(origin + decision.to + query);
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

  app.use(
    "/api",
    createApiRouter({
      db,
      secret: secret.secret,
      hops,
      logger,
      mail,
      storage,
      contact,
      siteUrl: env.siteUrl,
      allowedOrigins: allowedOrigins(env.siteUrl, process.env, isProd, port),
    }),
  );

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

  // Admin app (B6 part B): the built files in production, Vite middleware in development. Every /admin page answers
  // the app's HTML, never cached, never indexed, with its own CSP.
  const isAdminPath = (p: string) => /^\/admin(?:\/|$)/.test(p);
  let adminVite: ViteDevServer | undefined;
  if (isProd) {
    const adminDist = path.join(adminRoot, "dist");
    const adminHtml = await readFile(path.join(adminDist, "index.html"), "utf8");
    app.use("/admin/assets", express.static(path.join(adminDist, "assets"), { index: false, redirect: false, immutable: true, maxAge: "1y" }));
    app.use("/admin/assets", (_req: Request, res: Response) => {
      res.status(404).type("text/plain").set("Cache-Control", "no-cache").send("Not found");
    });
    app.get(["/admin", "/admin/*rest"], (_req: Request, res: Response) => {
      res.status(200).set(adminHtmlHeaders(ADMIN_CSP)).send(adminHtml);
    });
  } else {
    const { createServer } = await import("vite");
    const devAdmin = await createServer({
      root: adminRoot,
      configFile: path.join(adminRoot, "vite.config.ts"),
      server: { middlewareMode: true, hmr: { port: ADMIN_HMR_PORT } },
      appType: "custom",
    });
    adminVite = devAdmin;
    app.use((req: Request, res: Response, next: NextFunction) => (isAdminPath(req.path) ? devAdmin.middlewares(req, res, next) : next()));
    app.get(["/admin", "/admin/*rest"], async (req: Request, res: Response, next: NextFunction) => {
      try {
        const html = await devAdmin.transformIndexHtml(req.originalUrl, await readFile(path.join(adminRoot, "index.html"), "utf8"));
        res.status(200).set(adminHtmlHeaders(adminDevCsp(html, ADMIN_HMR_PORT))).send(html);
      } catch (error) {
        next(error);
      }
    });
  }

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
    const siteVite = vite;
    app.use((req: Request, res: Response, next: NextFunction) => (isAdminPath(req.path) ? next() : siteVite.middlewares(req, res, next)));
  }

  const issueToken = (locale: Locale) => contact.token(locale);

  // Page CSP: GTM hosts only where the container may load (indexable production with an id, never in preview).
  const gtmAllowed = (preview: boolean) => env.indexable && Boolean(env.gtmId) && !preview;
  const pageCsp = (res: Response, nonce: string, preview: boolean) =>
    res.set("Content-Security-Policy", siteCsp({ nonce, gtm: gtmAllowed(preview), dev: vite ? {} : undefined }));

  // Server render of one URL; `form` re-renders the contact page with a refused post's values and errors.
  async function renderPage(url: string, cookie: string | undefined, form?: ContactFormState, preview = false, lead: Lead | null = null) {
    let template = prodTemplate;
    let entry = prodEntry;
    if (vite) {
      template = await vite.transformIndexHtml(url, await readFile(path.join(siteRoot, "index.html"), "utf8"));
      entry = (await vite.ssrLoadModule("/src/entry-server.tsx")) as EntryServer;
    }
    const result = await entry!.render(url, { db, env, cookie, contact: { token: issueToken, form }, preview, lead });
    const nonce = newNonce();
    return { result, html: fillTemplate(template, result, nonce), nonce };
  }

  // Contact form (api-design.md section 3): a plain form post without scripts, JSON for the script enhanced form.
  const contactLocale = (p: string): ContactLocale => (p === FIXED_PATHS.contact.nl ? "nl" : "en");
  const formCode = (status: number) => (status === 422 ? "validation_failed" : status === 429 ? "rate_limited" : status === 413 ? "too_large" : status === 415 ? "unsupported_media_type" : "send_failed");

  async function sendForm(req: Request, res: Response, locale: ContactLocale, status: number, state: ContactFormState, retryAfterSec?: number) {
    res.set("Cache-Control", "no-store");
    if (retryAfterSec) res.set("Retry-After", String(retryAfterSec));
    if (wantsJson(req)) {
      const code = formCode(status);
      const fields = status === 422 ? state.errors : undefined;
      res.status(status).json({ error: { code, message: code.replace(/_/g, " "), ...(fields ? { fields } : {}) }, token: state.token });
      return;
    }
    const { result, html, nonce } = await renderPage(FIXED_PATHS.contact[locale], req.headers.cookie, state);
    res.status(status).set({ "Content-Type": "text/html; charset=utf-8", "Content-Language": result.lang });
    pageCsp(res, nonce, false);
    if (env.indexable) res.set("X-Robots-Tag", "noindex");
    res.send(html);
  }

  const emptyState = (locale: ContactLocale): ContactFormState => ({
    values: { name: "", email: "", company: "", topic: "", message: "" },
    errors: {},
    formError: "send_failed",
    token: contact.token(locale),
  });

  const contactPaths = LOCALES.map((l) => FIXED_PATHS.contact[l]);
  app.post(
    contactPaths,
    (req: Request, res: Response, next: NextFunction) => {
      if (req.is("application/x-www-form-urlencoded")) return next();
      sendForm(req, res, contactLocale(req.path), 415, emptyState(contactLocale(req.path))).catch(next);
    },
    express.urlencoded({ extended: false, limit: "100kb", parameterLimit: 20 }),
    async (req: Request, res: Response, next: NextFunction) => {
      const locale = contactLocale(req.path);
      try {
        const outcome = await contact.handle({
          locale,
          body: req.body,
          ip: clientIp(req.headers["x-forwarded-for"], req.socket.remoteAddress, hops),
          userAgent: req.get("user-agent"),
          sourcePath: FIXED_PATHS.contact[locale],
        });
        if (outcome.kind === "form") return await sendForm(req, res, locale, outcome.status, outcome.state, outcome.retryAfterSec);
        const to = FIXED_PATHS.thankYou[locale];
        res.set("Cache-Control", "no-store");
        // The notification goes out after the response; failures are retried by the sweep.
        const id = outcome.id;
        // One-time signed flag for generate_lead, only for a stored submission (technical SEO section 14).
        if (id && outcome.event === "stored") {
          const topic = typeof req.body?.topic === "string" ? req.body.topic.trim() : "";
          const value = leadCookieValue(secret.secret, { formLanguage: locale, serviceTopic: topic, sourcePath: FIXED_PATHS.contact[locale] }, id);
          res.cookie(LEAD_COOKIE, value, { path: to, httpOnly: true, sameSite: "lax", secure: secureCookies, maxAge: 600_000 });
        }
        if (id) res.on("finish", () => void contact.deliver(id).catch((err: unknown) => logger.error({ err }, "contact notification failed")));
        if (wantsJson(req)) res.status(200).json({ ok: true, redirect: to });
        else res.redirect(303, to);
      } catch (error) {
        next(error);
      }
    },
    // Body too large, too many fields or unreadable: the form again with the "Sending failed" line.
    (error: { status?: number; type?: string }, req: Request, res: Response, next: NextFunction) => {
      const status = error.status === 413 ? 413 : error.status === 400 ? 400 : 0;
      if (!status || res.headersSent) return next(error);
      logger.info({ event: "contact", outcome: error.type ?? "body", status }, "contact form refused");
      sendForm(req, res, contactLocale(req.path), status, emptyState(contactLocale(req.path))).catch(next);
    },
  );

  // Server render every GET and HEAD that no earlier handler answered. ?preview=1 shows drafts only with a valid admin
  // session (api-design.md section 2); without one the parameter is ignored. Either way the answer is never stored.
  app.use(async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    try {
      const asked = new URL(`http://localhost${req.originalUrl}`).searchParams.has("preview");
      const preview = asked && req.query.preview === "1" && Boolean(await loadSession(db, readCookie(req.headers.cookie, SESSION_COOKIE)));
      // The lead flag is read once and always cleared, on its own path only.
      const thankYou = LOCALES.find((l) => FIXED_PATHS.thankYou[l] === req.path);
      const flag = thankYou ? readCookie(req.headers.cookie, LEAD_COOKIE) : undefined;
      const read = flag ? readLead(secret.secret, flag) : null;
      const lead = read && firstUse(read.id) ? read.lead : null;
      const { result, html, nonce } = await renderPage(req.originalUrl, req.headers.cookie, undefined, preview, lead);
      if (flag !== undefined) res.clearCookie(LEAD_COOKIE, { path: req.path, httpOnly: true, sameSite: "lax", secure: secureCookies });
      res.status(result.status).set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": asked || flag !== undefined ? "private, no-store" : "no-cache", "Content-Language": result.lang });
      pageCsp(res, nonce, preview);
      if (env.indexable && result.robots.startsWith("noindex")) res.set("X-Robots-Tag", result.robots);
      if (preview) res.set("X-Robots-Tag", "noindex, nofollow");
      res.send(html);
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

  const server = app.listen(port, host, () => logger.info({ host, port, mode: isProd ? "production" : "development" }, "site listening"));

  const shutdown = () => {
    logger.info("shutting down");
    stopSweep();
    server.close(async () => {
      await vite?.close();
      await adminVite?.close();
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
