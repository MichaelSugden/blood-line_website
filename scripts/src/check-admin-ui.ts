// Admin app browser check (batch B6 part B): sign in and out, Editor and Admin flows, draft preview, keyboard use,
// axe, console errors and CSP violations, in Chromium, WebKit and Gecko, against a running production build.
// Usage: tsx src/check-admin-ui.ts <base-url> --server-log <file> [--engines chromium,webkit,firefox] [--shots <dir>]
//          [--front https://localhost:<port>]
//        tsx src/check-admin-ui.ts <base-url> --self-test
// --front starts a TLS front (self-signed, made at run time with openssl) that forwards to <base-url>; the browsers use
// it and the server must run with SITE_URL set to it. WebKit drops Secure cookies on http://localhost, so it signs in
// only through the front.
// The server logs at info level to <file> (invite links are read from it) and shares DATABASE_URL. Chromium runs from
// PLAYWRIGHT_CHROMIUM_PATH or the newest installed chromium_headless_shell build. Every password is generated at run
// time; users, items, media and redirects the check creates carry the run id and are removed at the end, also when the
// run stops early or is stopped by a signal (check-cleanup.ts). It writes to the database: never run it on production.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { request, type IncomingHttpHeaders } from "node:http";
import { createServer as createTlsServer, type Server as TlsServer } from "node:https";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { hashPassword, SESSION_COOKIE, XRW_VALUE } from "@workspace/api-server";
import { closeDb, getDb, loadRootEnv, schema } from "@workspace/db";
import { itemPath } from "@workspace/i18n";
import { eq, inArray, like } from "drizzle-orm";
import { type Browser, type BrowserContext, type BrowserType, chromium, firefox, type Page, webkit } from "playwright-core";
import sharp from "sharp";
import { accountEmail, accountPattern, assertRunning, Cleanup, installStopHandlers, isStopping, sweepLeftovers, track } from "./check-cleanup";

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Case = { name: string; fail: string[] };
type Engine = "chromium" | "webkit" | "firefox";
const ENGINES: Record<Engine, BrowserType> = { chromium, webkit, firefox };
const T = 30_000;

// ---------- HTTP (node side, no browser) ----------

type Res = { status: number; headers: IncomingHttpHeaders; text: string; json: Json };
// The Origin node-side writes send: the server's SITE_URL origin (the TLS front when there is one).
let ORIGIN = "";
function call(base: string, method: string, p: string, o: { json?: unknown; cookie?: string } = {}): Promise<Res> {
  const u = new URL(base + p);
  const headers: Record<string, string> = {};
  let payload: Buffer | undefined;
  if (method !== "GET") {
    headers.origin = ORIGIN || u.origin;
    headers["x-requested-with"] = XRW_VALUE;
    headers["content-type"] = "application/json";
    payload = Buffer.from(JSON.stringify(o.json ?? {}));
    headers["content-length"] = String(payload.byteLength);
  }
  if (o.cookie) headers.cookie = `${SESSION_COOKIE}=${o.cookie}`;
  return track(() => new Promise((resolve, reject) => {
    const req = request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers, timeout: 60_000 }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json: Json = null;
        if ((res.headers["content-type"] ?? "").includes("json") && text) json = JSON.parse(text);
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text, json });
      });
    });
    req.on("timeout", () => req.destroy(new Error(`timeout ${method} ${p}`)));
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  }));
}

async function apiLogin(base: string, email: string, password: string): Promise<string> {
  const r = await call(base, "POST", "/api/auth/login", { json: { email, password } });
  const c = [r.headers["set-cookie"] ?? []].flat().map((x) => new RegExp(`^${SESSION_COOKIE}=([^;]+)`).exec(x)?.[1]).find(Boolean);
  if (r.status !== 204 || !c) throw new Error(`API login for ${email} answered ${r.status}`);
  return c;
}

function linkFromLog(file: string, offset: number, userId: string, purpose: string): string | null {
  let link: string | null = null;
  for (const line of readFileSync(file, "utf8").slice(offset).split("\n")) {
    if (!line.includes('"auth-link"')) continue;
    try {
      const o = JSON.parse(line) as { event?: string; userId?: string; purpose?: string; link?: string };
      if (o.event === "auth-link" && o.userId === userId && o.purpose === purpose && o.link) link = o.link;
    } catch {
      // not a log line
    }
  }
  return link;
}

// TLS front on localhost: a self-signed certificate for this run, every request forwarded to the plain server.
function startFront(front: string, upstream: string): { server: TlsServer; dir: string } {
  const dir = mkdtempSync(path.join(os.tmpdir(), "check-ui-tls-"));
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(dir, "key.pem"), "-out", path.join(dir, "cert.pem"), "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });
  const up = new URL(upstream);
  const server = createTlsServer({ key: readFileSync(path.join(dir, "key.pem")), cert: readFileSync(path.join(dir, "cert.pem")) }, (req, res) => {
    const fwd = request({ hostname: up.hostname, port: up.port, path: req.url, method: req.method, headers: { ...req.headers, "x-forwarded-proto": "https" } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    fwd.on("error", () => {
      res.writeHead(502);
      res.end();
    });
    req.pipe(fwd);
  });
  server.listen(Number(new URL(front).port), "127.0.0.1");
  return { server, dir };
}

const genPassword = () => `${randomBytes(18).toString("base64url")}9a`;

// ---------- judges (each proved by a known-bad case in --self-test) ----------

export const judgeTrue = (label: string, ok: boolean, detail = ""): string[] => (ok ? [] : [`${label}${detail ? `: ${detail}` : ""}`]);

// The session cookie after sign-in (present, __Host- rules) and after sign-out (gone).
export type CookieView = { name: string; secure: boolean; httpOnly: boolean; sameSite: string; path: string; domain: string };
export function judgeSessionCookie(after: "in" | "out", cookies: CookieView[]): string[] {
  const c = cookies.find((x) => x.name === SESSION_COOKIE);
  if (after === "out") return c ? [`${SESSION_COOKIE} still set after sign-out`] : [];
  if (!c) return [`no ${SESSION_COOKIE} cookie after sign-in`];
  const f: string[] = [];
  if (!c.secure) f.push("cookie is not Secure");
  if (!c.httpOnly) f.push("cookie is not HttpOnly");
  if (c.sameSite !== "Strict") f.push(`cookie SameSite is ${c.sameSite}`);
  if (c.path !== "/") f.push(`cookie path is ${c.path}`);
  if (c.domain.startsWith(".")) f.push("cookie has a Domain attribute");
  return f;
}

// Admin-only navigation: none of the entries for an Editor, all of them for an Admin (floor: the nav itself rendered).
const ADMIN_NAV = ["Submissions", "Users", "Settings", "Audit log"];
export function judgeNav(role: "admin" | "editor", links: string[]): string[] {
  if (links.length < 8) return [`only ${links.length} navigation links found`];
  const present = ADMIN_NAV.filter((n) => links.includes(n));
  if (role === "editor") return present.map((n) => `Editor sees the Admin-only entry "${n}"`);
  return ADMIN_NAV.filter((n) => !present.includes(n)).map((n) => `Admin misses the entry "${n}"`);
}

// A public page shows (or no longer shows) a marker; the floor is the status the page must answer.
export function judgeMarker(label: string, r: { status: number; text: string }, marker: string, present: boolean, status = 200): string[] {
  if (r.status !== status) return [`${label}: status ${r.status}, want ${status}`];
  if (status !== 200) return [];
  if (present !== r.text.includes(marker)) return [`${label}: "${marker}" ${present ? "not on" : "still on"} the page`];
  return [];
}

// Draft preview: with a session the draft renders with the preview bar, noindex and private no-store; without one it
// is the normal answer (404 for a draft), never the draft, and still not cached.
export function judgePreview(signedIn: { status: number; text: string; headers: Record<string, string> }, anon: Res, title: string): string[] {
  const f: string[] = [];
  if (signedIn.status !== 200) f.push(`signed-in preview: status ${signedIn.status}`);
  if (!signedIn.text.includes(title)) f.push("signed-in preview does not show the draft");
  if (!signedIn.text.includes("Drafts and unpublished languages are shown")) f.push("no preview bar");
  if (!/noindex/.test(signedIn.headers["x-robots-tag"] ?? "")) f.push("signed-in preview has no noindex header");
  if (!/<meta name="robots" content="noindex/.test(signedIn.text)) f.push("signed-in preview has no robots meta noindex");
  if (!/private/.test(signedIn.headers["cache-control"] ?? "") || !/no-store/.test(signedIn.headers["cache-control"] ?? "")) f.push(`signed-in preview Cache-Control is ${signedIn.headers["cache-control"]}`);
  if (anon.status !== 404) f.push(`anonymous preview of a draft: status ${anon.status}, want 404`);
  if (anon.text.includes(title)) f.push("anonymous preview shows the draft");
  if (anon.text.includes("Drafts and unpublished languages are shown")) f.push("anonymous preview shows the preview bar");
  if (!/no-store/.test(String(anon.headers["cache-control"] ?? ""))) f.push(`anonymous preview Cache-Control is ${anon.headers["cache-control"]}`);
  return f;
}

// One hop: the source answers 301 to the target, and the target answers 200 itself.
export function judgeOneHop(first: { status: number; headers: IncomingHttpHeaders }, want: string, second: { status: number }): string[] {
  const f: string[] = [];
  if (first.status !== 301) f.push(`source status ${first.status}, want 301`);
  const loc = String(first.headers.location ?? "");
  if (!loc.endsWith(want)) f.push(`Location ${loc}, want ${want}`);
  if (second.status !== 200) f.push(`target status ${second.status}, want 200 (more than one hop)`);
  return f;
}

// The downloaded submissions export: byte order mark and header row (floor: a non-empty file).
export function judgeCsvFile(name: string, text: string): string[] {
  const f: string[] = [];
  if (!/^submissions-\d{4}-\d{2}-\d{2}\.csv$/.test(name)) f.push(`file name ${name}`);
  if (!text.startsWith("\uFEFF")) f.push("no byte order mark");
  if (!text.includes('"id","createdAt"')) f.push("no header row");
  return f;
}

// axe: no serious or critical violation; floor: axe ran and checked a real number of nodes.
export type AxeView = { violations: { id: string; impact: string | null; nodes: unknown[] }[]; passes: unknown[] };
export function judgeAxe(screen: string, r: AxeView): string[] {
  const f = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${screen}: ${v.id} (${v.impact}, ${v.nodes.length} nodes)`);
  if (r.passes.length < 10) f.push(`${screen}: axe passed only ${r.passes.length} rules (did it run?)`);
  return f;
}

// Console errors and CSP violations. The browser's own network line for a 401 from /api/auth/me while signed out is
// the API contract, so it is listed apart and not counted.
export type ConsoleLine = { text: string; url: string };
export const expectedNetworkLine = (l: ConsoleLine) => /Failed to load resource.*\b401\b/.test(l.text) && /\/api\/auth\/me$/.test(l.url);
export function judgeConsole(lines: ConsoleLine[], csp: string[]): string[] {
  return [...lines.filter((l) => !expectedNetworkLine(l)).map((l) => `console: ${l.text.slice(0, 160)} @ ${l.url}`), ...csp.map((v) => `CSP violation: ${v}`)];
}

// Keyboard: every stop shows the focus outline, and the target was reached. A box shadow does not count: the inputs
// carry one at rest, so it says nothing about focus.
export type FocusStop = { label: string; outline: string; outlineWidth: number };
export function judgeFocus(stops: FocusStop[], reached: boolean, target: string): string[] {
  const f = stops.filter((s) => s.outline === "none" || s.outlineWidth < 1).map((s) => `no visible focus on ${s.label}`);
  if (!reached) f.push(`${target} not reached by keyboard within ${stops.length} stops`);
  if (stops.length < 1) f.push("no focus stops recorded");
  return f;
}

// Ordering: the moved item changed position and the rest kept their order.
export function judgeOrder(before: string[], after: string[], moved: string, by: number): string[] {
  const i = before.indexOf(moved);
  const j = after.indexOf(moved);
  if (i < 0 || j < 0) return [`${moved} missing from the order`];
  if (j !== i + by) return [`${moved} at position ${j + 1}, want ${i + by + 1}`];
  if ([...before].sort().join() !== [...after].sort().join()) return ["the set of items changed"];
  return [];
}

// ---------- browser helpers ----------

function chromiumPath(): string | undefined {
  if (process.env.PLAYWRIGHT_CHROMIUM_PATH) return process.env.PLAYWRIGHT_CHROMIUM_PATH;
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH ?? path.join(os.homedir(), "Library/Caches/ms-playwright");
  try {
    const dirs = readdirSync(root).filter((d) => /^chromium_headless_shell-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const d of dirs) {
      for (const sub of readdirSync(path.join(root, d))) {
        const exe = path.join(root, d, sub, "chrome-headless-shell");
        try {
          if (statSync(exe).isFile()) return exe;
        } catch {
          // not this folder
        }
      }
    }
  } catch {
    // no cache folder
  }
  return undefined;
}

async function launch(engine: Engine): Promise<Browser> {
  // Signals are handled by the check's own clean-up, which closes the browser itself.
  const signals = { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false };
  return ENGINES[engine].launch(engine === "chromium" ? { executablePath: chromiumPath(), ...signals } : signals);
}

type Watch = { console: ConsoleLine[]; csp: string[]; network: ConsoleLine[] };
async function watched(browser: Browser, w: Watch, viewport = { width: 1440, height: 900 }): Promise<BrowserContext> {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, ignoreHTTPSErrors: true });
  await ctx.exposeBinding("__blCsp", (_src, v: string) => void w.csp.push(v));
  await ctx.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      (window as unknown as { __blCsp: (v: string) => void }).__blCsp(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`);
    });
  });
  ctx.on("page", (p) => attach(p, w));
  return ctx;
}
function attach(p: Page, w: Watch) {
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    const line = { text: m.text(), url: m.location().url };
    (expectedNetworkLine(line) ? w.network : w.console).push(line);
  });
  p.on("pageerror", (e) => w.console.push({ text: `page error: ${e.message}`, url: p.url() }));
}

const h1 = async (page: Page, text: string) => {
  await page.locator("h1", { hasText: text }).first().waitFor({ timeout: T });
};

async function signIn(page: Page, base: string, email: string, password: string) {
  await page.goto(`${base}/admin/sign-in`, { timeout: T });
  await h1(page, "Sign in");
  await page.fill("#f-email", email);
  await page.fill("#f-password", password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await h1(page, "Dashboard");
}

const navLinks = (page: Page) => page.locator('nav[aria-label="Admin"] a').allTextContents();

async function axeRun(page: Page): Promise<AxeView> {
  const req = createRequire(import.meta.url);
  const source = readFileSync(req.resolve("axe-core/axe.min.js"), "utf8");
  // Evaluated as a string, so the CSP (no inline script tags) does not block it.
  await page.evaluate(source);
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (ctx: unknown, opts: unknown) => Promise<AxeView> } }).axe;
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations", "passes"] });
    return { violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(() => 0) })), passes: r.passes.map(() => 0) };
  });
}

// Presses Tab (Alt+Tab in WebKit, which otherwise skips links) until the predicate holds, recording each stop.
async function tabTo(page: Page, engine: Engine, test: (el: { id: string; text: string; tag: string }) => boolean, max = 80, back = false): Promise<{ reached: boolean; stops: FocusStop[] }> {
  const key = `${engine === "webkit" ? "Alt+" : ""}${back ? "Shift+" : ""}Tab`;
  const stops: FocusStop[] = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    const s = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      return { id: el.id, text: (el.textContent ?? "").trim().slice(0, 40), tag: el.tagName.toLowerCase(), outline: cs.outlineStyle, outlineWidth: Number.parseFloat(cs.outlineWidth) || 0 };
    });
    if (!s) continue;
    stops.push({ label: `${s.tag}#${s.id || ""} "${s.text}"`, outline: s.outline, outlineWidth: s.outlineWidth });
    if (test(s)) return { reached: true, stops };
  }
  return { reached: false, stops };
}

const AXE_SCREENS: [string, string][] = [
  ["dashboard", "/admin/"],
  ["case studies list", "/admin/content/case-studies"],
  ["service editor", "SERVICE"],
  ["media library", "/admin/media"],
  ["media detail", "MEDIA"],
  ["pages", "/admin/pages"],
  ["page SEO editor", "/admin/pages/home"],
  ["redirects", "/admin/redirects"],
  ["submissions", "/admin/submissions"],
  ["users", "/admin/users"],
  ["settings", "/admin/settings"],
  ["audit log", "/admin/audit"],
  ["account", "/admin/account"],
];

// ---------- one engine ----------

// base: the server for node-side calls; web: the origin the browsers use (base, or the TLS front).
type Run = { base: string; web: string; log: string; run: string; engine: Engine; shots?: string; failDir?: string; cases: Case[] };

async function engineRun(r: Run): Promise<void> {
  const { base, web, engine, run } = r;
  const add = (name: string, fail: string[]) => {
    r.cases.push({ name: `${engine} | ${name}`, fail });
    console.log(`${fail.length ? "FAIL" : "PASS"} | ${engine} | ${name}${fail.length ? ` | ${fail.slice(0, 4).join("; ")}` : ""}`);
  };
  const db = getDb();
  const tag = `${run}-${engine.slice(0, 2)}`;
  const mail = (who: string) => accountEmail("ui", tag, who);
  const pw = { admin: genPassword(), editor: genPassword(), invitee: genPassword() };
  const created = { users: [] as string[], media: [] as string[], redirects: [] as string[], cases: [] as string[] };
  const w: Watch = { console: [], csp: [], network: [] };
  let adminApi = "";
  let svcItem: Json = null;
  let svcBefore: Json = null;
  let openBrowser: Browser | null = null;

  // Registered before the first row exists; runs at the end, on an error and on a stop signal (last added runs first).
  const clean = new Cleanup();
  clean.add("accounts", async () => {
    if (created.users.length) await db.delete(schema.users).where(inArray(schema.users.id, created.users));
    await db.delete(schema.users).where(like(schema.users.email, accountPattern("ui", tag)));
  });
  // Rows the run made but had not recorded when it stopped, found by the run's names.
  clean.add("rows by run name", async () => {
    const cases = await db.selectDistinct({ id: schema.caseStudyTranslations.caseStudyId }).from(schema.caseStudyTranslations).where(like(schema.caseStudyTranslations.slug, `check-ui-${tag}%`));
    if (cases.length) await db.delete(schema.caseStudies).where(inArray(schema.caseStudies.id, cases.map((c) => c.id)));
    await db.delete(schema.media).where(eq(schema.media.originalFilename, `check-ui-${tag}.png`));
    await db.delete(schema.redirects).where(like(schema.redirects.fromPath, `/check-ui-${tag}%`));
  });
  clean.add("rows made through the API", async () => {
    if (!adminApi) return;
    if (svcItem && svcBefore) {
      const cur = (await call(base, "GET", `/api/admin/services/${svcItem.id}`, { cookie: adminApi })).json;
      const body: Json = { ...svcBefore, version: cur.version };
      for (const l of ["en", "nl"]) delete body.translations[l].isPublished;
      const put = await call(base, "PUT", `/api/admin/services/${svcItem.id}`, { json: body, cookie: adminApi });
      if (put.status !== 200) console.log(`WARN | ${engine} | service not restored: ${put.status} ${put.text.slice(0, 200)}`);
      if (cur.status !== "published") await call(base, "POST", `/api/admin/services/${svcItem.id}/publish`, { json: { version: put.json?.version ?? cur.version }, cookie: adminApi });
    }
    // Through the API (media files go too); straight from the table when the API refuses.
    const remove = async (p: string, fromTable: () => Promise<unknown>) => {
      const res = await call(base, "DELETE", p, { cookie: adminApi });
      if (res.status >= 300 && res.status !== 404) {
        console.log(`WARN | ${engine} | DELETE ${p} answered ${res.status}; row removed from the table`);
        await fromTable();
      }
    };
    for (const id of created.cases) await remove(`/api/admin/case-studies/${id}`, () => db.delete(schema.caseStudies).where(eq(schema.caseStudies.id, id)));
    for (const id of created.media) await remove(`/api/admin/media/${id}`, () => db.delete(schema.media).where(eq(schema.media.id, id)));
    for (const id of created.redirects) await remove(`/api/admin/redirects/${id}`, () => db.delete(schema.redirects).where(eq(schema.redirects.id, id)));
    await call(base, "POST", "/api/auth/logout", { cookie: adminApi });
  });
  clean.add("browser", async () => {
    await openBrowser?.close();
    // A save the page sent just before has time to finish on the server.
    await new Promise((r) => setTimeout(r, 1000));
  });

  const mkUser = async (who: string, role: "admin" | "editor", password: string) => {
    const passwordHash = await hashPassword(password);
    assertRunning("account");
    const [u] = await track(() => db.insert(schema.users).values({ email: mail(who), name: `Check ${who}`, role, status: "active", passwordHash, passwordChangedAt: new Date() }).returning({ id: schema.users.id }));
    created.users.push(u!.id);
    return u!.id;
  };
  try {
    await mkUser("admin", "admin", pw.admin);
    await mkUser("editor", "editor", pw.editor);
    adminApi = await apiLogin(base, mail("admin"), pw.admin);

    // The service the Editor edits, and its record to restore at the end.
    const services = await call(base, "GET", "/api/admin/services?pageSize=100", { cookie: adminApi });
    svcItem = (services.json?.items as Json[] | undefined)?.find((i) => i.status === "published" && i.translations?.en?.isPublished && i.translations?.nl?.isPublished) ?? null;
    svcBefore = svcItem ? (await call(base, "GET", `/api/admin/services/${svcItem.id}`, { cookie: adminApi })).json : null;

    assertRunning("browser");
    const browser = await launch(engine);
    openBrowser = browser;
    try {
      // ---------- sign in and out ----------
      {
        const ctx = await watched(browser, w);
        const page = await ctx.newPage();
        await page.goto(`${web}/admin/content/posts`, { timeout: T });
        await h1(page, "Sign in");
        const redirected = page.url().includes("/admin/sign-in?next=");
        await page.fill("#f-email", mail("editor"));
        await page.fill("#f-password", pw.editor);
        await page.getByRole("button", { name: "Sign in" }).click();
        await h1(page, "Blog posts");
        const inCookies = await ctx.cookies();
        await page.getByRole("button", { name: "Sign out" }).click();
        await h1(page, "Sign in");
        const outCookies = await ctx.cookies();
        const after = await page.evaluate(() => fetch("/api/auth/me").then((x) => x.status));
        add("sign in returns to the asked screen, sign out ends the session", [
          ...judgeTrue("not sent to sign-in with next", redirected, page.url()),
          ...judgeSessionCookie("in", inCookies as CookieView[]),
          ...judgeSessionCookie("out", outCookies as CookieView[]),
          ...judgeTrue("session still valid after sign-out", after === 401, String(after)),
        ]);
        await ctx.close();
      }

      // ---------- Editor ----------
      {
        const ctx = await watched(browser, w);
        const page = await ctx.newPage();
        await signIn(page, web, mail("editor"), pw.editor);
        add("Editor sees no Admin-only navigation", judgeNav("editor", await navLinks(page)));
        await page.goto(`${web}/admin/users`, { timeout: T });
        await h1(page, "No access");
        const usersShown = await page.locator("text=Invite a user").count();
        await page.goto(`${web}/admin/settings`, { timeout: T });
        await h1(page, "No access");
        add("a forced Admin URL shows the no-access screen", judgeTrue("the users screen rendered for an Editor", usersShown === 0));

        if (!svcItem || !svcBefore) add("Editor edits a service in both languages and publishes it", ["no published bilingual service to edit"]);
        else {
          const marker = `Check ${tag}`;
          const en = itemPath("service", "en", svcBefore.translations.en.slug);
          const nl = itemPath("service", "nl", svcBefore.translations.nl.slug);
          await page.goto(`${web}/admin/`, { timeout: T });
          await h1(page, "Dashboard");
          await page.locator('nav[aria-label="Admin"] a', { hasText: "Services" }).click();
          await h1(page, "Services");
          await page.locator("main table a", { hasText: String(svcItem.title || svcItem.translations.en.title) }).first().click();
          await page.locator("#f-en-subtitle").waitFor({ timeout: T });
          await page.fill("#f-en-subtitle", `${svcBefore.translations.en.subtitle} ${marker} EN`);
          await page.getByRole("tab", { name: /Dutch/ }).click();
          await page.fill("#f-nl-subtitle", `${svcBefore.translations.nl.subtitle} ${marker} NL`);
          await page.getByRole("button", { name: "Save changes" }).click();
          await page.locator('[role="status"]', { hasText: /^Saved\.$/ }).waitFor({ timeout: T });
          const liveEn = await call(base, "GET", en);
          const liveNl = await call(base, "GET", nl);
          await page.getByRole("button", { name: "Unpublish" }).click();
          await page.locator('[role="status"]', { hasText: "Unpublished" }).waitFor({ timeout: T });
          const offEn = await call(base, "GET", en);
          await page.getByRole("button", { name: "Publish", exact: true }).click();
          await page.locator('[role="status"]', { hasText: /^Published\.$/ }).waitFor({ timeout: T });
          const backEn = await call(base, "GET", en);
          const backNl = await call(base, "GET", nl);
          add("Editor edits a service in both languages and publishes it", [
            ...judgeMarker("English page after save", liveEn, `${marker} EN`, true),
            ...judgeMarker("Dutch page after save", liveNl, `${marker} NL`, true),
            ...judgeMarker("English page after unpublish", offEn, marker, false, 404),
            ...judgeMarker("English page after publish", backEn, `${marker} EN`, true),
            ...judgeMarker("Dutch page after publish", backNl, `${marker} NL`, true),
          ]);
        }
        await ctx.close();
      }

      // ---------- Admin ----------
      const ctx = await watched(browser, w);
      const page = await ctx.newPage();
      await signIn(page, web, mail("admin"), pw.admin);
      add("Admin sees the Admin navigation", judgeNav("admin", await navLinks(page)));

      // Invite: the link from the server log opens the accept screen and creates the account.
      {
        await page.locator('nav[aria-label="Admin"] a', { hasText: "Users" }).click();
        await h1(page, "Users");
        await page.getByRole("button", { name: "Invite a user" }).click();
        const off = statSync(r.log).size;
        await page.fill("#f-email", mail("invitee"));
        await page.fill("#f-name", "Check invitee");
        await page.getByRole("button", { name: "Send invitation" }).click();
        await page.locator('[role="status"]', { hasText: "is invited." }).waitFor({ timeout: T });
        const [u] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, mail("invitee")));
        if (u) created.users.push(u.id);
        let link: string | null = null;
        for (let i = 0; i < 20 && !link; i++) {
          link = u ? linkFromLog(r.log, off, u.id, "invite") : null;
          if (!link) await new Promise((s) => setTimeout(s, 250));
        }
        const fail: string[] = judgeTrue("invite link in the server log", Boolean(link));
        if (link) {
          const ictx = await watched(browser, w);
          const ip = await ictx.newPage();
          await ip.goto(link.replace(/^https?:\/\/[^/]+/, web), { timeout: T });
          await h1(ip, "Accept your invitation");
          await ip.fill("#f-name", "Check invitee");
          await ip.fill("#f-password", pw.invitee);
          await ip.fill("#f-confirm", pw.invitee);
          await ip.getByRole("button", { name: "Create my account" }).click();
          await h1(ip, "Dashboard");
          const me: Json = await ip.evaluate(() => fetch("/api/auth/me").then((x) => x.json()));
          fail.push(...judgeTrue("the invitee is signed in as an Editor", me?.email === mail("invitee") && me?.role === "editor", JSON.stringify(me)));
          await ictx.close();
        }
        add("Admin invites a user who accepts from the logged link", fail);
      }

      // Upload with alt text in both languages.
      const file = `check-ui-${tag}.png`;
      let mediaId: string | null = null;
      {
        const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: { r: randomBytes(1)[0]!, g: 90, b: 160 } } }).png().toBuffer();
        await page.locator('nav[aria-label="Admin"] a', { hasText: "Media library" }).click();
        await h1(page, "Media library");
        await page.getByRole("button", { name: "Upload image" }).click();
        await page.setInputFiles("#f-file", { name: file, mimeType: "image/png", buffer: png });
        await page.fill("#f-altEn", `Check image ${tag}`);
        await page.fill("#f-altNl", `Controlebeeld ${tag}`);
        await page.getByRole("button", { name: "Upload", exact: true }).click();
        await h1(page, file);
        mediaId = page.url().split("/").pop() ?? null;
        if (mediaId) created.media.push(mediaId);
        const m = mediaId ? (await call(base, "GET", `/api/admin/media/${mediaId}`, { cookie: adminApi })).json : null;
        add("Admin uploads an image with alt text in both languages", [
          ...judgeTrue("media item stored", Boolean(m?.id)),
          ...judgeTrue("English alt text stored", m?.altEn === `Check image ${tag}`, m?.altEn),
          ...judgeTrue("Dutch alt text stored", m?.altNl === `Controlebeeld ${tag}`, m?.altNl),
        ]);
      }

      // Case study: a draft (made through the API from a published one) gets the image attached, is previewed, published.
      {
        const list = await call(base, "GET", "/api/admin/case-studies?pageSize=100", { cookie: adminApi });
        const src = (list.json?.items as Json[]).find((i) => i.status === "published");
        const full = (await call(base, "GET", `/api/admin/case-studies/${src.id}`, { cookie: adminApi })).json;
        const title = `Check case ${tag}`;
        const slugs = { en: `check-ui-${tag}`, nl: `check-ui-${tag}-nl` };
        const body: Json = { ...full, clientName: `Check client ${tag}`, showOnHome: false };
        for (const k of ["id", "status", "sortOrder", "createdAt", "updatedAt", "createdBy", "updatedBy", "version"]) delete body[k];
        for (const l of ["en", "nl"] as const) {
          const { isPublished: _p, ...tr } = full.translations[l];
          body.translations[l] = { ...tr, slug: slugs[l], title: `${title} ${l}`, cardTitle: `${title} ${l}` };
        }
        const made = await call(base, "POST", "/api/admin/case-studies", { json: body, cookie: adminApi });
        const fail: string[] = judgeTrue("draft case study created", made.status === 201, `${made.status} ${made.text.slice(0, 200)}`);
        if (made.status === 201) {
          const id = made.json.id as string;
          created.cases.push(id);
          const pathEn = itemPath("caseStudy", "en", slugs.en);
          await page.goto(`${web}/admin/content/case-studies/${id}`, { timeout: T });
          await page.locator("#f-cardMediaId").waitFor({ timeout: T });
          await page.locator("#f-cardMediaId").click();
          const dialog = page.locator("dialog[open]");
          await dialog.getByLabel("Search by file name or alt text").fill(file);
          await dialog.locator("button", { hasText: file }).first().click();
          await page.locator("dialog[open]").waitFor({ state: "detached", timeout: T });
          await page.getByRole("button", { name: "Save changes" }).click();
          await page.locator('[role="status"]', { hasText: /^Saved\.$/ }).waitFor({ timeout: T });
          const stored = (await call(base, "GET", `/api/admin/case-studies/${id}`, { cookie: adminApi })).json;
          fail.push(...judgeTrue("the uploaded image is the card image", stored?.cardMediaId === mediaId, stored?.cardMediaId));

          // Preview of the draft: signed in through the edit screen link, anonymous through plain HTTP.
          const href = (await page.getByRole("link", { name: /Preview English/ }).getAttribute("href")) ?? "";
          fail.push(...judgeTrue("the edit screen links the preview", href === `${pathEn}?preview=1`, href));
          const pp = await ctx.newPage();
          const resp = await pp.goto(web + href, { timeout: T });
          const signedIn = { status: resp?.status() ?? 0, text: await pp.content(), headers: (await resp?.allHeaders()) ?? {} };
          await pp.close();
          const anon = await call(base, "GET", `${pathEn}?preview=1`);
          add("preview shows the draft only with a session", judgePreview(signedIn, anon, `${title} en`));

          await page.getByRole("button", { name: "Publish", exact: true }).click();
          await page.locator('[role="status"]', { hasText: /^Published\.$/ }).waitFor({ timeout: T });
          const live = await call(base, "GET", pathEn);
          const overview = await call(base, "GET", "/case-studies/");
          const media = mediaId ? (await call(base, "GET", `/api/admin/media/${mediaId}`, { cookie: adminApi })).json : null;
          const urls: string[] = media ? [media.url, ...media.variants.map((v: Json) => v.url)].map((u: string) => new URL(u, base).pathname) : [];
          fail.push(...judgeMarker("published case study page", live, `${title} en`, true));
          fail.push(...judgeTrue("the attached image is on the case studies overview", urls.some((u) => overview.text.includes(u)), urls[0]));
        }
        add("Admin attaches the image and publishes a case study", fail);
      }

      // Redirect created in the screen and followed in one hop.
      {
        const from = `/check-ui-${tag}-old/`;
        await page.goto(`${web}/admin/redirects`, { timeout: T });
        await h1(page, "Redirects");
        await page.getByRole("button", { name: "New redirect" }).click();
        await page.fill("#f-fromPath", from);
        await page.fill("#f-toPath", "/contact/");
        await page.locator("dialog[open]").getByRole("button", { name: "Save" }).click();
        await page.locator('[role="status"]', { hasText: `Saved: ${from}` }).waitFor({ timeout: T });
        const rows = await db.select({ id: schema.redirects.id }).from(schema.redirects).where(eq(schema.redirects.fromPath, from));
        created.redirects.push(...rows.map((x) => x.id));
        const first = await call(base, "GET", from);
        const second = await call(base, "GET", String(first.headers.location ?? "/missing/").replace(/^https?:\/\/[^/]+/, ""));
        await page.fill('input[placeholder="/old-page/"]', from);
        await page.getByRole("button", { name: "Test", exact: true }).click();
        const tool = page.locator('[role="status"]', { hasText: "301 redirect to /contact/" });
        await tool.waitFor({ timeout: T });
        add("Admin creates a redirect that answers in one hop", judgeOneHop(first, "/contact/", second));
      }

      // Submissions export downloads a CSV.
      {
        await page.goto(`${web}/admin/submissions`, { timeout: T });
        await h1(page, "Submissions");
        const [dl] = await Promise.all([page.waitForEvent("download", { timeout: T }), page.getByRole("link", { name: "Export CSV" }).click()]);
        const p = await dl.path();
        add("Admin exports submissions as CSV", judgeCsvFile(dl.suggestedFilename(), p ? readFileSync(p, "utf8") : ""));
      }

      // axe and screenshots (Chromium) on each main screen.
      if (engine === "chromium") {
        const fails: string[] = [];
        const summary: string[] = [];
        for (const [name, route] of AXE_SCREENS) {
          const url = route === "SERVICE" ? `/admin/content/services/${svcItem?.id}` : route === "MEDIA" ? `/admin/media/${mediaId}` : route;
          await page.setViewportSize({ width: 1440, height: 900 });
          await page.goto(web + url, { timeout: T });
          await page.locator("h1").first().waitFor({ timeout: T });
          await page.waitForLoadState("networkidle", { timeout: T }).catch(() => undefined);
          const res = await axeRun(page);
          fails.push(...judgeAxe(name, res));
          summary.push(`${name} ${res.violations.length}v/${res.passes.length}p`);
          if (r.shots) {
            const slug = name.replace(/\s+/g, "-");
            await page.screenshot({ path: path.join(r.shots, `${slug}-1440.png`), fullPage: true });
            await page.setViewportSize({ width: 390, height: 844 });
            await page.waitForTimeout(150);
            await page.screenshot({ path: path.join(r.shots, `${slug}-390.png`), fullPage: true });
          }
        }
        console.log(`axe | ${summary.join(", ")}`);
        add(`axe finds no serious or critical issue on ${AXE_SCREENS.length} screens`, fails);
        await page.setViewportSize({ width: 1440, height: 900 });
      }
      await ctx.close();

      // Signed-out screens: axe on sign-in and the Editor's no-access screen; screenshots.
      if (engine === "chromium") {
        const c2 = await watched(browser, w);
        const p2 = await c2.newPage();
        await p2.goto(`${web}/admin/sign-in`, { timeout: T });
        await h1(p2, "Sign in");
        const fails = judgeAxe("sign in", await axeRun(p2));
        if (r.shots) {
          await p2.screenshot({ path: path.join(r.shots, "sign-in-1440.png"), fullPage: true });
          await p2.setViewportSize({ width: 390, height: 844 });
          await p2.screenshot({ path: path.join(r.shots, "sign-in-390.png"), fullPage: true });
          await p2.setViewportSize({ width: 1440, height: 900 });
        }
        await signIn(p2, web, mail("editor"), pw.editor);
        await p2.goto(`${web}/admin/users`, { timeout: T });
        await h1(p2, "No access");
        fails.push(...judgeAxe("no access", await axeRun(p2)));
        if (r.shots) await p2.screenshot({ path: path.join(r.shots, "no-access-1440.png"), fullPage: true });
        add("axe finds no serious or critical issue on sign in and no access", fails);
        await c2.close();
      }

      // ---------- keyboard only ----------
      {
        const kctx = await watched(browser, w);
        const kp = await kctx.newPage();
        await kp.goto(`${web}/admin/sign-in`, { timeout: T });
        await h1(kp, "Sign in");
        const toEmail = await tabTo(kp, engine, (e) => e.id === "f-email", 10);
        await kp.keyboard.type(mail("editor"));
        const toPw = await tabTo(kp, engine, (e) => e.id === "f-password", 3);
        await kp.keyboard.type(pw.editor);
        await kp.keyboard.press("Enter");
        await h1(kp, "Dashboard");
        add("keyboard sign-in", judgeFocus([...toEmail.stops, ...toPw.stops], toEmail.reached && toPw.reached, "the sign-in fields"));

        // One edit by keyboard: the account name.
        const toAccount = await tabTo(kp, engine, (e) => e.tag === "a" && e.text === "Account", 80, true);
        await kp.keyboard.press("Enter");
        await h1(kp, "Account");
        const toName = await tabTo(kp, engine, (e) => e.id === "f-name", 20);
        await kp.keyboard.press("ControlOrMeta+a");
        await kp.keyboard.type(`Check keyboard ${tag}`);
        const toSave = await tabTo(kp, engine, (e) => e.tag === "button" && e.text === "Save name", 3);
        await kp.keyboard.press("Enter");
        await kp.locator('[role="status"]', { hasText: "Your name is saved." }).waitFor({ timeout: T }).catch(() => undefined);
        const [me] = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.email, mail("editor")));
        add("keyboard edit of the account name", [
          ...judgeFocus([...toAccount.stops, ...toName.stops, ...toSave.stops], toAccount.reached && toName.reached && toSave.reached, "Account, name and Save"),
          ...judgeTrue("name saved", me?.name === `Check keyboard ${tag}`, me?.name),
        ]);

        // Ordering without dragging: Move down on the first label, then Move up to restore.
        const labels = async () => ((await call(base, "GET", "/api/admin/labels?pageSize=100", { cookie: adminApi })).json.items as Json[]).map((x) => x.id as string);
        const before = await labels();
        await kp.goto(`${web}/admin/content/labels`, { timeout: T });
        await h1(kp, "Labels");
        await kp.locator("main table").waitFor({ timeout: T });
        const first = before[0]!;
        const toDown = await tabTo(kp, engine, (e) => e.id === `move-down-${first}`, 40);
        await kp.keyboard.press("Enter");
        await kp.locator('[role="status"]', { hasText: "moved to position 2" }).waitFor({ timeout: T }).catch(() => undefined);
        await kp.waitForTimeout(500);
        const moved = await labels();
        const focusKept = await kp.evaluate((id) => document.activeElement?.id === `move-down-${id}`, first);
        const toUp = await tabTo(kp, engine, (e) => e.id === `move-up-${first}`, 6, true);
        await kp.keyboard.press("Enter");
        await kp.waitForTimeout(500);
        const restored = await labels();
        add("keyboard ordering moves a label and moves it back", [
          ...judgeFocus([...toDown.stops, ...toUp.stops], toDown.reached && toUp.reached, "Move down and Move up"),
          ...judgeOrder(before, moved, first, 1),
          ...judgeTrue("focus stays on the Move down button of the moved row", focusKept),
          ...judgeOrder(moved, restored, first, -1),
        ]);
        await kctx.close();
      }
    } catch (e) {
      // Where each open page stood when the run stopped, with a screenshot, for the developer.
      const dir = r.failDir ?? os.tmpdir();
      let n = 0;
      for (const p of browser.contexts().flatMap((c) => c.pages())) {
        const file = path.join(dir, `stopped-${engine}-${++n}.png`);
        await p.screenshot({ path: file }).catch(() => undefined);
        console.log(`STOPPED | ${engine} | page ${n} at ${p.url()} | ${file}`);
      }
      throw e;
    }
  } finally {
    // Clean-up through the API and the database, then the console and CSP verdict for the whole engine run.
    await clean.run();
  }
  console.log(`network | ${engine} | ${w.network.length} expected 401 lines from /api/auth/me while signed out`);
  add("no console errors and no CSP violations", judgeConsole(w.console, w.csp));
}

// ---------- self-test ----------

async function selfTest(base: string, engines: Engine[]): Promise<number> {
  const cases: Case[] = [];
  const plant = (name: string, fail: string[]) => cases.push({ name, fail });
  const cookie = (o: Partial<CookieView>): CookieView => ({ name: SESSION_COOKIE, secure: true, httpOnly: true, sameSite: "Strict", path: "/", domain: "localhost", ...o });
  const res = (status: number, text = "", headers: IncomingHttpHeaders = {}): Res => ({ status, headers, text, json: null });
  const navAll = ["Dashboard", "Case studies", "Blog posts", "Services", "Team members", "Labels", "Locations", "Client logos", "Media library", "Pages and SEO", "Redirects"];

  plant("cookie judge: no cookie after sign-in", judgeSessionCookie("in", []));
  plant("cookie judge: SameSite Lax and not Secure", judgeSessionCookie("in", [cookie({ sameSite: "Lax", secure: false })]));
  plant("cookie judge: cookie left after sign-out", judgeSessionCookie("out", [cookie({})]));
  plant("nav judge: Editor sees Users", judgeNav("editor", [...navAll, "Users"]));
  plant("nav judge: Admin misses Audit log", judgeNav("admin", [...navAll, "Submissions", "Users", "Settings"]));
  plant("nav judge: empty navigation (floor)", judgeNav("editor", []));
  plant("marker judge: marker missing from the public page", judgeMarker("x", res(200, "<p>old</p>"), "Check", true));
  plant("marker judge: unpublished page still answers 200", judgeMarker("x", res(200, "<p>x</p>"), "Check", false, 404));
  const goodPreview = { status: 200, text: 'Check case <meta name="robots" content="noindex, nofollow"> Drafts and unpublished languages are shown', headers: { "x-robots-tag": "noindex, nofollow", "cache-control": "private, no-store" } };
  plant("preview judge: draft shown without a session", judgePreview(goodPreview, res(200, "Check case", { "cache-control": "private, no-store" }), "Check case"));
  plant("preview judge: signed-in preview cacheable and indexable", judgePreview({ ...goodPreview, text: "Check case Drafts and unpublished languages are shown", headers: { "cache-control": "no-cache" } }, res(404, "", { "cache-control": "private, no-store" }), "Check case"));
  plant("one-hop judge: the target redirects again", judgeOneHop(res(301, "", { location: "/contact/" }), "/contact/", res(301)));
  plant("CSV judge: no byte order mark and no header", judgeCsvFile("submissions-2026-12-18.csv", "id,createdAt\n"));
  plant("axe judge: a serious violation", judgeAxe("x", { violations: [{ id: "color-contrast", impact: "serious", nodes: [0] }], passes: Array(20).fill(0) }));
  plant("axe judge: axe did not run (floor)", judgeAxe("x", { violations: [], passes: [] }));
  plant("console judge: a script error", judgeConsole([{ text: "TypeError: x is undefined", url: "/admin/assets/a.js" }], []));
  plant("console judge: a 401 from another API route is not excused", judgeConsole([{ text: "Failed to load resource: the server responded with a status of 401", url: "http://x/api/admin/users" }], []));
  plant("console judge: a CSP violation", judgeConsole([], ["style-src inline"]));
  plant("focus judge: a stop with no visible focus", judgeFocus([{ label: "input", outline: "none", outlineWidth: 0 }], true, "x"));
  plant("focus judge: target not reached", judgeFocus([{ label: "a", outline: "solid", outlineWidth: 2 }], false, "x"));
  plant("order judge: nothing moved", judgeOrder(["a", "b", "c"], ["a", "b", "c"], "a", 1));

  // Real browsers: axe finds a planted contrast failure, the CSP listener catches a planted inline style, and the
  // focus reader sees a control whose outline was removed.
  for (const engine of engines) {
    const w: Watch = { console: [], csp: [], network: [] };
    const browser = await launch(engine);
    try {
      const ctx = await watched(browser, w);
      const page = await ctx.newPage();
      await page.goto(`${base}/admin/sign-in`, { timeout: T });
      await h1(page, "Sign in");
      await page.evaluate(() => {
        const p = document.createElement("p");
        p.textContent = "Low contrast planted text";
        p.style.color = "#bbbbbb";
        p.style.background = "#ffffff";
        document.querySelector("main")?.append(p);
        const s = document.createElement("style");
        s.textContent = "#f-email:focus-visible { outline: none !important; }";
        document.head.append(s);
      });
      await page.waitForTimeout(300);
      if (engine === "chromium") plant(`${engine} axe: planted low-contrast text`, judgeAxe("planted", await axeRun(page)));
      plant(`${engine} CSP listener: planted style element`, judgeConsole([], w.csp));
      await page.evaluate(() => {
        (document.getElementById("f-email") as HTMLElement).style.outline = "none";
      });
      const t = await tabTo(page, engine, (e) => e.id === "f-email", 10);
      plant(`${engine} focus reader: outline removed on the email field`, judgeFocus(t.stops.slice(-1), t.reached, "email"));
      await ctx.close();
    } finally {
      await browser.close();
    }
  }

  const DECLARED = 20 + engines.length * 2 + (engines.includes("chromium") ? 1 : 0);
  let missed = 0;
  for (const { name, fail } of cases) {
    console.log(`${fail.length ? "caught" : "MISSED"} | ${name} | ${fail[0] ?? "no failure"}`);
    if (!fail.length) missed++;
  }
  if (cases.length !== DECLARED) {
    console.log(`ERROR | ${cases.length} known-bad cases ran, declared ${DECLARED}`);
    return 2;
  }
  console.log(missed ? `SELF-TEST FAIL | ${missed} of ${DECLARED} known-bad cases passed` : `SELF-TEST PASS | ${DECLARED} of ${DECLARED} known-bad cases caught`);
  return missed ? 1 : 0;
}

// ---------- main ----------

const PER_ENGINE = 15;
const CHROMIUM_EXTRA = 2;

async function main(): Promise<number> {
  loadRootEnv();
  const args = process.argv.slice(2);
  const base = (args.find((a) => /^https?:\/\//.test(a)) ?? "").replace(/\/$/, "");
  const opt = (n: string) => {
    const i = args.indexOf(n);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const engines = (opt("--engines") ?? "chromium,webkit,firefox").split(",").filter((e): e is Engine => e in ENGINES);
  const log = opt("--server-log");
  const shots = opt("--shots");
  if (!base || (!log && !args.includes("--self-test"))) {
    console.error("usage: tsx src/check-admin-ui.ts <base-url> --server-log <file> [--engines chromium,webkit,firefox] [--shots <dir>] [--front https://localhost:<port>] [--self-test]");
    return 2;
  }
  if (args.includes("--self-test")) return selfTest(base, engines);
  installStopHandlers();
  await sweepLeftovers();
  if (shots) mkdirSync(shots, { recursive: true });
  const frontUrl = opt("--front")?.replace(/\/$/, "");
  const front = frontUrl ? startFront(frontUrl, base) : null;
  // The front's key folder goes on every exit path.
  const frontClean = new Cleanup();
  if (front) frontClean.add("TLS front", async () => {
    front.server.closeAllConnections();
    front.server.close();
    rmSync(front.dir, { recursive: true, force: true });
  });
  const web = frontUrl ?? base;
  ORIGIN = web;
  console.log(`browsers use ${web}${front ? ` (TLS front to ${base})` : ""}`);
  const run = randomBytes(3).toString("hex");
  const cases: Case[] = [];
  const results: string[] = [];
  for (const engine of engines) {
    if (isStopping()) break;
    const before = cases.length;
    try {
      await engineRun({ base, web, log: log!, run, engine, shots: engine === "chromium" ? shots : undefined, failDir: shots, cases });
    } catch (e) {
      cases.push({ name: `${engine} | run stopped`, fail: [(e as Error).message.split("\n")[0]!] });
      console.log(`FAIL | ${engine} | run stopped | ${(e as Error).message.split("\n").slice(0, 3).join(" ")}`);
    }
    const mine = cases.slice(before);
    const declared = PER_ENGINE + (engine === "chromium" ? CHROMIUM_EXTRA : 0);
    const failed = mine.filter((c) => c.fail.length).length;
    const verdict = mine.length !== declared ? `FAIL | ${mine.length} cases ran, declared ${declared}` : failed ? `FAIL | ${failed} of ${declared} cases` : `PASS | ${declared} of ${declared} cases`;
    results.push(`${engine} ${verdict}`);
  }
  await frontClean.run();
  for (const line of results) console.log(`ENGINE ${line}`);
  const bad = results.filter((l) => l.includes(" FAIL ")).length;
  console.log(bad ? `RESULT FAIL | ${bad} of ${engines.length} engines` : `RESULT PASS | ${engines.length} of ${engines.length} engines`);
  return bad ? 1 : 0;
}

// After a stop signal the signal handler finishes the clean-up and sets the exit code.
main()
  .then(async (code) => {
    if (isStopping()) return;
    await closeDb();
    process.exit(code);
  })
  .catch(async (e: unknown) => {
    if (isStopping()) return;
    console.log(`ERROR | ${(e as Error).stack ?? (e as Error).message}`);
    await closeDb();
    process.exit(2);
  });
