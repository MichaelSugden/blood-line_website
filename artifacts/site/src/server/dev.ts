import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import path from "node:path";
import type { Express, NextFunction, Request, Response } from "express";
import type { ViteDevServer } from "vite";
import { adminDevCsp, adminHtmlHeaders, isAdminPath, replitHosts } from "./admin";

// Development server only: one listening port, Replit's workspace host, and the two Vite middlewares.

export type DevOptions = { siteRoot: string; adminRoot: string; port: number; hosts: string[]; server: Server; cacheDir?: string };

// Hot reload sockets on the main port: this machine, and the Replit hosts over https.
export const devSockets = (port: number, hosts: string[]) => [`ws://localhost:${port}`, `ws://127.0.0.1:${port}`, ...hosts.map((h) => `wss://${h}`)];

// Pages that may frame the public site in the Replit workspace: its Preview pane, only while REPLIT_DEV_DOMAIN is set.
export function previewAncestors(env: NodeJS.ProcessEnv): string[] | undefined {
  const [host] = replitHosts({ REPLIT_DEV_DOMAIN: env.REPLIT_DEV_DOMAIN });
  return host ? ["https://replit.com", "https://*.replit.com", `https://${host}`] : undefined;
}

// Vite's own files in development; the page rules (lower case, trailing slash) must leave them alone.
export const isVitePath = (p: string) => /^\/(?:@|src\/|node_modules\/)/.test(p);

// Vite serves hot reload through the site's HTTP server, so it opens no port of its own.
const serverOptions = (o: DevOptions) => ({ middlewareMode: true as const, hmr: { server: o.server }, allowedHosts: o.hosts });

// Vite strips its base (/admin/) from req.url; the original comes back when it hands the request on.
export const adminVite = (vite: Pick<ViteDevServer, "middlewares">) => (req: Request, res: Response, next: NextFunction) => {
  if (!isAdminPath(req.path)) return next();
  const url = req.url;
  vite.middlewares(req, res, (err?: unknown) => {
    req.url = url;
    next(err);
  });
};

export async function mountDevAdmin(app: Express, o: DevOptions): Promise<ViteDevServer> {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: o.adminRoot,
    configFile: path.join(o.adminRoot, "vite.config.ts"),
    server: serverOptions(o),
    appType: "custom",
    ...(o.cacheDir ? { cacheDir: path.join(o.cacheDir, "admin") } : {}),
  });
  app.use(adminVite(vite));
  app.get(["/admin", "/admin/*rest"], async (req: Request, res: Response, next: NextFunction) => {
    try {
      const html = await vite.transformIndexHtml(req.originalUrl, await readFile(path.join(o.adminRoot, "index.html"), "utf8"));
      res.status(200).set(adminHtmlHeaders(adminDevCsp(html, devSockets(o.port, o.hosts)))).send(html);
    } catch (error) {
      next(error);
    }
  });
  return vite;
}

export async function mountDevSite(app: Express, o: DevOptions): Promise<ViteDevServer> {
  const { createServer } = await import("vite");
  const vite = await createServer({
    root: o.siteRoot,
    configFile: path.join(o.siteRoot, "vite.config.ts"),
    server: serverOptions(o),
    appType: "custom",
    ...(o.cacheDir ? { cacheDir: path.join(o.cacheDir, "site") } : {}),
  });
  app.use((req: Request, res: Response, next: NextFunction) => (isAdminPath(req.path) ? next() : vite.middlewares(req, res, next)));
  return vite;
}
