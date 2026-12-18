// Public site in real browsers (fix round 1): hydration under the page CSP, consent and GTM, generate_lead and the
// click events, the menu drawer by keyboard, the language switch name (axe) and image aspect ratios, in Chromium,
// WebKit and Gecko, against two running production builds.
// Usage: tsx src/check-public-ui.ts <base-url> --gtm <url> [--engines chromium,webkit,firefox]
//        tsx src/check-public-ui.ts <base-url> --gtm <url> --self-test [--engines ...]
// <base-url>: a server with SITE_INDEXABLE unset (GTM off). --gtm: a server with SITE_INDEXABLE=true and a test
// GTM_ID (GTM-TEST000). No request ever reaches Google: every Google host is routed to a local stub gtm.js that only
// records its loads and the data layer, and a run fails if any Google request is answered by anything else. Both
// servers share DATABASE_URL with this check, which deletes the contact submissions it creates (public-ui-<run id>).
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { closeDb, getDb, loadRootEnv, schema } from "@workspace/db";
import { like } from "drizzle-orm";
import { type Browser, type BrowserContext, type BrowserType, chromium, firefox, type Page, webkit } from "playwright-core";

type Engine = "chromium" | "webkit" | "firefox";
const ENGINES: Record<Engine, BrowserType> = { chromium, webkit, firefox };
const T = 30_000;
const RUN = randomBytes(4).toString("hex");
// Every Google tag, analytics and ads host (analytics.google.com falls under google.<tld>).
const GOOGLE = /(^|\.)(googletagmanager\.com|google-analytics\.com|google\.[a-z.]+|doubleclick\.net|googlesyndication\.com|googleadservices\.com|gstatic\.com)$/;
const isGoogle = (url: string) => {
  try {
    return GOOGLE.test(new URL(url).hostname);
  } catch {
    return false;
  }
};
const STUB_HEADER = "x-bl-stub";
// Stand-in for gtm.js: counts its loads and keeps a copy of every data layer entry; sends nothing anywhere.
const STUB_JS =
  "(function(){var w=window;w.__blStubLoads=(w.__blStubLoads||0)+1;var d=w.dataLayer=w.dataLayer||[];" +
  "w.__blStubSeen=d.slice();var p=d.push;d.push=function(){for(var i=0;i<arguments.length;i++)w.__blStubSeen.push(arguments[i]);return p.apply(d,arguments)};})();";

// Requests a GA4 tag sends with Google Signals on, beside its standard collect calls (QA2-m1). The stub container sends
// them on request; the page CSP must let each one through to the stub.
export const SIGNALS: { kind: "fetch" | "img"; url: string }[] = [
  { kind: "fetch", url: "https://region1.google-analytics.com/g/collect?v=2&tid=G-QATEST&en=page_view" },
  { kind: "fetch", url: "https://region1.analytics.google.com/g/collect?v=2&tid=G-QATEST&en=page_view" },
  { kind: "fetch", url: "https://stats.g.doubleclick.net/g/collect?v=2&tid=G-QATEST" },
  { kind: "fetch", url: "https://www.google.com/ccm/collect?tid=G-QATEST" },
  { kind: "fetch", url: "https://pagead2.googlesyndication.com/ccm/collect?tid=G-QATEST" },
  { kind: "img", url: "https://stats.g.doubleclick.net/r/collect?v=1&tid=G-QATEST" },
  { kind: "img", url: "https://www.google.com/ads/ga-audiences?v=1&tid=G-QATEST" },
  { kind: "img", url: "https://www.google.nl/ads/ga-audiences?v=1&tid=G-QATEST" },
];
const SIGNALS_JS =
  "(function(){" +
  SIGNALS.map((x) => (x.kind === "img" ? `new Image().src=${JSON.stringify(x.url)};` : `fetch(${JSON.stringify(x.url)},{method:"POST",mode:"no-cors"}).catch(function(){});`)).join("") +
  "})();";
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
// The GTM-on page CSP as shipped in fix round 1 (before QA2-m1), planted by the self-test.
const ROUND1_CSP = (v: string) =>
  v
    .replace(/connect-src [^;]*/, "connect-src 'self' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com")
    .replace(/img-src [^;]*/, "img-src 'self' data: https://*.google-analytics.com https://*.googletagmanager.com");

// Every Signals request was answered by the stub (a request the CSP refuses never gets there; Chromium still reports
// a refused image as a request, so request events do not count) and no CSP violation.
export function judgeSignals(stubbed: string[], csp: string[]): string[] {
  const f = SIGNALS.filter((x) => !stubbed.includes(x.url)).map((x) => `${x.kind} not sent (refused by the page): ${x.url}`);
  return [...f, ...csp.map((v) => `CSP violation: ${v}`)];
}

// Google traffic of one engine run: every request seen, how many the stub answered, and any answered by the network.
export type Net = { google: string[]; stubbed: number; leaked: string[]; ids: string[] };
const newNet = (): Net => ({ google: [], stubbed: 0, leaked: [], ids: [] });
let NET = newNet();

// Zero real requests to Google: each one answered by the stub, none by the network, and only test container ids.
export function judgeNet(n: Net): string[] {
  const f = n.leaked.map((u) => `reached the network: ${u}`);
  if (n.stubbed !== n.google.length) f.push(`${n.google.length} Google requests, ${n.stubbed} answered by the stub`);
  for (const id of n.ids) if (!/^GTM-TEST/.test(id)) f.push(`container id ${id} is not a test id`);
  return f;
}

// ---------- judges (pure, fed planted inputs by the self-test) ----------

export type Watch = { console: string[]; csp: string[] };
// Console errors, page errors and CSP violations; the 404 page's own status line is the only allowed console line.
export function judgeWatch(w: Watch, allow404 = false): string[] {
  const lines = w.console.filter((l) => !(allow404 && /Failed to load resource.*\b404\b/.test(l)));
  return [...lines.map((l) => `console: ${l.slice(0, 160)}`), ...w.csp.map((v) => `CSP violation: ${v}`)];
}

export const judgeHydrated = (page: string, hydrated: boolean): string[] => (hydrated ? [] : [`${page}: React did not hydrate`]);

// Drawer: every stop inside the drawer, Escape closes it and focus is back on the menu button.
export type DrawerRun = { inside: boolean[]; closed: boolean; focusOnToggle: boolean; behindInert: boolean };
export function judgeDrawer(width: number, r: DrawerRun): string[] {
  const f: string[] = [];
  const out = r.inside.map((x, i) => (x ? -1 : i)).filter((i) => i >= 0);
  if (r.inside.length < 40) f.push(`${width}: only ${r.inside.length} key presses recorded`);
  if (out.length) f.push(`${width}: focus left the drawer at press ${out.map((i) => i + 1).join(",")} | ${r.inside.map((x) => (x ? 1 : 0)).join("")}`);
  if (!r.behindInert) f.push(`${width}: page behind the open drawer is not inert`);
  if (!r.closed) f.push(`${width}: Escape did not close the drawer`);
  if (!r.focusOnToggle) f.push(`${width}: focus not back on the menu button after Escape`);
  return f;
}

// generate_lead: exactly `want` events, each with exactly the three parameters, and nothing a visitor typed.
export type Pushed = Record<string, unknown>;
export function judgeLead(events: Pushed[], want: number, typed: string[], expect?: { form_language: string; service_topic: string; source_path: string }): string[] {
  const f: string[] = [];
  const leads = events.filter((e) => e.event === "generate_lead");
  if (leads.length !== want) f.push(`${leads.length} generate_lead events, wanted ${want}`);
  for (const l of leads) {
    // GTM adds its own "gtm.*" keys once the container has read the event.
    const keys = Object.keys(l).filter((k) => !k.startsWith("gtm.")).sort().join(",");
    if (keys !== "event,form_language,service_topic,source_path") f.push(`generate_lead keys ${keys}`);
    if (expect && (l.form_language !== expect.form_language || l.service_topic !== expect.service_topic || l.source_path !== expect.source_path)) f.push(`generate_lead values ${JSON.stringify(l)}`);
  }
  const all = JSON.stringify(events);
  for (const t of typed) if (t && all.includes(t)) f.push(`data layer holds typed text "${t}"`);
  return f;
}

export function judgeClicks(events: Pushed[], want: string[]): string[] {
  const got = events.filter((e) => typeof e.event === "string" && /^click_/.test(e.event as string)).map((e) => (e.event === "click_language_switch" ? `${e.event}:${String(e.language)}` : String(e.event)));
  const f = JSON.stringify(got) === JSON.stringify(want) ? [] : [`click events ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`];
  if (/@/.test(JSON.stringify(events.filter((e) => /^click_/.test(String(e.event)))))) f.push("a click event carries an address");
  return f;
}

export function judgeGoogle(label: string, requests: string[], want: number, gtmJs: number): string[] {
  const n = requests.filter((u) => /googletagmanager\.com\/gtm\.js/.test(u)).length;
  if (want === 0 && requests.length) return [`${label}: ${requests.length} Google requests, wanted none (${requests[0]})`];
  if (want > 0 && n !== gtmJs) return [`${label}: ${n} container requests, wanted ${gtmJs}`];
  return [];
}

// Consent cookie: { v, analytics, marketing, at } (api-design.md section 7).
export function judgeConsentCookie(value: string | undefined, analytics: boolean): string[] {
  try {
    const c = JSON.parse(decodeURIComponent(value ?? "")) as Record<string, unknown>;
    const ok = c.v === 1 && c.analytics === analytics && c.marketing === false && typeof c.at === "string" && Math.abs(Date.parse(c.at) - Date.now()) < 120_000;
    return ok ? [] : [`consent cookie ${JSON.stringify(c)}`];
  } catch {
    return [`consent cookie "${value}" is not the versioned form`];
  }
}

// axe: no serious or critical violation; floor: label-content-name-mismatch really evaluated the switch link.
export type AxeView = { violations: { id: string; impact: string | null; nodes: number }[]; passes: { id: string; nodes: number }[] };
export function judgeAxe(page: string, r: AxeView): string[] {
  const f = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${page}: ${v.id} (${v.impact}, ${v.nodes} nodes)`);
  const lc = r.passes.find((p) => p.id === "label-content-name-mismatch");
  if (!lc || lc.nodes < 1) f.push(`${page}: label-content-name-mismatch checked no node (did it run?)`);
  return f;
}

// Images: drawn at the file's aspect ratio. With object-fit fill the box ratio is the drawn ratio.
export type ImgBox = { src: string; fit: string; box: [number, number]; nat: [number, number] };
export function judgeRatios(label: string, imgs: ImgBox[], minImages: number): string[] {
  const f = imgs
    .filter((i) => i.fit === "fill" && i.box[0] > 0 && i.box[1] > 0 && i.nat[0] > 0)
    .map((i) => ({ i, d: i.box[0] / i.box[1] / (i.nat[0] / i.nat[1]) - 1 }))
    .filter((x) => Math.abs(x.d) > 0.01)
    .map((x) => `${label}: ${x.i.src.split("/").pop()} drawn ${x.i.box.join("x")} from ${x.i.nat.join("x")} (${(x.d * 100).toFixed(1)} percent)`);
  if (imgs.length < minImages) f.push(`${label}: only ${imgs.length} images measured, expected at least ${minImages}`);
  return f;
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

const launch = (engine: Engine): Promise<Browser> => ENGINES[engine].launch(engine === "chromium" ? { executablePath: chromiumPath() } : {});

type Ctx = { ctx: BrowserContext; w: Watch; google: string[]; stubbed: string[] };
// signals: the stub container also sends the Signals requests. leakTo and cspRewrite (self-test only): the first Google
// request skips the stub and goes to this local URL; the page CSP of every document is rewritten.
type CtxOpts = { viewport?: { width: number; height: number }; js?: boolean; consent?: boolean | "old"; origin?: string; xff?: string; leakTo?: string; signals?: boolean; cspRewrite?: (v: string) => string };
async function context(browser: Browser, o: CtxOpts = {}): Promise<Ctx> {
  const ctx = await browser.newContext({ viewport: o.viewport ?? { width: 1440, height: 900 }, javaScriptEnabled: o.js ?? true, extraHTTPHeaders: o.xff ? { "x-forwarded-for": o.xff } : undefined });
  const w: Watch = { console: [], csp: [] };
  const google: string[] = [];
  const stubbed: string[] = [];
  if (o.js !== false) {
    await ctx.exposeBinding("__blCsp", (_src, v: string) => void w.csp.push(v));
    await ctx.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (e) => {
        (window as unknown as { __blCsp: (v: string) => void }).__blCsp(`${e.violatedDirective} ${e.blockedURI} ${e.sourceFile}:${e.lineNumber}`);
      });
    });
  }
  if (o.consent !== undefined && o.origin) {
    const value = o.consent === "old" ? "a1" : encodeURIComponent(JSON.stringify({ v: 1, analytics: o.consent, marketing: false, at: new Date().toISOString() }));
    await ctx.addCookies([{ name: "bl_consent", value, url: o.origin }]);
  }
  let leak = o.leakTo;
  await ctx.route(
    (u) => GOOGLE.test(u.hostname),
    async (route) => {
      const url = route.request().url();
      if (leak) {
        const to = leak;
        leak = undefined;
        await route.continue({ url: to }).catch(() => route.abort());
        return;
      }
      NET.stubbed++;
      stubbed.push(url);
      const id = /[?&]id=([^&]+)/.exec(url)?.[1];
      if (id) NET.ids.push(decodeURIComponent(id));
      const headers = { [STUB_HEADER]: "1", "access-control-allow-origin": "*" };
      if (route.request().resourceType() === "image") await route.fulfill({ status: 200, contentType: "image/gif", headers, body: GIF });
      else await route.fulfill({ status: 200, contentType: "application/javascript", headers, body: /\/gtm\.js/.test(url) ? STUB_JS + (o.signals ? SIGNALS_JS : "") : "" });
    },
  );
  const rewrite = o.cspRewrite;
  if (rewrite) {
    await ctx.route(
      (u) => !GOOGLE.test(u.hostname),
      async (route) => {
        if (route.request().resourceType() !== "document") return route.fallback();
        const r = await route.fetch();
        const headers = { ...r.headers() };
        delete headers["content-encoding"];
        delete headers["content-length"];
        headers["content-security-policy"] = rewrite(headers["content-security-policy"] ?? "");
        await route.fulfill({ status: r.status(), headers, body: await r.body() });
      },
    );
  }
  ctx.on("request", (r) => {
    if (!isGoogle(r.url())) return;
    google.push(r.url());
    NET.google.push(r.url());
  });
  ctx.on("response", (r) => {
    if (isGoogle(r.url()) && r.headers()[STUB_HEADER] !== "1") NET.leaked.push(r.url());
  });
  ctx.on("page", (p) => {
    p.on("console", (m) => {
      if (m.type() === "error") w.console.push(`${m.text()} @ ${m.location().url}`);
    });
    p.on("pageerror", (e) => w.console.push(`page error: ${e.message}`));
  });
  return { ctx, w, google, stubbed };
}

const settle = (page: Page, ms: number) => page.waitForTimeout(ms);
const hydrated = (page: Page) =>
  page.evaluate(() => {
    // hydrateRoot marks the container; a hydration mismatch is caught as a console error.
    const root = document.getElementById("root");
    const main = document.getElementById("content");
    return Boolean(root && Object.keys(root).some((k) => k.startsWith("__reactContainer")) && main && Object.keys(main).some((k) => k.startsWith("__reactFiber")));
  });
const dataLayer = (page: Page) => page.evaluate(() => ((window as unknown as { dataLayer?: unknown[] }).dataLayer ?? []).filter((e) => e && typeof e === "object" && !Array.isArray(e) && !("0" in (e as object))) as Record<string, unknown>[]);
const cookieValue = async (ctx: BrowserContext, name: string) => (await ctx.cookies()).find((c) => c.name === name)?.value;

async function axeRun(page: Page): Promise<AxeView> {
  const source = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
  // Evaluated as a string through the automation channel, so the page CSP does not apply to it.
  await page.evaluate(source);
  return page.evaluate(async () => {
    type R = { id: string; impact: string | null; nodes: unknown[] };
    const axe = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: R[]; passes: R[] }> } }).axe;
    const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "experimental"] }, resultTypes: ["violations", "passes"] });
    return { violations: r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })), passes: r.passes.map((p) => ({ id: p.id, nodes: p.nodes.length })) };
  });
}

// Every image of the page loaded (lazy ones forced) and measured.
async function imageBoxes(page: Page): Promise<ImgBox[]> {
  return page.evaluate(async () => {
    const imgs = Array.from(document.images).filter((i) => i.getClientRects().length > 0);
    for (const i of imgs) i.loading = "eager";
    await Promise.all(imgs.map((i) => i.decode().catch(() => undefined)));
    return imgs.map((i) => {
      const b = i.getBoundingClientRect();
      return { src: i.currentSrc || i.src, fit: getComputedStyle(i).objectFit, box: [b.width, b.height] as [number, number], nat: [i.naturalWidth, i.naturalHeight] as [number, number] };
    });
  });
}

// Opens the drawer, presses Tab and Shift+Tab 20 times each, then Escape from the current stop.
async function drawerRun(page: Page, engine: Engine): Promise<DrawerRun> {
  await page.locator("a.v2-menu").click();
  await page.locator(".v2-drawer.open").waitFor({ timeout: T });
  const inside: boolean[] = [];
  const inDrawer = () => page.evaluate(() => Boolean(document.activeElement && document.getElementById("site-menu")?.contains(document.activeElement)));
  const alt = engine === "webkit" ? "Alt+" : "";
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press(`${alt}Tab`);
    inside.push(await inDrawer());
  }
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press(`${alt}Shift+Tab`);
    inside.push(await inDrawer());
  }
  const behindInert = await page.evaluate(() => {
    const main = document.getElementById("content");
    const header = document.querySelector("header.v2-header") as HTMLElement | null;
    return Boolean(main?.inert && header?.inert);
  });
  await page.keyboard.press("Escape");
  await settle(page, 150);
  const closed = await page.evaluate(() => getComputedStyle(document.getElementById("site-menu")!).display === "none");
  const focusOnToggle = await page.evaluate(() => document.activeElement?.classList.contains("v2-menu") === true);
  return { inside, closed, focusOnToggle, behindInert };
}

// Fills and sends the contact form with the scripts on; returns what was typed.
async function sendEnquiry(page: Page, base: string, n: string): Promise<string[]> {
  await page.goto(`${base}/contact/`, { timeout: T });
  const typed = [`Public Check ${n}`, `public-ui-${RUN}-${n}@example.com`, `Company ${RUN}${n}`, `Message text ${RUN} ${n}`];
  await page.fill("#f-name", typed[0]!);
  await page.fill("#f-email", typed[1]!);
  await page.fill("#f-company", typed[2]!);
  await page.selectOption("#f-topic", "brand-strategy");
  await page.fill("#f-message", typed[3]!);
  // The form token must be at least 3 s old (api-design.md section 3).
  await settle(page, 3300);
  await Promise.all([page.waitForURL(/\/thank-you\/$/, { timeout: T }), page.locator("form.v2-form button[type=submit]").click()]);
  await settle(page, 300);
  return typed;
}

const PAGES = ["/", "/nl/", "/services/", "/services/brand-strategy/", "/about-us/", "/about-us/meet-the-team/", "/case-studies/", "/case-study/admyt-product-design-management-consultant/", "/nl/cases/admyt/", "/blog/", "/contact/", "/thank-you/", "/nl/bedankt/", "/nl/diensten/merkstrategie/", "/no-such-page/"];

// ---------- one engine ----------

type Case = { name: string; fail: string[] };

async function runEngine(engine: Engine, base: string, gtm: string): Promise<Case[]> {
  const cases: Case[] = [];
  const add = (name: string, fail: string[]) => {
    cases.push({ name: `${engine} | ${name}`, fail });
    console.log(`${fail.length ? "FAIL" : "ok  "} | ${engine} | ${name}${fail.length ? ` | ${fail.length} failures: ${fail.slice(0, 8).join("; ")}` : ""}`);
  };
  const browser = await launch(engine);
  const gtmOrigin = new URL(gtm).origin;
  NET = newNet();
  let n = 0;
  const xff = () => `2001:db8:${RUN.slice(0, 4)}::${++n}`;
  try {
    // 1. Every template hydrates under the page CSP with no violation and no console error (GTM off).
    {
      const c = await context(browser);
      const fails: string[] = [];
      for (const p of PAGES) {
        const page = await c.ctx.newPage();
        const before = { console: c.w.console.length, csp: c.w.csp.length };
        await page.goto(base + p, { timeout: T });
        await page.waitForLoadState("load");
        await settle(page, 200);
        fails.push(...judgeHydrated(p, await hydrated(page)));
        fails.push(...judgeWatch({ console: c.w.console.slice(before.console), csp: c.w.csp.slice(before.csp) }, p === "/no-such-page/").map((x) => `${p}: ${x}`));
        await page.close();
      }
      add(`${PAGES.length} pages hydrate under the CSP, 0 violations, 0 console errors`, fails);
      await c.ctx.close();
    }

    // 2. GTM server, no choice stored: banner, no Google request; Accept all loads the container once, CSP clean.
    {
      const c = await context(browser);
      const page = await c.ctx.newPage();
      await page.goto(`${gtm}/`, { timeout: T });
      await settle(page, 1000);
      const fails = judgeGoogle("before a choice", c.google, 0, 0);
      if (!(await page.locator(".v2-consent").isVisible())) fails.push("banner not shown without a choice");
      await page.locator(".v2-consent .row button").first().click();
      await page.waitForRequest(/googletagmanager\.com\/gtm\.js/, { timeout: T }).catch(() => undefined);
      await settle(page, 3000);
      fails.push(...judgeGoogle("after Accept all", c.google, 1, 1));
      const loads = await page.evaluate(() => (window as unknown as { __blStubLoads?: number }).__blStubLoads ?? 0);
      if (loads !== 1) fails.push(`stub container ran ${loads} times, wanted 1`);
      fails.push(...judgeConsentCookie(await cookieValue(c.ctx, "bl_consent"), true));
      fails.push(...judgeWatch(c.w));
      add("Accept all: no Google request before, one container after, versioned cookie, 0 CSP violations", fails);
      // A later visit with the stored choice gets the container in the first HTML.
      const seen = c.google.length;
      await page.goto(`${gtm}/about-us/`, { timeout: T });
      await settle(page, 3000);
      const again = c.google.slice(seen);
      const f2 = judgeGoogle("stored choice", again, 1, 1);
      if (await page.locator(".v2-consent").isVisible()) f2.push("banner shown again with a stored choice");
      f2.push(...judgeWatch(c.w));
      add("stored choice: container in the first HTML, no banner, 0 CSP violations", f2);
      await c.ctx.close();
    }

    // 3. Reject all leaves GTM unloaded; an old "a1" cookie counts as no choice (QA-m3).
    {
      const c = await context(browser);
      const page = await c.ctx.newPage();
      await page.goto(`${gtm}/`, { timeout: T });
      await page.locator(".v2-consent .row button").nth(1).click();
      await settle(page, 1500);
      await page.goto(`${gtm}/services/`, { timeout: T });
      await settle(page, 1500);
      const fails = [...judgeGoogle("after Reject all", c.google, 0, 0), ...judgeConsentCookie(await cookieValue(c.ctx, "bl_consent"), false), ...judgeWatch(c.w)];
      add("Reject all: no Google request, versioned cookie", fails);
      await c.ctx.close();
      const o = await context(browser, { consent: "old", origin: gtmOrigin });
      const p2 = await o.ctx.newPage();
      await p2.goto(`${gtm}/`, { timeout: T });
      await settle(p2, 1500);
      const f2 = judgeGoogle("old a1 cookie", o.google, 0, 0);
      if (!(await p2.locator(".v2-consent").isVisible())) f2.push("banner not shown for an old a1 cookie");
      add("old a1 consent cookie: banner shown again, no Google request", f2);
      await o.ctx.close();
    }

    // 4. generate_lead after a real submission with consent; not on reload, not on a direct visit (QA-M3).
    {
      const c = await context(browser, { consent: true, origin: gtmOrigin, xff: xff() });
      const page = await c.ctx.newPage();
      const typed = await sendEnquiry(page, gtm, `${engine}-a`);
      const fails = judgeLead(await dataLayer(page), 1, typed, { form_language: "en", service_topic: "brand-strategy", source_path: "/contact/" });
      if (await cookieValue(c.ctx, "bl_lead")) fails.push("lead flag still stored after the thank-you page");
      await page.reload();
      await settle(page, 500);
      fails.push(...judgeLead(await dataLayer(page), 0, typed).map((f) => `reload: ${f}`));
      fails.push(...judgeWatch(c.w));
      add("generate_lead: once after a stored submission with consent, three values, none on reload", fails);
      const d = await context(browser, { consent: true, origin: gtmOrigin });
      const p2 = await d.ctx.newPage();
      await p2.goto(`${gtm}/thank-you/`, { timeout: T });
      await settle(p2, 500);
      add("generate_lead: none on a direct visit to the thank-you page", judgeLead(await dataLayer(p2), 0, []));
      await d.ctx.close();
      await c.ctx.close();
      const r = await context(browser, { consent: false, origin: gtmOrigin, xff: xff() });
      const p3 = await r.ctx.newPage();
      const typed3 = await sendEnquiry(p3, gtm, `${engine}-b`);
      add("generate_lead: none after a submission without consent, no Google request", [...judgeLead(await dataLayer(p3), 0, typed3), ...judgeGoogle("no consent", r.google, 0, 0)]);
      await r.ctx.close();
    }

    // 5. Click events after consent only, and only where GTM is on.
    {
      const clickAll = async (page: Page) => {
        await page.evaluate(() => document.addEventListener("click", (e) => e.preventDefault()));
        await page.locator('footer a[href^="mailto:"]').first().click();
        await page.locator('header a.v2-round[href*="linkedin.com"]').click();
        await page.locator(".v2-lang a").click();
        await settle(page, 200);
        return dataLayer(page);
      };
      const c = await context(browser, { consent: true, origin: gtmOrigin });
      const page = await c.ctx.newPage();
      await page.goto(`${gtm}/`, { timeout: T });
      add("click events with consent: email, LinkedIn, language switch, once each, no address", judgeClicks(await clickAll(page), ["click_email", "click_linkedin", "click_language_switch:nl"]));
      await c.ctx.close();
      const r = await context(browser, { consent: false, origin: gtmOrigin });
      const p2 = await r.ctx.newPage();
      await p2.goto(`${gtm}/`, { timeout: T });
      add("click events without consent: none", judgeClicks(await clickAll(p2), []));
      await r.ctx.close();
      const o = await context(browser, { consent: true, origin: new URL(base).origin });
      const p3 = await o.ctx.newPage();
      await p3.goto(`${base}/`, { timeout: T });
      add("click events where GTM is off: none", judgeClicks(await clickAll(p3), []));
      await o.ctx.close();
    }

    // 6. Menu drawer by keyboard at four widths (QA-M4); the no-script :target menu still opens and closes.
    for (const width of [360, 390, 768, 1024]) {
      const c = await context(browser, { viewport: { width, height: 800 }, consent: false, origin: new URL(base).origin });
      const page = await c.ctx.newPage();
      await page.goto(`${base}/`, { timeout: T });
      await settle(page, 300);
      add(`drawer at ${width}: 20 Tab and 20 Shift+Tab stay inside, page inert, Escape closes to the menu button`, [...judgeDrawer(width, await drawerRun(page, engine)), ...judgeWatch(c.w)]);
      await c.ctx.close();
    }
    {
      const c = await context(browser, { viewport: { width: 390, height: 800 }, js: false });
      const page = await c.ctx.newPage();
      await page.goto(`${base}/`, { timeout: T });
      await page.locator("a.v2-menu").click();
      const open = await page.locator("#site-menu").isVisible();
      await page.locator("#site-menu a.dclose").click();
      const closed = !(await page.locator("#site-menu").isVisible());
      add("no scripts: the menu opens and closes through :target", open && closed ? [] : [`open ${open}, closed ${closed}`]);
      await c.ctx.close();
    }

    // 7. axe on home in both languages: the language switch name holds its text (QA-m1); no serious issue.
    {
      const c = await context(browser, { consent: false, origin: new URL(base).origin });
      const fails: string[] = [];
      for (const p of ["/", "/nl/", "/contact/", "/nl/diensten/merkstrategie/"]) {
        const page = await c.ctx.newPage();
        await page.goto(base + p, { timeout: T });
        fails.push(...judgeAxe(p, await axeRun(page)));
        await page.close();
      }
      add("axe on 4 pages: no serious or critical issue, label-content-name-mismatch checked", fails);
      await c.ctx.close();
    }

    // 8. Every image drawn at its file's aspect ratio (QA-m8), home and About at two widths.
    for (const width of [1440, 390]) {
      const c = await context(browser, { viewport: { width, height: 900 }, consent: false, origin: new URL(base).origin });
      const fails: string[] = [];
      for (const p of ["/", "/about-us/"]) {
        const page = await c.ctx.newPage();
        await page.goto(base + p, { timeout: T });
        fails.push(...judgeRatios(`${p} ${width}`, await imageBoxes(page), 5));
        await page.close();
      }
      add(`images drawn at their file's aspect ratio at ${width}`, fails);
      await c.ctx.close();
    }

    // 9. The Signals and standard GA4 requests of the container pass the page CSP (QA2-m1).
    {
      const c = await context(browser, { consent: true, origin: gtmOrigin, signals: true });
      const page = await c.ctx.newPage();
      await page.goto(`${gtm}/`, { timeout: T });
      await settle(page, 2500);
      add(`GA4 and Signals requests pass the page CSP (${SIGNALS.length} requests, all reach the stub)`, [...judgeSignals(c.stubbed, c.w.csp), ...judgeWatch({ console: c.w.console, csp: [] })]);
      await c.ctx.close();
    }

    // 10. Nothing reached Google: every Google request of this engine was answered by the stub (floor: the stub ran).
    const nf = judgeNet(NET);
    if (NET.ids.length < 5) nf.push(`only ${NET.ids.length} container requests reached the stub, expected at least 5`);
    add(`no request reached Google: ${NET.google.length} Google requests, all answered by the local stub`, nf);
  } finally {
    await browser.close();
  }
  return cases;
}

// ---------- self-test: planted defects in the real browser, and known-bad inputs for every judge ----------

async function selfTest(engines: Engine[], base: string, gtm: string): Promise<number> {
  let missed = 0;
  let total = 0;
  const plant = (name: string, fail: string[]) => {
    total++;
    console.log(`${fail.length ? "caught" : "MISSED"} | ${name} | ${fail[0] ?? "no failure"}`);
    missed += fail.length ? 0 : 1;
  };
  for (const engine of engines) {
    const browser = await launch(engine);
    try {
      const c = await context(browser, { consent: false, origin: new URL(base).origin });
      const page = await c.ctx.newPage();
      await page.goto(`${base}/`, { timeout: T });
      await settle(page, 200);
      // An inline script added to the page is blocked by the CSP, and the listener reports it.
      await page.evaluate(() => {
        const s = document.createElement("script");
        s.textContent = "window.__planted = 1";
        document.head.appendChild(s);
      });
      await settle(page, 300);
      plant(`${engine}: inline script under the CSP`, judgeWatch(c.w));
      // The switch link loses its visible text from its name: axe must report it.
      await page.evaluate(() => document.querySelector(".v2-lang a")?.setAttribute("aria-label", "Nederlands"));
      plant(`${engine}: language switch name without its text`, judgeAxe("/", await axeRun(page)).filter((f) => f.includes("label-content-name-mismatch")));
      // A label logo stretched by a width rule with object-fit fill.
      await page.evaluate(() => {
        const img = document.querySelector(".v2-logo img") as HTMLImageElement | null;
        if (img) {
          img.style.objectFit = "fill";
          img.style.width = "150px";
          img.style.maxHeight = "none";
          img.style.height = "20px";
        }
      });
      plant(`${engine}: stretched logo`, judgeRatios("/", await imageBoxes(page), 1));
      await c.ctx.close();
      // Without scripts the page never hydrates.
      const n = await context(browser, { js: false });
      const p2 = await n.ctx.newPage();
      await p2.goto(`${base}/`, { timeout: T });
      plant(`${engine}: page without scripts does not hydrate`, judgeHydrated("/", await hydrated(p2)));
      await n.ctx.close();
      // One Google request let past the stub (sent on to the local server, never to Google) must fail the net judge.
      const fetchTag = (pg: Page) => pg.evaluate(() => fetch("http://www.googletagmanager.com/gtm.js?id=GTM-TEST000", { mode: "no-cors" }).then(() => "done", (e: Error) => e.message));
      NET = newNet();
      const ok = await context(browser);
      const p3 = await ok.ctx.newPage();
      await p3.goto("about:blank");
      await fetchTag(p3);
      await settle(p3, 200);
      const clean = judgeNet(NET);
      await ok.ctx.close();
      if (clean.length || NET.stubbed !== 1) throw new Error(`stub path did not pass cleanly in ${engine}: ${clean.join("; ")} (stubbed ${NET.stubbed})`);
      NET = newNet();
      const lk = await context(browser, { leakTo: `${base}/healthz` });
      const p4 = await lk.ctx.newPage();
      await p4.goto("about:blank");
      await fetchTag(p4);
      await settle(p4, 200);
      plant(`${engine}: one Google request let past the stub`, judgeNet(NET));
      await lk.ctx.close();
      // Signals requests under the live CSP pass first; under the round 1 CSP planted on the page they must be refused.
      const gtmOrigin = new URL(gtm).origin;
      const sig = async (cspRewrite?: (v: string) => string) => {
        const s = await context(browser, { consent: true, origin: gtmOrigin, signals: true, cspRewrite });
        const pg = await s.ctx.newPage();
        await pg.goto(`${gtm}/`, { timeout: T });
        await settle(pg, 2500);
        const f = judgeSignals(s.stubbed, s.w.csp);
        await s.ctx.close();
        return f;
      };
      const live = await sig();
      if (live.length) throw new Error(`Signals requests did not pass under the live CSP in ${engine}: ${live.slice(0, 3).join("; ")}`);
      const old = await sig(ROUND1_CSP);
      const both = old.some((x) => x.includes("stats.g.doubleclick.net")) && old.some((x) => x.includes("www.google.com/ads/ga-audiences"));
      plant(`${engine}: round 1 CSP refuses the Signals requests`, both ? old : []);
    } finally {
      await browser.close();
    }
  }
  plant("console error", judgeWatch({ console: ["Uncaught TypeError: x"], csp: [] }));
  plant("404 line outside the 404 page", judgeWatch({ console: ["Failed to load resource: the server responded with a status of 404"], csp: [] }));
  plant("drawer: focus escapes after 7 presses", judgeDrawer(390, { inside: [...Array(7).fill(true), ...Array(33).fill(false)], closed: true, focusOnToggle: true, behindInert: true }));
  plant("drawer: Escape ignored", judgeDrawer(390, { inside: Array(40).fill(true), closed: false, focusOnToggle: false, behindInert: true }));
  plant("drawer: page behind not inert", judgeDrawer(390, { inside: Array(40).fill(true), closed: true, focusOnToggle: true, behindInert: false }));
  plant("drawer: too few presses", judgeDrawer(390, { inside: Array(10).fill(true), closed: true, focusOnToggle: true, behindInert: true }));
  const lead = { event: "generate_lead", form_language: "en", service_topic: "brand-strategy", source_path: "/contact/" };
  plant("generate_lead missing", judgeLead([], 1, []));
  plant("generate_lead twice", judgeLead([lead, lead], 1, []));
  plant("generate_lead with an email", judgeLead([{ ...lead, email: "a@b.c" }], 1, ["a@b.c"]));
  plant("generate_lead on a direct visit", judgeLead([lead], 0, []));
  plant("generate_lead with the wrong topic", judgeLead([{ ...lead, service_topic: "other" }], 1, [], lead));
  plant("click event without consent", judgeClicks([{ event: "click_email" }], []));
  plant("click event missing", judgeClicks([{ event: "click_email" }], ["click_email", "click_linkedin"]));
  plant("click event with an address", judgeClicks([{ event: "click_email", to: "a@b.c" }], ["click_email"]));
  plant("Google request before consent", judgeGoogle("x", ["https://www.googletagmanager.com/gtm.js?id=GTM-X"], 0, 0));
  plant("container loaded twice", judgeGoogle("x", ["https://www.googletagmanager.com/gtm.js?id=1", "https://www.googletagmanager.com/gtm.js?id=1"], 1, 1));
  plant("net: a response not from the stub", judgeNet({ google: ["https://www.googletagmanager.com/gtm.js?id=GTM-TEST000"], stubbed: 1, leaked: ["https://www.googletagmanager.com/gtm.js?id=GTM-TEST000"], ids: ["GTM-TEST000"] }));
  plant("net: a request the stub never answered", judgeNet({ google: ["https://region1.google-analytics.com/g/collect"], stubbed: 0, leaked: [], ids: [] }));
  plant("net: the client's real container id", judgeNet({ google: ["https://www.googletagmanager.com/gtm.js?id=GTM-ABCD123"], stubbed: 1, leaked: [], ids: ["GTM-ABCD123"] }));
  plant("old a1 consent value", judgeConsentCookie("a1", true));
  plant("consent cookie without a time", judgeConsentCookie(encodeURIComponent(JSON.stringify({ v: 1, analytics: true, marketing: false })), true));
  plant("axe did not run", judgeAxe("/", { violations: [], passes: [] }));
  plant("too few images measured", judgeRatios("/", [], 5));
  plant("signals: an audience image refused", judgeSignals(SIGNALS.filter((x) => !x.url.includes("ga-audiences")).map((x) => x.url), ["img-src https://www.google.com/ads/ga-audiences"]));
  const DECLARED = engines.length * 6 + 24;
  if (total !== DECLARED) {
    console.log(`ERROR | ran ${total} known-bad cases, declared ${DECLARED}`);
    return 2;
  }
  console.log(missed ? `SELF-TEST FAIL | ${missed} of ${DECLARED} known-bad cases passed` : `SELF-TEST PASS | ${DECLARED} of ${DECLARED} known-bad cases caught`);
  return missed ? 1 : 0;
}

async function main(): Promise<number> {
  loadRootEnv();
  const args = process.argv.slice(2);
  const base = (args.find((a) => /^https?:\/\//.test(a)) ?? "").replace(/\/$/, "");
  const engineArg = args[args.indexOf("--engines") + 1];
  const engines = (args.includes("--engines") && engineArg ? engineArg.split(",") : ["chromium", "webkit", "firefox"]) as Engine[];
  if (!base || engines.some((e) => !ENGINES[e])) {
    console.error("usage: tsx src/check-public-ui.ts <base-url> --gtm <url> [--engines chromium,webkit,firefox] [--self-test]");
    return 2;
  }
  const gtm = (args[args.indexOf("--gtm") + 1] ?? "").replace(/\/$/, "");
  if (!args.includes("--gtm") || !/^https?:\/\//.test(gtm)) {
    console.error("--gtm <url> is required: a server with SITE_INDEXABLE=true and a GTM_ID");
    return 2;
  }
  if (args.includes("--self-test")) return selfTest(engines, base, gtm);
  const all: Case[] = [];
  try {
    for (const e of engines) all.push(...(await runEngine(e, base, gtm)));
  } finally {
    // Notifications go out after the response; give them a moment, then remove the rows this run created.
    await new Promise((r) => setTimeout(r, 1500));
    const gone = await getDb().delete(schema.contactSubmissions).where(like(schema.contactSubmissions.email, `public-ui-${RUN}-%`)).returning({ id: schema.contactSubmissions.id });
    console.log(`info | removed ${gone.length} contact submissions of run ${RUN}`);
  }
  const DECLARED = engines.length * 21;
  const failed = all.filter((c) => c.fail.length).length;
  if (all.length !== DECLARED) {
    console.log(`ERROR | ran ${all.length} cases, declared ${DECLARED}`);
    return 2;
  }
  console.log(failed ? `RESULT FAIL | ${failed} of ${all.length} cases` : `RESULT PASS | ${all.length} of ${DECLARED} cases`);
  return failed ? 1 : 0;
}

main()
  .then(async (code) => {
    await closeDb();
    process.exit(code);
  })
  .catch(async (e: unknown) => {
    console.log(`ERROR | ${(e as Error).message}`);
    await closeDb();
    process.exit(2);
  });
