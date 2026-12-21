import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, request } from "node:http";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import express, { type Request, type Response } from "express";
import { allowedOrigins, replitHosts } from "../src/server/admin";
import { devSockets, isVitePath, mountDevAdmin, mountDevSite, previewAncestors } from "../src/server/dev";
import { siteCsp } from "../src/server/security";

const HOST = "abc-00-xyz.kirk.replit.dev";
const listeners = () => process.getActiveResourcesInfo().filter((r) => r === "TCPServerWrap").length;

type Answer = { status: number; type: string; csp: string; body: string };
const get = (port: number, url: string, host = "localhost") =>
  new Promise<Answer>((resolve, reject) => {
    request({ port, host: "127.0.0.1", path: url, headers: { host, accept: "text/html" } }, (res) => {
      let body = "";
      res.setEncoding("utf8").on("data", (d: string) => (body += d)).on("end", () => resolve({ status: res.statusCode ?? 0, type: res.headers["content-type"] ?? "", csp: String(res.headers["content-security-policy"] ?? ""), body }));
    }).on("error", reject).end();
  });

// Status of a hot reload upgrade on the main port; "none" when no Vite server answers.
const upgrade = (port: number, url: string, host: string) =>
  new Promise<number | "none">((resolve) => {
    const req = request({
      port,
      host: "127.0.0.1",
      path: url,
      headers: { host, connection: "Upgrade", upgrade: "websocket", "sec-websocket-version": "13", "sec-websocket-key": Buffer.alloc(16, 1).toString("base64"), "sec-websocket-protocol": "vite-hmr" },
    });
    const timer = setTimeout(() => (req.destroy(), resolve("none")), 1500);
    const done = (v: number) => (clearTimeout(timer), req.destroy(), resolve(v));
    req.on("upgrade", (_res, socket) => (socket.destroy(), done(101))).on("response", (res) => done(res.statusCode ?? 0)).on("error", () => undefined).end();
  });

test("development server: /admin/ pages, exact Replit hosts, hot reload on the one main port", { timeout: 90_000 }, async (t) => {
  const siteRoot = path.resolve(import.meta.dirname, "..");
  const adminRoot = path.dirname(createRequire(import.meta.url).resolve("@workspace/admin/package.json"));
  const cacheDir = await mkdtemp(path.join(os.tmpdir(), "bl-dev-"));
  const app = express();
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  const o = { siteRoot, adminRoot, port, hosts: [HOST], server, cacheDir };
  const admin = await mountDevAdmin(app, o);
  const site = await mountDevSite(app, o);
  // Stands in for the page renderer, which answers every path no earlier handler took.
  app.use((req: Request, res: Response) => void res.status(404).type("text/plain").send(`page ${req.url}`));
  t.after(async () => {
    await Promise.all([admin.close(), site.close()]);
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await rm(cacheDir, { recursive: true, force: true });
  }, { timeout: 10_000 });

  for (const p of ["/admin", "/admin/", "/admin/services/some-id?tab=nl"]) {
    const r = await get(port, p);
    assert.equal(r.status, 200, `${p} answers ${r.status} ${r.body.slice(0, 40)}`);
    assert.match(r.type, /^text\/html/);
    assert.match(r.body, /src="\/admin\/src\/main\.tsx/);
    assert.match(r.csp, /frame-ancestors 'none'/);
    assert.ok(r.csp.includes(`connect-src 'self' ws://localhost:${port} ws://127.0.0.1:${port} wss://${HOST};`), r.csp);
  }
  assert.match((await get(port, "/admin/src/main.tsx")).type, /javascript/);
  assert.equal((await get(port, "/services/?x=1")).body, "page /services/?x=1");

  for (const p of ["/", "/admin/"]) {
    assert.notEqual((await get(port, p, HOST)).status, 403, `${p} on the Replit host`);
    for (const other of ["evil.example", `x.${HOST}`, "other.kirk.replit.dev"]) assert.equal((await get(port, p, other)).status, 403, `${p} on ${other}`);
    assert.equal(await upgrade(port, p, HOST), 101, `hot reload for ${p}`);
    assert.notEqual(await upgrade(port, p, "evil.example"), 101, `hot reload for ${p} on another host`);
  }
  assert.equal(listeners(), 1, "listening TCP servers in this process");
});

test("Replit hosts: exact names only, no wildcard, no scheme; admin origins from the same list", () => {
  assert.deepEqual(replitHosts({}), []);
  assert.deepEqual(replitHosts({ REPLIT_DEV_DOMAIN: ` ${HOST.toUpperCase()} `, REPLIT_DOMAINS: `${HOST},bloodline.replit.app` }), [HOST, "bloodline.replit.app"]);
  assert.deepEqual(replitHosts({ REPLIT_DEV_DOMAIN: ".replit.dev", REPLIT_DOMAINS: "*.replit.dev,true,https://a.replit.dev,a.replit.dev/x,.a.b" }), []);
  assert.deepEqual(allowedOrigins("https://bloodline.agency", { REPLIT_DOMAINS: "bloodline.replit.app", REPLIT_DEV_DOMAIN: HOST }, true, 3000).sort(), [`https://${HOST}`, "https://bloodline.agency", "https://bloodline.replit.app"]);
});

test("Vite's own files are not page paths; pages and old URLs still are", () => {
  for (const p of ["/@vite/client", "/@react-refresh", "/@fs/home/x/App.tsx", "/src/App.tsx", "/node_modules/.vite/deps/chunk-ABC.js"]) assert.equal(isVitePath(p), true, p);
  for (const p of ["/", "/About-Us", "/src", "/services/", "/nl/src/x", "/sitemap_index.xml"]) assert.equal(isVitePath(p), false, p);
});

test("framing: only with REPLIT_DEV_DOMAIN in development, only Replit and that domain", () => {
  assert.equal(previewAncestors({}), undefined);
  assert.equal(previewAncestors({ REPLIT_DOMAINS: "bloodline.replit.app" }), undefined);
  const sockets = devSockets(3000, [HOST]);
  const csp = siteCsp({ nonce: "n", gtm: false, dev: { sockets, ancestors: previewAncestors({ REPLIT_DEV_DOMAIN: HOST }) } });
  assert.ok(csp.endsWith(`; frame-ancestors https://replit.com https://*.replit.com https://${HOST}`), csp);
  assert.match(csp, new RegExp(`connect-src 'self' ws://localhost:3000 ws://127\\.0\\.0\\.1:3000 wss://${HOST};`));
  assert.ok(siteCsp({ nonce: "n", gtm: false, dev: { sockets } }).endsWith("; frame-ancestors 'none'"));
  assert.ok(siteCsp({ nonce: "n", gtm: false }).endsWith("; frame-ancestors 'none'"));
});
