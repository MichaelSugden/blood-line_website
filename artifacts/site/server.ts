import { readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createApiRouter } from "@workspace/api-server";
import { closeDb, loadRootEnv, runMigrations } from "@workspace/db";
import express, { type NextFunction, type Request, type Response } from "express";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import type { ViteDevServer } from "vite";
import type { RenderResult } from "./src/entry-server";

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

type EntryServer = { render: (url: string) => Promise<RenderResult> };

// Keeps "<" out of the inline JSON so it cannot close the script element.
const serialise = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

function fillTemplate(template: string, r: RenderResult): string {
  return template
    .replace('<html lang="en">', `<html lang="${r.lang}">`)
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

  const app = express();
  app.disable("x-powered-by");
  app.use(pinoHttp({ logger }));

  app.use("/api", createApiRouter());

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
      const result = await entry!.render(req.originalUrl);
      res
        .status(result.status)
        .set({ "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" })
        .send(fillTemplate(template, result));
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
