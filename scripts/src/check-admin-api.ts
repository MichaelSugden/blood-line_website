// Admin API check (batch B6 part A): auth, roles, CSRF, content publishing, media, pages and settings, redirects,
// submissions, users, export and audit, against a running site, with the database for expiry and clean-up.
// Usage: tsx src/check-admin-api.ts <base-url> --server-log <file> [--self-test]
// The server must log at info level to <file> (invite and reset links are read from it while mail is the log provider)
// and share this process's APP_SECRET and DATABASE_URL. Needs a database with no active Admin other than its own.
// Every password is generated here at run time. Users, items, media, redirects and submissions it creates carry the run
// id and are deleted at the end, also when the run stops early or is stopped by a signal (check-cleanup.ts). It writes to
// the database: never run it on production.
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { request, type IncomingHttpHeaders, createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import {
  type ApiDeps,
  appSecret,
  createApiRouter,
  createContactService,
  createSession,
  hashPassword,
  isUploadRoute,
  listRoutes,
  type RouteInfo,
  SESSION_COOKIE,
  sessionCookie,
  sha256Hex,
  XRW_VALUE,
} from "@workspace/api-server";
import { closeDb, getDb, getPool, loadRootEnv, schema } from "@workspace/db";
import { FIXED_PATHS, itemPath } from "@workspace/i18n";
import { mailFromEnv } from "@workspace/mail";
import { createStorage } from "@workspace/storage";
import { and, count, eq, inArray, isNull, like } from "drizzle-orm";
import express from "express";
import sharp from "sharp";
import { accountEmail, accountPattern, assertRunning, Cleanup, installStopHandlers, isStopping, sweepLeftovers, track } from "./check-cleanup";

const SCRIPTS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Case = { name: string; fail: string[] };

// ---------- HTTP ----------

type Res = { status: number; headers: IncomingHttpHeaders; body: Buffer; text: string; json: Json };
type CallOpts = {
  json?: unknown;
  body?: Buffer;
  type?: string;
  cookie?: string;
  xff?: string;
  headers?: Record<string, string>;
  // false: no Origin and no X-Requested-With (the CSRF cases set them by hand).
  csrf?: boolean;
  chunked?: boolean;
  gzip?: boolean;
};

function call(base: string, method: string, p: string, o: CallOpts = {}): Promise<Res> {
  const u = new URL(base + p);
  const headers: Record<string, string> = {};
  const write = method !== "GET" && method !== "HEAD";
  if (write && o.csrf !== false) {
    headers.origin = u.origin;
    headers["x-requested-with"] = XRW_VALUE;
  }
  let payload: Buffer | undefined = o.body;
  if (o.json !== undefined) payload = Buffer.from(JSON.stringify(o.json));
  if (write && o.csrf !== false) headers["content-type"] = o.type ?? "application/json";
  else if (o.type) headers["content-type"] = o.type;
  if (o.cookie) headers.cookie = `${SESSION_COOKIE}=${o.cookie}`;
  if (o.xff) headers["x-forwarded-for"] = o.xff;
  if (o.gzip) headers["accept-encoding"] = "gzip";
  if (payload && !o.chunked) headers["content-length"] = String(payload.byteLength);
  Object.assign(headers, o.headers ?? {});
  return track(() => new Promise((resolve, reject) => {
    const req = request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers, timeout: 60_000 }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks);
        const text = body.toString("utf8");
        let json: Json = null;
        if ((res.headers["content-type"] ?? "").includes("json") && text) {
          try {
            json = JSON.parse(text);
          } catch {
            json = null;
          }
        }
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body, text, json });
      });
    });
    req.on("timeout", () => req.destroy(new Error(`timeout ${method} ${p}`)));
    req.on("error", reject);
    if (payload) {
      if (o.chunked) {
        for (let i = 0; i < payload.byteLength; i += 1 << 20) req.write(payload.subarray(i, i + (1 << 20)));
      } else req.write(payload);
    }
    req.end();
  }));
}

function multipart(fields: Record<string, string>, file: { name: string; bytes: Buffer; type: string }): { body: Buffer; type: string } {
  const b = `----check${randomBytes(8).toString("hex")}`;
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`));
  parts.push(file.bytes, Buffer.from(`\r\n--${b}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${b}` };
}

const cookieOf = (r: Res): string | undefined => {
  for (const c of [r.headers["set-cookie"] ?? []].flat()) {
    const m = new RegExp(`^${SESSION_COOKIE}=([^;]*)`).exec(c);
    if (m) return m[1];
  }
  return undefined;
};

// ---------- judges (each proved by a known-bad case in --self-test) ----------

export function judgeStatus(label: string, r: { status: number; text?: string }, want: number | number[]): string[] {
  const ok = [want].flat();
  return ok.includes(r.status) ? [] : [`${label}: status ${r.status}, want ${ok.join(" or ")} (${(r.text ?? "").slice(0, 160)})`];
}

// The session cookie: __Host- prefix, HttpOnly, Secure, SameSite=Strict, Path=/, no Domain.
export function judgeCookie(setCookie: string | string[] | undefined, cleared = false): string[] {
  const c = [setCookie ?? []].flat().find((x) => x.startsWith(`${SESSION_COOKIE}=`));
  if (!c) return [`no ${SESSION_COOKIE} cookie set`];
  const attrs = c.split(";").map((x) => x.trim().toLowerCase());
  const f: string[] = [];
  for (const need of ["httponly", "secure", "samesite=strict", "path=/"]) if (!attrs.includes(need)) f.push(`cookie lacks ${need}`);
  if (attrs.some((a) => a.startsWith("domain="))) f.push("cookie has a Domain attribute");
  if (cleared && !attrs.includes("max-age=0")) f.push("logout cookie is not cleared (Max-Age=0)");
  if (!cleared && c.split(";")[0]!.length < SESSION_COOKIE.length + 20) f.push("session token is too short");
  return f;
}

// Every route on the router names its access level, and the list is not trivially short.
export function judgeClassified(routes: RouteInfo[], floor: number): string[] {
  const f = routes.filter((r) => r.access === null).map((r) => `unclassified route ${r.method} ${r.path}`);
  if (routes.length < floor) f.push(`only ${routes.length} routes found, floor ${floor}`);
  return f;
}

export function judgeSweep(results: { route: string; status: number }[], want: number, floor: number): string[] {
  const f = results.filter((r) => r.status !== want).map((r) => `${r.route} answered ${r.status}, want ${want}`);
  if (results.length < floor) f.push(`${results.length} routes swept, floor ${floor}`);
  return f;
}

// A public page shows the marker (or no longer shows it); the floor is that the page itself answered 200 or 404 as told.
export function judgeMarker(label: string, r: Res, marker: string, present: boolean, gone404 = false): string[] {
  if (present) {
    if (r.status !== 200) return [`${label}: status ${r.status}, want 200`];
    return r.text.includes(marker) ? [] : [`${label}: "${marker}" not on the page`];
  }
  if (gone404 && r.status !== 404) return [`${label}: status ${r.status}, want 404`];
  if (!gone404 && r.status !== 200) return [`${label}: status ${r.status}, want 200`];
  return r.text.includes(marker) ? [`${label}: "${marker}" still on the page`] : [];
}

// CSV: BOM, header, every cell that starts with = + - @ in the data is written with a leading apostrophe, and the
// value itself is still there (floor: neutralising must not delete the content).
export function judgeCsv(csv: string, values: string[]): string[] {
  const f: string[] = [];
  if (!csv.startsWith("\uFEFF")) f.push("no byte order mark");
  if (!csv.includes('"id","createdAt"')) f.push("no header row");
  for (const v of values) {
    if (!csv.includes(`"'${v.replace(/"/g, '""')}"`)) f.push(`value ${JSON.stringify(v)} not neutralised or missing`);
  }
  for (const m of csv.matchAll(/(?:^|,)"([=+\-@][^"]*)"/gm)) f.push(`cell starts with a formula character: ${m[1]!.slice(0, 30)}`);
  return f;
}

// A stored SVG keeps its drawing and loses every active part.
export function judgeSvg(svg: string): string[] {
  const f: string[] = [];
  if (!/<svg[\s>]/.test(svg)) f.push("no svg root");
  if (!/<(rect|circle)[\s/>]/.test(svg)) f.push("the drawing was removed (floor)");
  if (/<script/i.test(svg)) f.push("script element kept");
  if (/\son[a-z]+\s*=/i.test(svg)) f.push("event handler kept");
  if (/foreignObject/i.test(svg)) f.push("foreignObject kept");
  if (/href\s*=\s*["']\s*(?!#)/i.test(svg)) f.push("external href kept");
  if (/url\(\s*["']?\s*(?:https?:|\/\/|javascript:)/i.test(svg)) f.push("external url() kept");
  if (/javascript:/i.test(svg)) f.push("javascript: kept");
  return f;
}

// Each 2xx write in the run left at least one audit row.
export function judgeAudit(writes: { label: string; rows: number }[], floor: number): string[] {
  const f = writes.filter((w) => w.rows < 1).map((w) => `no audit row for ${w.label}`);
  if (writes.length < floor) f.push(`${writes.length} writes recorded, floor ${floor}`);
  return f;
}

// A redirect is one hop: the first answer is 301 to the target and the target answers 200.
export function judgeOneHop(label: string, first: Res, want: string, second: Res | null): string[] {
  const f: string[] = [];
  if (first.status !== 301) f.push(`${label}: status ${first.status}, want 301`);
  const loc = String(first.headers.location ?? "");
  if (!loc.endsWith(want)) f.push(`${label}: Location ${loc}, want ${want}`);
  if (second && second.status !== 200) f.push(`${label}: target answered ${second.status}, want 200 (more than one hop)`);
  return f;
}

// Lockout: the attempts before the limit fail as 401, the one after it is 429 with Retry-After.
export function judgeLockout(statuses: number[], limit: number, retryAfter: string | undefined): string[] {
  const f: string[] = [];
  if (statuses.slice(0, limit).some((s) => s !== 401)) f.push(`first ${limit} attempts: ${statuses.slice(0, limit).join(",")}, want 401`);
  if (statuses[limit] !== 429) f.push(`attempt ${limit + 1}: ${statuses[limit]}, want 429`);
  if (statuses[limit] === 429 && !retryAfter) f.push("429 without Retry-After");
  return f;
}

// Publish refused with the named field.
export function judgeRefused(label: string, r: Res, status: number, field: string): string[] {
  if (r.status !== status) return [`${label}: status ${r.status}, want ${status} (${r.text.slice(0, 200)})`];
  const fields = r.json?.error?.fields ?? {};
  return field in fields ? [] : [`${label}: field ${field} not named (${JSON.stringify(fields).slice(0, 200)})`];
}

// A bulk answer: 200, one result per item in the order sent, the wanted items done, the others refused for the wanted
// reason ("code" or "code:field").
export function judgeBulk(label: string, r: { status: number; text?: string; json: Json }, sent: string[], refused: Record<string, string> = {}): string[] {
  if (r.status !== 200) return [`${label}: status ${r.status}, want 200 (${(r.text ?? "").slice(0, 160)})`];
  const results: Json[] = r.json?.results ?? [];
  if (results.map((x) => x.id).join() !== sent.join()) return [`${label}: ${results.length} results for ${sent.length} items, or in another order`];
  return results.flatMap((x) => {
    const [code, field] = (refused[x.id] ?? "").split(":");
    if (!code) return x.ok ? [] : [`${label}: ${x.id} refused (${JSON.stringify(x.error).slice(0, 160)})`];
    if (x.ok) return [`${label}: ${x.id} accepted, want ${code}`];
    if (x.error?.code !== code) return [`${label}: ${x.id} refused with ${x.error?.code}, want ${code}`];
    return field && !(field in (x.error.fields ?? {})) ? [`${label}: ${x.id} does not name ${field}`] : [];
  });
}

// One audit row per item for the action, and the content version moved (the public pages reload their data).
export function judgeItemAudit(label: string, rows: string[], ids: string[], version: [before: number, after: number]): string[] {
  const f = ids.filter((id) => rows.filter((r) => r === id).length !== 1).map((id) => `${label}: ${rows.filter((r) => r === id).length} audit rows for ${id}, want 1`);
  if (version[1] <= version[0]) f.push(`${label}: content version stayed at ${version[1]}`);
  return f;
}

// ---------- fixtures ----------

const doc = (s: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: s }] }] });
const iso = () => new Date().toISOString();
const genPassword = () => `${randomBytes(18).toString("base64url")}Aa1`;

async function png(width: number, height: number, seed: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: seed % 256, g: (seed * 7) % 256, b: (seed * 13) % 256 } } })
    .png()
    .toBuffer();
}

const HOSTILE_SVG = `<?xml version="1.0"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10" onload="alert(1)">
<script>alert(2)</script>
<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>
<a href="https://evil.example/"><rect width="5" height="5" onclick="alert(3)" style="fill:url(https://evil.example/x.svg)"/></a>
<image xlink:href="https://evil.example/pixel.png" width="1" height="1"/>
<use href="javascript:alert(4)"/>
<circle cx="5" cy="5" r="2" fill="#123456"/>
</svg>`;

// ---------- the run ----------

type Ctx = {
  base: string;
  run: string;
  log: string;
  cases: Case[];
  writes: { label: string; rows: number }[];
  db: ReturnType<typeof getDb>;
};

let xffSeq = 0;
// Documentation range with the run's 32 random bits, so a run never shares an address (and its rate limits) with an
// earlier run inside the lock windows.
const newXff = (run: string) => `2001:db8:${run.slice(0, 4)}:${run.slice(4, 8)}::${(++xffSeq).toString(16)}`;

async function auditCount(db: Ctx["db"]): Promise<number> {
  const [r] = await db.select({ n: count() }).from(schema.auditLog);
  return Number(r?.n ?? 0);
}

// Write through the API and record how many audit rows it added (2xx writes only).
async function write(ctx: Ctx, method: string, p: string, o: CallOpts, label = `${method} ${p}`): Promise<Res> {
  const before = await auditCount(ctx.db);
  const r = await call(ctx.base, method, p, o);
  if (r.status >= 200 && r.status < 300) ctx.writes.push({ label, rows: (await auditCount(ctx.db)) - before });
  return r;
}

// Latest auth link for a user from the server log, written after a byte offset.
function linkFromLog(file: string, offset: number, userId: string, purpose: string): string | null {
  const text = readFileSync(file, "utf8").slice(offset);
  let token: string | null = null;
  for (const line of text.split("\n")) {
    if (!line.includes('"auth-link"')) continue;
    try {
      const o = JSON.parse(line) as { event?: string; userId?: string; purpose?: string; link?: string };
      if (o.event === "auth-link" && o.userId === userId && o.purpose === purpose && o.link) token = new URL(o.link).searchParams.get("token");
    } catch {
      // not a log line
    }
  }
  return token;
}
const logSize = (file: string) => statSync(file).size;

async function login(ctx: Ctx, email: string, password: string, xff = newXff(ctx.run)): Promise<string> {
  const r = await write(ctx, "POST", "/api/auth/login", { json: { email, password }, xff }, "login");
  const c = cookieOf(r);
  if (r.status !== 204 || !c) throw new Error(`login for ${email} failed with ${r.status}: ${r.text.slice(0, 200)}`);
  return c;
}

function fillParams(p: string): string {
  return p.replace(":id", randomUUID()).replace(":token", "x".repeat(43)).replace(":pageKey", "home");
}

// Routes enumerated from the same router code the server runs.
function apiDeps(base: string): ApiDeps {
  const secret = appSecret(process.env, true).secret;
  const quiet = { info() {}, warn() {}, error() {}, debug() {} };
  const mail = mailFromEnv({ ...process.env, RESEND_API_KEY: "" }, quiet as never);
  const db = getDb();
  const contact = createContactService({ db, pool: getPool(), secret, mail, logger: quiet as never, topics: async () => [], topicLabel: async (k: string) => k } as never);
  return { db, secret, hops: 1, logger: quiet, mail, storage: createStorage(), contact, siteUrl: base, allowedOrigins: [new URL(base).origin] };
}

async function sweep(ctx: Ctx, routes: RouteInfo[], cookie: string | undefined, method: (r: RouteInfo) => boolean): Promise<{ route: string; status: number }[]> {
  const out: { route: string; status: number }[] = [];
  for (const r of routes.filter(method)) {
    const p = `/api${fillParams(r.path)}`;
    // The upload routes take multipart only, so the sweep sends an empty multipart body there and JSON elsewhere.
    const upload = isUploadRoute(r.method, r.path);
    const res = await call(ctx.base, r.method, p, {
      cookie,
      ...(r.method === "GET" ? {} : upload ? { body: Buffer.from("--x--\r\n"), type: "multipart/form-data; boundary=x" } : { json: {} }),
      xff: newXff(ctx.run),
    });
    out.push({ route: `${r.method} ${r.path}`, status: res.status });
  }
  return out;
}

async function runAdminCreate(args: string[], stdin: string): Promise<{ code: number; out: string }> {
  const tsx = createRequire(import.meta.url).resolve("tsx/cli");
  return track(() => new Promise((resolve) => {
    const child = spawn(process.execPath, [tsx, "src/admin-create.ts", ...args, "--skip-migrations"], {
      cwd: SCRIPTS,
      env: { ...process.env, DATABASE_POOL_MAX: "1" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let out = "";
    child.stdout.on("data", (c: Buffer) => (out += c.toString()));
    child.stderr.on("data", (c: Buffer) => (out += c.toString()));
    const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, out });
    });
    child.stdin.end(stdin);
  }));
}

async function run(base: string, logFile: string): Promise<Case[]> {
  const db = getDb();
  const run = randomBytes(4).toString("hex");
  const ctx: Ctx = { base, run, log: logFile, cases: [], writes: [], db };
  const add = (name: string, fail: string[]) => {
    ctx.cases.push({ name, fail });
    console.log(`${fail.length ? "FAIL" : "PASS"} | ${name}${fail.length ? ` | ${fail.slice(0, 4).join("; ")}` : ""}`);
  };
  const otherAdmins = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.role, "admin"), eq(schema.users.status, "active")));
  if (otherAdmins.length) throw new Error("the database has an active Admin; run this check on a database without one (the last-Admin rule needs it)");

  const mail = (who: string) => accountEmail("api", run, who);
  const created = { users: [] as string[], media: [] as string[], redirects: [] as string[], submissions: [] as string[], items: [] as { type: string; id: string }[] };
  const pw = { admin: genPassword(), editor: genPassword() };
  const pageVersions = await db.select({ key: schema.fixedPageTranslations.pageKey, locale: schema.fixedPageTranslations.locale, version: schema.fixedPageTranslations.version }).from(schema.fixedPageTranslations);
  const [settingsBefore] = await db.select().from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
  // Registered before the first row exists; runs at the end, on an error and on a stop signal.
  const clean = new Cleanup();
  clean.add("rows and accounts", () => cleanup(db, run, created, pageVersions, settingsBefore));

  // Fixed accounts for this run, created directly in the database.
  const mkUser = async (who: string, role: "admin" | "editor", password: string) => {
    const passwordHash = await hashPassword(password);
    assertRunning("account");
    const [u] = await track(() => db.insert(schema.users).values({ email: mail(who), name: `Check ${who}`, role, status: "active", passwordHash, passwordChangedAt: new Date() }).returning({ id: schema.users.id }));
    created.users.push(u!.id);
    return u!.id;
  };
  try {
    const adminId = await mkUser("admin", "admin", pw.admin);
    await mkUser("editor", "editor", pw.editor);

    // ---------- routes and roles ----------
    const routes = listRoutes(createApiRouter(apiDeps(base)));
    add(`every API route is classified (${routes.length} routes)`, judgeClassified(routes, 130));
    const admin = await login(ctx, mail("admin"), pw.admin);
    const editor = await login(ctx, mail("editor"), pw.editor);
    const anon = await sweep(ctx, routes, undefined, (r) => r.access !== "public");
    add(`anonymous gets 401 on every non-public route (${anon.length})`, judgeSweep(anon, 401, 125));
    const adminOnly = await sweep(ctx, routes, editor, (r) => r.access === "admin");
    add(`Editor gets 403 on every Admin-only route (${adminOnly.length})`, judgeSweep(adminOnly, 403, 30));
    const editorReads = await sweep(ctx, routes, editor, (r) => r.access === "editor" && r.method === "GET" && !r.path.includes(":"));
    add(
      `Editor reaches every Editor list route (${editorReads.length})`,
      judgeSweep(editorReads, 200, 8),
    );
    const needed = ["GET /admin/users", "GET /admin/submissions", "GET /admin/submissions/export.csv", "POST /admin/redirects", "PUT /admin/redirects/:id", "GET /admin/audit", "GET /admin/export/content.json"];
    add(
      "the Admin-only set includes users, submissions, exports, redirect writes and audit",
      needed.filter((n) => !routes.some((r) => `${r.method} ${r.path}` === n && r.access === "admin")).map((n) => `${n} is not Admin-only`),
    );

    // ---------- login, cookie, session ----------
    {
      const xff = newXff(run);
      const r = await write(ctx, "POST", "/api/auth/login", { json: { email: mail("admin"), password: pw.admin }, xff }, "login");
      const me = await call(base, "GET", "/api/auth/me", { cookie: cookieOf(r) });
      add("login succeeds with a strict session cookie", [
        ...judgeStatus("login", r, 204),
        ...judgeCookie(r.headers["set-cookie"]),
        ...judgeStatus("me", me, 200),
        ...(me.json?.role === "admin" ? [] : ["me does not report the Admin role"]),
        ...(String(me.headers["cache-control"]).includes("no-store") ? [] : ["authenticated answer is not no-store"]),
      ]);
      const wrong = await call(base, "POST", "/api/auth/login", { json: { email: mail("admin"), password: genPassword() }, xff: newXff(run) });
      const unknown = await call(base, "POST", "/api/auth/login", { json: { email: mail("nobody"), password: genPassword() }, xff: newXff(run) });
      add("login fails alike for a wrong password and an unknown email", [
        ...judgeStatus("wrong password", wrong, 401),
        ...judgeStatus("unknown email", unknown, 401),
        ...(wrong.text === unknown.text ? [] : ["the two failures answer differently"]),
        ...(cookieOf(wrong) ? ["a failed login set a cookie"] : []),
      ]);
      // Rotation: logging in again with a session cookie ends that session.
      const old = cookieOf(r)!;
      const again = await write(ctx, "POST", "/api/auth/login", { json: { email: mail("admin"), password: pw.admin }, cookie: old, xff }, "login");
      const oldMe = await call(base, "GET", "/api/auth/me", { cookie: old });
      add("login rotates the session (the presented one ends)", [...judgeStatus("login", again, 204), ...judgeStatus("old session", oldMe, 401), ...(cookieOf(again) && cookieOf(again) !== old ? [] : ["no new token"])]);
    }
    {
      const lockPw = genPassword();
      await mkUser("lock", "editor", lockPw);
      const statuses: number[] = [];
      let retry: string | undefined;
      for (let i = 0; i < 5; i++) statuses.push((await call(base, "POST", "/api/auth/login", { json: { email: mail("lock"), password: genPassword() }, xff: newXff(run) })).status);
      const sixth = await call(base, "POST", "/api/auth/login", { json: { email: mail("lock"), password: lockPw }, xff: newXff(run) });
      statuses.push(sixth.status);
      retry = sixth.headers["retry-after"] as string | undefined;
      add("5 failures lock the account (even the right password then gets 429)", judgeLockout(statuses, 5, retry));
      const ip = newXff(run);
      const ipStatuses: number[] = [];
      for (let i = 0; i < 20; i++) ipStatuses.push((await call(base, "POST", "/api/auth/login", { json: { email: mail(`ip${i}`), password: genPassword() }, xff: ip })).status);
      const last = await call(base, "POST", "/api/auth/login", { json: { email: mail("admin"), password: pw.admin }, xff: ip });
      ipStatuses.push(last.status);
      add("20 failures from one address lock that address", judgeLockout(ipStatuses, 20, last.headers["retry-after"] as string | undefined));
    }
    {
      const s1 = await login(ctx, mail("editor"), pw.editor);
        await db.update(schema.sessions).set({ idleExpiresAt: new Date(Date.now() - 1000) }).where(eq(schema.sessions.tokenHash, sha256Hex(s1)));
      const idle = await call(base, "GET", "/api/auth/me", { cookie: s1 });
      const s2 = await login(ctx, mail("editor"), pw.editor);
      await db.update(schema.sessions).set({ absoluteExpiresAt: new Date(Date.now() - 1000) }).where(eq(schema.sessions.tokenHash, sha256Hex(s2)));
      const abs = await call(base, "GET", "/api/auth/me", { cookie: s2 });
      const [rows] = await db.select({ n: count() }).from(schema.sessions).where(inArray(schema.sessions.tokenHash, [sha256Hex(s1), sha256Hex(s2)]));
      add("sessions expire after the idle and the absolute limit", [
        ...judgeStatus("idle expired", idle, 401),
        ...judgeStatus("absolute expired", abs, 401),
        ...(Number(rows?.n) === 0 ? [] : ["expired sessions were not removed"]),
      ]);
      const s3 = await login(ctx, mail("editor"), pw.editor);
      const out = await write(ctx, "POST", "/api/auth/logout", { cookie: s3, json: {} }, "logout");
      const after = await call(base, "GET", "/api/auth/me", { cookie: s3 });
      add("logout ends the session and clears the cookie", [...judgeStatus("logout", out, 204), ...judgeCookie(out.headers["set-cookie"], true), ...judgeStatus("me after logout", after, 401)]);
    }
    {
      const target = "/api/admin/profile";
      const body = Buffer.from(JSON.stringify({ name: "Check admin" }));
      const h = (extra: Record<string, string>) => ({ csrf: false as const, cookie: admin, body, headers: extra });
      const origin = new URL(base).origin;
      const cases: [string, Res, number][] = [
        ["no Origin", await call(base, "PUT", target, h({ "x-requested-with": XRW_VALUE, "content-type": "application/json" })), 403],
        ["foreign Origin", await call(base, "PUT", target, h({ origin: "https://evil.example", "x-requested-with": XRW_VALUE, "content-type": "application/json" })), 403],
        ["no X-Requested-With", await call(base, "PUT", target, h({ origin, "content-type": "application/json" })), 403],
        ["wrong X-Requested-With", await call(base, "PUT", target, h({ origin, "x-requested-with": "XMLHttpRequest", "content-type": "application/json" })), 403],
        ["text/plain body", await call(base, "PUT", target, h({ origin, "x-requested-with": XRW_VALUE, "content-type": "text/plain" })), 415],
        ["multipart outside the upload", await call(base, "PUT", target, h({ origin, "x-requested-with": XRW_VALUE, "content-type": "multipart/form-data; boundary=x" })), 415],
      ];
      add("CSRF: missing or wrong Origin, header or body type is refused", cases.flatMap(([l, r, s]) => judgeStatus(l, r, s)));
    }
    {
      const page = await call(base, "GET", "/admin/");
      const deep = await call(base, "GET", "/admin/content/posts");
      const robots = await call(base, "GET", "/robots.txt");
      const home = await call(base, "GET", "/");
      const indexable = !String(home.headers["x-robots-tag"] ?? "").includes("noindex");
      const f = [
        ...judgeStatus("/admin/", page, 200),
        ...judgeStatus("/admin deep link", deep, 200),
        ...(String(page.headers["content-security-policy"] ?? "").includes("default-src 'self'") ? [] : ["/admin has no CSP"]),
        ...(String(page.headers["cache-control"]).includes("no-store") ? [] : ["/admin is not no-store"]),
        ...(String(page.headers["x-robots-tag"] ?? "").includes("noindex") ? [] : ["/admin has no noindex header"]),
        ...(/<meta name="robots" content="noindex/.test(page.text) ? [] : ["/admin has no robots meta"]),
        ...(/frame-ancestors 'none'/.test(String(page.headers["content-security-policy"])) ? [] : ["/admin CSP lacks frame-ancestors 'none'"]),
        ...(/unsafe-/.test(String(page.headers["content-security-policy"])) ? ["/admin CSP allows unsafe sources"] : []),
        ...(/<script type="module"[^>]*src="\/admin\/assets\/[^"]+\.js"/.test(page.text) ? [] : ["/admin does not load the built app"]),
        ...(await (async () => {
          const src = /src="(\/admin\/assets\/[^"]+\.js)"/.exec(page.text)?.[1];
          const asset = src ? await call(base, "GET", src) : null;
          const missing = await call(base, "GET", "/admin/assets/missing-file.js");
          return [
            ...(asset && asset.status === 200 && String(asset.headers["cache-control"]).includes("immutable") ? [] : ["/admin app script not served as an immutable file"]),
            ...judgeStatus("unknown admin asset", missing, 404),
          ];
        })()),
        ...(String((await call(base, "GET", "/api/healthz")).headers["x-robots-tag"] ?? "").includes("noindex") ? [] : ["/api has no noindex header"]),
        ...(indexable && !/Disallow: \/admin\//.test(robots.text) ? ["robots.txt does not disallow /admin/"] : []),
      ];
      add(`admin app page, CSP, noindex and robots (${indexable ? "indexable" : "non-indexable"} mode)`, f);
      const gz = await call(base, "GET", "/", { gzip: true });
      const apiGz = await call(base, "GET", "/api/healthz", { gzip: true });
      let unzipped = "";
      try {
        unzipped = gz.headers["content-encoding"] === "gzip" ? gunzipSync(gz.body).toString("utf8") : "";
      } catch {
        unzipped = "";
      }
      add("public HTML is compressed, the API is not", [
        ...(gz.headers["content-encoding"] === "gzip" ? [] : ["home page not gzip encoded"]),
        ...(unzipped.includes("</html>") ? [] : ["compressed home page does not unpack to a page"]),
        ...(apiGz.headers["content-encoding"] ? ["API answer is compressed"] : []),
      ]);
    }

    // ---------- invite, reset, tokens ----------
    {
      const off = logSize(logFile);
      const inv = await write(ctx, "POST", "/api/admin/users", { cookie: admin, json: { email: mail("invitee"), name: "Check invitee", role: "editor" } });
      const uid = inv.json?.user?.id as string | undefined;
      if (uid) created.users.push(uid);
      await new Promise((r) => setTimeout(r, 300));
      const token = uid ? linkFromLog(logFile, off, uid, "invite") : null;
      const peek = token ? await call(base, "GET", `/api/auth/token/${token}`, { xff: newXff(run) }) : null;
      const weak = token ? await call(base, "POST", "/api/auth/accept-invite", { json: { token, name: "Invitee", password: "short" }, xff: newXff(run) }) : null;
      const newPw = genPassword();
      const ok = token ? await write(ctx, "POST", "/api/auth/accept-invite", { json: { token, name: "Invitee", password: newPw }, xff: newXff(run) }) : null;
      const me = ok ? await call(base, "GET", "/api/auth/me", { cookie: cookieOf(ok) }) : null;
      const reuse = token ? await call(base, "POST", "/api/auth/accept-invite", { json: { token, name: "Invitee", password: genPassword() }, xff: newXff(run) }) : null;
      add("invite: link in the log, accepted once, the user is an active Editor", [
        ...judgeStatus("invite", inv, 201),
        ...(token ? [] : ["no invite link in the server log"]),
        ...(token && String(inv.json?.inviteLink ?? "").endsWith(token) ? [] : ["the reply link and the logged link differ"]),
        ...(peek ? judgeStatus("token check", peek, 200) : []),
        ...(weak ? judgeStatus("weak password", weak, 422) : []),
        ...(ok ? [...judgeStatus("accept", ok, 204), ...judgeCookie(ok.headers["set-cookie"])] : []),
        ...(me ? (me.json?.role === "editor" ? [] : ["accepted user is not an Editor"]) : []),
        ...(reuse ? judgeStatus("second use", reuse, 404) : []),
        ...(readFileSync(logFile, "utf8").slice(off).includes(newPw) ? ["the password is in the server log"] : []),
      ]);
      const inv2 = await write(ctx, "POST", "/api/admin/users", { cookie: admin, json: { email: mail("late"), name: "Check late", role: "editor" } });
      const uid2 = inv2.json?.user?.id as string | undefined;
      if (uid2) created.users.push(uid2);
      const t2 = String(inv2.json?.inviteLink ?? "").split("token=")[1] ?? "";
      const [tok] = uid2 ? await db.select().from(schema.authTokens).where(eq(schema.authTokens.userId, uid2)) : [];
      await db.update(schema.authTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.authTokens.userId, uid2 ?? randomUUID()));
      const peek2 = await call(base, "GET", `/api/auth/token/${t2}`, { xff: newXff(run) });
      const late = await call(base, "POST", "/api/auth/accept-invite", { json: { token: t2, name: "Late", password: genPassword() }, xff: newXff(run) });
      add("an expired invite is refused (valid 72 h)", [
        ...judgeStatus("invite", inv2, 201),
        ...judgeStatus("token check", peek2, 404),
        ...judgeStatus("accept", late, 404),
        ...(tok && Math.abs(tok.expiresAt.getTime() - tok.createdAt.getTime() - 72 * 3600_000) < 5_000 ? [] : ["invite lifetime is not 72 hours"]),
        ...(tok && /^[0-9a-f]{64}$/.test(tok.tokenHash) && tok.tokenHash !== t2 ? [] : ["token is not stored as a hash"]),
      ]);
    }
    {
      const resetPw = genPassword();
      const uid = await mkUser("reset", "editor", resetPw);
      const ip = newXff(run);
      const off = logSize(logFile);
      const r1 = await write(ctx, "POST", "/api/auth/request-reset", { json: { email: mail("reset") }, xff: ip });
      await new Promise((r) => setTimeout(r, 200));
      const first = linkFromLog(logFile, off, uid, "password_reset");
      const off2 = logSize(logFile);
      const r2 = await write(ctx, "POST", "/api/auth/request-reset", { json: { email: mail("reset") }, xff: ip });
      await new Promise((r) => setTimeout(r, 200));
      const second = linkFromLog(logFile, off2, uid, "password_reset");
      const oldUse = first ? await call(base, "POST", "/api/auth/reset-password", { json: { token: first, password: genPassword() }, xff: newXff(run) }) : null;
      const next = genPassword();
      const use = second ? await write(ctx, "POST", "/api/auth/reset-password", { json: { token: second, password: next }, xff: newXff(run) }) : null;
      const reuse = second ? await call(base, "POST", "/api/auth/reset-password", { json: { token: second, password: genPassword() }, xff: newXff(run) }) : null;
      const oldLogin = await call(base, "POST", "/api/auth/login", { json: { email: mail("reset"), password: resetPw }, xff: newXff(run) });
      const newLogin = await call(base, "POST", "/api/auth/login", { json: { email: mail("reset"), password: next }, xff: newXff(run) });
      if (newLogin.status === 204) ctx.writes.push({ label: "login", rows: 1 });
      add("reset: link in the log, a newer link cancels the older, single use, new password works", [
        ...judgeStatus("request 1", r1, 204),
        ...judgeStatus("request 2", r2, 204),
        ...(first && second ? [] : ["reset links not in the server log"]),
        ...(oldUse ? judgeStatus("older link", oldUse, 404) : []),
        ...(use ? judgeStatus("reset", use, 204) : []),
        ...(reuse ? judgeStatus("second use", reuse, 404) : []),
        ...judgeStatus("old password", oldLogin, 401),
        ...judgeStatus("new password", newLogin, 204),
      ]);
      // Expiry: a fresh link dated past its hour.
      const off3 = logSize(logFile);
      await write(ctx, "POST", "/api/auth/request-reset", { json: { email: mail("reset") }, xff: ip });
      await new Promise((r) => setTimeout(r, 200));
      const third = linkFromLog(logFile, off3, uid, "password_reset");
      const [tk] = await db.select().from(schema.authTokens).where(and(eq(schema.authTokens.userId, uid), isNull(schema.authTokens.usedAt)));
      await db.update(schema.authTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.authTokens.userId, uid));
      const expired = third ? await call(base, "POST", "/api/auth/reset-password", { json: { token: third, password: genPassword() }, xff: newXff(run) }) : null;
      add("an expired reset link is refused (valid 1 h)", [
        ...(third ? [] : ["no third reset link"]),
        ...(expired ? judgeStatus("expired reset", expired, 404) : []),
        ...(tk && Math.abs(tk.expiresAt.getTime() - tk.createdAt.getTime() - 3600_000) < 5_000 ? [] : ["reset lifetime is not 1 hour"]),
      ]);
      // Per email: 3 an hour, then silent (still 204, no new link). Three were sent above.
      const off4 = logSize(logFile);
      const silent = await call(base, "POST", "/api/auth/request-reset", { json: { email: mail("reset") }, xff: newXff(run) });
      await new Promise((r) => setTimeout(r, 200));
      const leaked = linkFromLog(logFile, off4, uid, "password_reset");
      const ip2 = newXff(run);
      const ipStatuses: number[] = [];
      for (let i = 0; i < 11; i++) ipStatuses.push((await call(base, "POST", "/api/auth/request-reset", { json: { email: mail(`nobody${i}`) }, xff: ip2 })).status);
      add("reset requests: 3 an hour per email (silent), 10 per address (429)", [
        ...judgeStatus("4th request", silent, 204),
        ...(leaked ? ["a 4th reset link was issued within the hour"] : []),
        ...(ipStatuses.slice(0, 10).every((s) => s === 204) ? [] : [`first 10 from one address: ${ipStatuses.slice(0, 10).join(",")}`]),
        ...(ipStatuses[10] === 429 ? [] : [`11th from one address: ${ipStatuses[10]}, want 429`]),
      ]);
      const ip3 = newXff(run);
      const tStatuses: number[] = [];
      for (let i = 0; i < 21; i++) tStatuses.push((await call(base, "GET", `/api/auth/token/${randomBytes(32).toString("base64url")}`, { xff: ip3 })).status);
      add("token checks: 20 per 15 minutes per address", [
        ...(tStatuses.slice(0, 20).every((s) => s === 404) ? [] : [`first 20: ${tStatuses.slice(0, 20).join(",")}`]),
        ...(tStatuses[20] === 429 ? [] : [`21st: ${tStatuses[20]}, want 429`]),
      ]);
    }
    {
      const weak = await runAdminCreate(["--email", mail("cli")], "password");
      const second = await runAdminCreate(["--email", mail("cli")], genPassword());
      const cliPw = genPassword();
      const extra = await runAdminCreate(["--email", mail("cli"), "--additional"], cliPw);
      const [u] = await db.select().from(schema.users).where(eq(schema.users.email, mail("cli")));
      if (u) created.users.push(u.id);
      add("admin:create refuses a weak password and a second Admin, creates one with --additional", [
        ...(weak.code === 1 && /common|at least 12/.test(weak.out) ? [] : [`weak password: exit ${weak.code} ${weak.out.trim().slice(0, 120)}`]),
        ...(second.code === 1 && /active Admin exists/.test(second.out) ? [] : [`second Admin: exit ${second.code} ${second.out.trim().slice(0, 120)}`]),
        ...(extra.code === 0 ? [] : [`--additional: exit ${extra.code} ${extra.out.trim().slice(0, 120)}`]),
        ...(u?.role === "admin" && u.status === "active" && u.passwordHash?.startsWith("scrypt$131072$8$1$") ? [] : ["created user is not an active Admin with an scrypt N=2^17 hash"]),
        ...([weak.out, second.out, extra.out].some((o) => o.includes(cliPw)) ? ["the password was printed"] : []),
      ]);
      if (u) await db.delete(schema.users).where(eq(schema.users.id, u.id));
    }
    {
      // Last active Admin: the run's Admin is the only one now.
      const selfDisable = await call(base, "PUT", `/api/admin/users/${adminId}`, { cookie: admin, json: { name: "Check admin", role: "admin", status: "disabled" } });
      const selfDemote = await call(base, "PUT", `/api/admin/users/${adminId}`, { cookie: admin, json: { name: "Check admin", role: "editor", status: "active" } });
      const selfDelete = await call(base, "DELETE", `/api/admin/users/${adminId}`, { cookie: admin, json: {} });
      const b = await mkUser("admin2", "admin", genPassword());
      const demoteOther = await write(ctx, "PUT", `/api/admin/users/${b}`, { cookie: admin, json: { name: "Check admin2", role: "editor", status: "active" } });
      add("the last active Admin cannot be disabled, demoted or deleted (409); another Admin can be demoted", [
        ...judgeStatus("disable self", selfDisable, 409),
        ...judgeStatus("demote self", selfDemote, 409),
        ...judgeStatus("delete self", selfDelete, 409),
        ...judgeStatus("demote other", demoteOther, 200),
      ]);
    }

    // ---------- media ----------
    const media: Record<string, Json> = {};
    {
      const img = await png(1600, 900, Number.parseInt(run.slice(0, 4), 16));
      const up = (bytes: Buffer, fields: Record<string, string>, name = "photo.png", type = "image/png", chunked = false) => {
        const m = multipart(fields, { name, bytes, type });
        return write(ctx, "POST", "/api/admin/media", { cookie: editor, body: m.body, type: m.type, chunked }, "POST /api/admin/media");
      };
      const alts = { altEn: `Check ${run} image`, altNl: `Check ${run} afbeelding`, isDecorative: "false" };
      const ok = await up(img, alts);
      media.main = ok.json;
      if (ok.json?.id) created.media.push(ok.json.id);
      const variants: Json[] = ok.json?.variants ?? [];
      const fetched = await Promise.all(variants.map((v: Json) => call(base, "GET", v.url)));
      const dup = await call(base, "POST", "/api/admin/media", { cookie: editor, ...(() => { const m = multipart(alts, { name: "again.png", bytes: img, type: "image/png" }); return { body: m.body, type: m.type }; })() });
      add("media: a valid image is stored with variants, the same bytes again return the same file", [
        ...judgeStatus("upload", ok, 201),
        ...(variants.length >= 2 && variants.some((v) => v.format === "webp") ? [] : [`variants: ${variants.map((v) => `${v.width}${v.format}`).join(",")}`]),
        ...fetched.flatMap((r, i) => judgeStatus(`variant ${variants[i].key}`, r, 200)),
        ...fetched.flatMap((r, i) => (String(r.headers["content-type"]).startsWith(`image/${variants[i].format}`) ? [] : [`variant ${variants[i].key} served as ${r.headers["content-type"]}`])),
        ...judgeStatus("duplicate", dup, 200),
        ...(dup.json?.id === ok.json?.id ? [] : ["duplicate made a new file"]),
      ]);
      const html = Buffer.from("<html><body>not an image</body></html>");
      const gif = Buffer.from("R0lGODlhAQABAAAAACw=", "base64");
      const wrong1 = await call(base, "POST", "/api/admin/media", { cookie: editor, ...(() => { const m = multipart(alts, { name: "fake.png", bytes: html, type: "image/png" }); return { body: m.body, type: m.type }; })() });
      const wrong2 = await call(base, "POST", "/api/admin/media", { cookie: editor, ...(() => { const m = multipart(alts, { name: "fake.jpg", bytes: gif, type: "image/jpeg" }); return { body: m.body, type: m.type }; })() });
      const big = Buffer.concat([img, Buffer.alloc(20 * 1024 * 1024 + 1 - img.byteLength + 10, 0)]);
      const over = await call(base, "POST", "/api/admin/media", { cookie: editor, chunked: true, ...(() => { const m = multipart(alts, { name: "big.png", bytes: big, type: "image/png" }); return { body: m.body, type: m.type }; })() });
      const small = multipart({ altEn: "Only English", isDecorative: "false" }, { name: "x.png", bytes: await png(40, 40, 3), type: "image/png" });
      const noAlt = await call(base, "POST", "/api/admin/media", { cookie: editor, body: small.body, type: small.type });
      add("media: wrong type by bytes (415), over 20 MB (413), alt text missing (422)", [
        ...judgeStatus("HTML named .png", wrong1, 415),
        ...judgeStatus("GIF named .jpg", wrong2, 415),
        ...judgeStatus("20 MB + 1", over, 413),
        ...judgeRefused("no Dutch alt", noAlt, 422, "altNl"),
      ]);
      const svg = await up(Buffer.from(HOSTILE_SVG), { altEn: "Check svg", altNl: "Check svg nl", isDecorative: "false" }, "hostile.svg", "image/svg+xml");
      if (svg.json?.id) created.media.push(svg.json.id);
      const stored = svg.json?.url ? await call(base, "GET", svg.json.url) : null;
      add("media: a hostile SVG is stored sanitised (script, handlers, foreignObject, external href removed)", [
        ...judgeStatus("svg upload", svg, 201),
        ...(stored ? [...judgeStatus("svg fetch", stored, 200), ...judgeSvg(stored.text)] : ["no stored SVG"]),
      ]);
      const v = media.main?.version;
      const edit = await write(ctx, "PUT", `/api/admin/media/${media.main?.id}`, { cookie: editor, json: { version: v, altEn: `Check ${run} edited`, altNl: `Check ${run} bewerkt`, captionEn: null, captionNl: null, isDecorative: false, focalX: 0.5, focalY: 0.5 } });
      const stale = await call(base, "PUT", `/api/admin/media/${media.main?.id}`, { cookie: editor, json: { version: v, altEn: "x", altNl: "y", captionEn: null, captionNl: null, isDecorative: false, focalX: null, focalY: null } });
      media.main = edit.json ?? media.main;
      add("media: alt text edit with the version read; a stale version is 409", [...judgeStatus("edit", edit, 200), ...judgeStatus("stale", stale, 409)]);
    }

    // ---------- content: seven types ----------
    const [anyService] = await db.select({ id: schema.services.id }).from(schema.services).where(eq(schema.services.status, "published")).limit(1);
    const [anyLabel] = await db.select({ id: schema.labels.id }).from(schema.labels).where(eq(schema.labels.status, "published")).limit(1);
    const mainMedia = media.main?.id as string;
    const meta = (s: string) => ({ metaTitle: `Check ${s}`, metaDescription: `Check description ${s}`, ogMediaId: null });
    type TypeRun = {
      type: string;
      body: (m: string, nlEmpty?: boolean) => Json;
      pages: (rec: Json) => { en: string; nl: string };
      itemPage: boolean;
      asAdmin?: boolean;
    };
    const slugs = (m: string) => ({ en: `check-${run}-${m.toLowerCase()}`, nl: `check-${run}-${m.toLowerCase()}-nl` });
    const types: TypeRun[] = [
      {
        type: "labels",
        body: (m, e) => ({
          key: `check-${run}`,
          name: `Check ${run} ${m}`,
          logoMediaId: null,
          logoDarkMediaId: null,
          leadReviewerName: null,
          translations: {
            en: { discipline: "Check", tagline: `Tagline ${m} EN`, description: doc(`Label ${m}`), websiteUrl: "https://example.com/" },
            nl: { discipline: "Check", tagline: e ? "" : `Tagline ${m} NL`, description: doc(`Label ${m}`), websiteUrl: "https://example.com/" },
          },
        }),
        pages: () => ({ en: FIXED_PATHS.about.en, nl: FIXED_PATHS.about.nl }),
        itemPage: false,
      },
      {
        type: "locations",
        body: (m, e) => ({
          countryCode: "NL",
          region: "europe",
          address: null,
          labelIds: anyLabel ? [anyLabel.id] : [],
          translations: { en: { city: `City${m}`, displayName: `Office ${m} EN` }, nl: { city: `City${m}`, displayName: e ? "" : `Office ${m} NL` } },
        }),
        pages: () => ({ en: FIXED_PATHS.contact.en, nl: FIXED_PATHS.contact.nl }),
        itemPage: false,
      },
      {
        type: "services",
        body: (m, e) => {
          const tr = (l: string, s: string) => ({
            slug: s,
            name: `Service ${m} ${l}`,
            shortName: `Svc ${m}`,
            subtitle: "Check subtitle",
            intro: doc(`Intro ${m}`),
            summary: "Check summary",
            keyServices: [{ title: "Check key", text: "Check text" }],
            idealFor: null,
            processSteps: [{ title: "Check step", text: "Check text" }],
            formLabel: `Check ${run}`,
            ...meta(m),
          });
          const s = slugs(m === "A" || m === "B" ? "svc" : `svc-${m}`);
          return { key: `check-${run}-${m.toLowerCase()}`, anchor: `check-${run}-${m.toLowerCase()}`, icon: null, labelIds: [], translations: { en: tr("EN", s.en), nl: { ...tr("NL", s.nl), summary: e ? "" : "Check summary" } } };
        },
        pages: (rec) => ({ en: itemPath("service", "en", rec.translations.en.slug), nl: itemPath("service", "nl", rec.translations.nl.slug) }),
        itemPage: true,
      },
      {
        type: "team-members",
        body: (m) => ({
          firstName: `Member${m}${run}`,
          lastName: null,
          photoMediaId: mainMedia,
          locationId: null,
          linkedinUrl: null,
          consentRecordedAt: iso(),
          labelIds: anyLabel ? [anyLabel.id] : [],
          translations: { en: { role: `Role ${m}` }, nl: { role: `Rol ${m}` } },
        }),
        pages: () => ({ en: FIXED_PATHS.team.en, nl: FIXED_PATHS.team.nl }),
        itemPage: false,
        asAdmin: true,
      },
      {
        type: "client-logos",
        body: (m) => ({
          name: `Client ${m} ${run}`,
          logoMediaId: mainMedia,
          websiteUrl: null,
          showOnHome: true,
          relatedCaseStudyId: null,
          permissionConfirmedAt: iso(),
          permissionNote: "Check",
        }),
        pages: () => ({ en: FIXED_PATHS.home.en, nl: FIXED_PATHS.home.nl }),
        itemPage: false,
        asAdmin: true,
      },
      {
        type: "case-studies",
        body: (m, e) => {
          const tr = (l: string, s: string) => ({
            slug: s,
            title: `Case ${m} ${l}`,
            cardTitle: "Check card",
            subtitle: "Check subtitle",
            cardSummary: "Check summary",
            metrics: [],
            aboutCompany: doc("About"),
            challenge: doc("Challenge"),
            strategy: doc("Strategy"),
            results: doc("Results"),
            ...meta(m),
          });
          const s = slugs(m === "A" || m === "B" ? "case" : `case-${m}`);
          return {
            clientName: `Check ${run}`,
            cardMediaId: mainMedia,
            heroMediaId: null,
            aboutMediaId: null,
            challengeMediaId: null,
            strategyMediaId: null,
            resultsMediaId: null,
            primaryServiceId: anyService?.id,
            serviceIds: anyService ? [anyService.id] : [],
            labelIds: [],
            galleryMediaIds: [],
            showOnHome: false,
            figuresConfirmedAt: null,
            ownerLabelLead: null,
            publishedAt: iso(),
            translations: { en: tr("EN", s.en), nl: e ? { ...tr("NL", s.nl), challenge: { type: "doc", content: [] } } : tr("NL", s.nl) },
          };
        },
        pages: (rec) => ({ en: itemPath("caseStudy", "en", rec.translations.en.slug), nl: itemPath("caseStudy", "nl", rec.translations.nl.slug) }),
        itemPage: true,
      },
      {
        type: "posts",
        body: (m, e) => {
          const s = slugs(m === "A" || m === "B" ? "post" : `post-${m}`);
          const tr = (l: string, sl: string) => ({ slug: sl, title: `Post ${m} ${l}`, excerpt: "Check excerpt", body: doc(`Body ${m}`), ...meta(m) });
          return {
            coverMediaId: mainMedia,
            authorTeamMemberId: null,
            labelId: null,
            relatedCaseStudyId: null,
            publishedAt: iso(),
            serviceIds: [],
            translations: e ? { en: tr("EN", s.en) } : { en: tr("EN", s.en), nl: tr("NL", s.nl) },
          };
        },
        pages: (rec) => ({ en: itemPath("post", "en", rec.translations.en.slug), nl: itemPath("post", "nl", rec.translations.nl?.slug ?? "none") }),
        itemPage: true,
      },
    ];
    const markerA = (t: TypeRun, l: "en" | "nl") =>
      ({ labels: `Tagline A ${l.toUpperCase()}`, locations: `Office A ${l.toUpperCase()}`, services: `Service A ${l.toUpperCase()}`, "team-members": `MemberA${run}`, "client-logos": `Client A ${run}`, "case-studies": `Case A ${l.toUpperCase()}`, posts: `Post A ${l.toUpperCase()}` })[t.type]!;
    const markerB = (t: TypeRun, l: "en" | "nl") => markerA(t, l).replace(/\bA\b|MemberA/, (x) => (x === "A" ? "B" : "MemberB"));

    for (const t of types) {
      const who = t.asAdmin ? admin : editor;
      const f: string[] = [];
      const c = await write(ctx, "POST", `/api/admin/${t.type}`, { cookie: who, json: t.body("A") });
      f.push(...judgeStatus("create", c, 201));
      let rec = c.json;
      if (rec?.id) created.items.push({ type: t.type, id: rec.id });
      if (!rec?.id) {
        add(`${t.type}: create, publish, edit, unpublish in both languages, seen on the next public request`, f);
        continue;
      }
      const pages = t.pages(rec);
      for (const l of ["en", "nl"] as const) f.push(...judgeMarker(`draft ${l} hidden`, await call(base, "GET", pages[l]), markerA(t, l), false, t.itemPage));
      const p = await write(ctx, "POST", `/api/admin/${t.type}/${rec.id}/publish`, { cookie: who, json: { version: rec.version } });
      f.push(...judgeStatus("publish", p, 200));
      rec = p.json ?? rec;
      for (const l of ["en", "nl"] as const) f.push(...judgeMarker(`published ${l}`, await call(base, "GET", pages[l]), markerA(t, l), true));
      const b = t.body("B");
      if (t.type === "labels") b.key = rec.key;
      const e = await write(ctx, "PUT", `/api/admin/${t.type}/${rec.id}`, { cookie: who, json: { ...b, version: rec.version } });
      f.push(...judgeStatus("edit", e, 200));
      rec = e.json ?? rec;
      for (const l of ["en", "nl"] as const) {
        const page = await call(base, "GET", pages[l]);
        f.push(...judgeMarker(`edited ${l} shows B`, page, markerB(t, l), true), ...judgeMarker(`edited ${l} drops A`, page, markerA(t, l), false));
      }
      const u = await write(ctx, "POST", `/api/admin/${t.type}/${rec.id}/unpublish`, { cookie: who, json: { version: rec.version } });
      f.push(...judgeStatus("unpublish", u, 200));
      for (const l of ["en", "nl"] as const) f.push(...judgeMarker(`unpublished ${l} hidden`, await call(base, "GET", pages[l]), markerB(t, l), false, t.itemPage));
      add(`${t.type}: create, publish, edit, unpublish in both languages, seen on the next public request`, f);
    }

    // Publish refusals: a language missing, alt text missing, title too long, consent and permission missing.
    {
      const f: string[] = [];
      for (const t of types.filter((x) => x.type !== "team-members" && x.type !== "client-logos")) {
        const b = t.body("C", true);
        if (t.type === "labels") b.key = `check-${run}-c`;
        if (t.type === "services") b.key = `check-${run}-c`;
        const c = await write(ctx, "POST", `/api/admin/${t.type}`, { cookie: editor, json: b });
        if (c.json?.id) created.items.push({ type: t.type, id: c.json.id });
        if (c.status !== 201) {
          f.push(`${t.type} incomplete create: ${c.status} ${c.text.slice(0, 160)}`);
          continue;
        }
        const pub = await call(base, "POST", `/api/admin/${t.type}/${c.json.id}/publish`, { cookie: editor, json: t.type === "posts" ? { version: 1, locales: ["en", "nl"] } : { version: 1 } });
        const field = { labels: "nl.tagline", locations: "nl.displayName", services: "nl.summary", "case-studies": "nl.challenge", posts: "nl" }[t.type]!;
        f.push(...judgeRefused(`${t.type} missing Dutch`, pub, 422, field));
      }
      // Alt text: a file whose Dutch alt is gone (as a migrated file can be) blocks the case study that uses it.
      const altless = await png(64, 64, 99);
      const m = multipart({ altEn: `Check ${run} altless`, altNl: `Check ${run} altless nl`, isDecorative: "false" }, { name: "altless.png", bytes: altless, type: "image/png" });
      const up = await write(ctx, "POST", "/api/admin/media", { cookie: editor, body: m.body, type: m.type });
      if (up.json?.id) created.media.push(up.json.id);
      await db.delete(schema.mediaTranslations).where(and(eq(schema.mediaTranslations.mediaId, up.json?.id ?? randomUUID()), eq(schema.mediaTranslations.locale, "nl")));
      const cs = types.find((x) => x.type === "case-studies")!.body("D");
      cs.cardMediaId = up.json?.id;
      const c = await write(ctx, "POST", "/api/admin/case-studies", { cookie: editor, json: cs });
      if (c.json?.id) created.items.push({ type: "case-studies", id: c.json.id });
      const pub = await call(base, "POST", `/api/admin/case-studies/${c.json?.id}/publish`, { cookie: editor, json: { version: 1 } });
      f.push(...judgeRefused("case study with an image without Dutch alt", pub, 422, "nl.alt.cardMediaId"));
      // Title: 49 characters plus " | Bloodline" is 61 graphemes.
      const sv = types.find((x) => x.type === "services")!.body("E");
      sv.translations.en.metaTitle = "x".repeat(49);
      sv.translations.nl.metaDescription = "y".repeat(156);
      const s = await write(ctx, "POST", "/api/admin/services", { cookie: editor, json: sv });
      if (s.json?.id) created.items.push({ type: "services", id: s.json.id });
      const sp = await call(base, "POST", `/api/admin/services/${s.json?.id}/publish`, { cookie: editor, json: { version: 1 } });
      f.push(...judgeRefused("meta title over 60 with the suffix", sp, 422, "en.metaTitle"), ...judgeRefused("meta description over 155", sp, 422, "nl.metaDescription"));
      // Consent and permission (Admin-only fields; an Editor may not set them).
      const tm = types.find((x) => x.type === "team-members")!.body("F");
      const tmEditor = await call(base, "POST", "/api/admin/team-members", { cookie: editor, json: tm });
      f.push(...judgeStatus("Editor sets consent", tmEditor, 403));
      tm.consentRecordedAt = null;
      const tmc = await write(ctx, "POST", "/api/admin/team-members", { cookie: editor, json: tm });
      if (tmc.json?.id) created.items.push({ type: "team-members", id: tmc.json.id });
      f.push(...judgeRefused("team member without consent", await call(base, "POST", `/api/admin/team-members/${tmc.json?.id}/publish`, { cookie: editor, json: { version: 1 } }), 422, "consentRecordedAt"));
      const lg = types.find((x) => x.type === "client-logos")!.body("G");
      lg.permissionConfirmedAt = null;
      lg.permissionNote = null;
      const lgc = await write(ctx, "POST", "/api/admin/client-logos", { cookie: editor, json: lg });
      if (lgc.json?.id) created.items.push({ type: "client-logos", id: lgc.json.id });
      f.push(...judgeRefused("client logo without permission", await call(base, "POST", `/api/admin/client-logos/${lgc.json?.id}/publish`, { cookie: editor, json: { version: 1 } }), 422, "permissionConfirmedAt"));
      add("publish is refused for a missing language, missing alt text, long title or description, no consent, no permission", f);
    }
    {
      // A Dutch only blog post goes live in Dutch only.
      const t = types.find((x) => x.type === "posts")!;
      const b = t.body("H");
      b.translations = { nl: { ...b.translations.en, slug: `check-${run}-nl-only`, title: `Post H NL ${run}` } };
      const c = await write(ctx, "POST", "/api/admin/posts", { cookie: editor, json: b });
      if (c.json?.id) created.items.push({ type: "posts", id: c.json.id });
      const pub = await write(ctx, "POST", `/api/admin/posts/${c.json?.id}/publish`, { cookie: editor, json: { version: 1, locales: ["nl"] } });
      const nl = await call(base, "GET", itemPath("post", "nl", `check-${run}-nl-only`));
      const en = await call(base, "GET", itemPath("post", "en", `check-${run}-nl-only`));
      add("a blog post can go live in Dutch only", [...judgeStatus("publish nl", pub, 200), ...judgeMarker("Dutch page", nl, `Post H NL ${run}`, true), ...judgeStatus("English page", en, 404)]);
    }
    {
      // Slug change on a published service: the old URL redirects to the new one in one hop.
      const t = types.find((x) => x.type === "services")!;
      const b = t.body("I");
      b.key = `check-${run}-i`;
      const c = await write(ctx, "POST", "/api/admin/services", { cookie: editor, json: b });
      if (c.json?.id) created.items.push({ type: "services", id: c.json.id });
      const p = await write(ctx, "POST", `/api/admin/services/${c.json?.id}/publish`, { cookie: editor, json: { version: 1 } });
      const moved = { ...b, version: p.json?.version, translations: { ...b.translations, en: { ...b.translations.en, slug: `check-${run}-moved` } } };
      const e = await write(ctx, "PUT", `/api/admin/services/${c.json?.id}`, { cookie: editor, json: moved });
      const oldPath = itemPath("service", "en", b.translations.en.slug);
      const newPath = itemPath("service", "en", `check-${run}-moved`);
      const first = await call(base, "GET", oldPath);
      const second = await call(base, "GET", newPath);
      for (const r of e.json?.createdRedirects ?? []) {
        const [row] = await db.select({ id: schema.redirects.id }).from(schema.redirects).where(eq(schema.redirects.fromPath, r.fromPath));
        if (row) created.redirects.push(row.id);
      }
      add("a slug change on a published item redirects the old URL in one hop", [...judgeStatus("edit", e, 200), ...judgeOneHop("old URL", first, newPath, second)]);
      await write(ctx, "POST", `/api/admin/services/${c.json?.id}/unpublish`, { cookie: editor, json: { version: e.json?.version } });
    }
    {
      const used = await call(base, "DELETE", `/api/admin/media/${mainMedia}`, { cookie: editor, json: {} });
      add("media in use cannot be deleted (409 with the users)", [...judgeStatus("delete used", used, 409), ...((used.json?.usedBy ?? []).length ? [] : ["no usedBy list"])]);
    }

    // ---------- bulk actions ----------
    {
      const versionOf = (it: Json) => ({ id: it.id as string, version: it.version as number });
      const make = async (type: string, body: Json, cookie = admin) => {
        const c = await write(ctx, "POST", `/api/admin/${type}`, { cookie, json: body });
        if (c.json?.id) created.items.push({ type, id: c.json.id });
        if (c.status !== 201) throw new Error(`bulk fixture ${type}: ${c.status} ${c.text.slice(0, 200)}`);
        return c.json;
      };
      const bulk = (type: string, action: string, cookie: string, json: Json) => write(ctx, "POST", `/api/admin/${type}/bulk/${action}`, { cookie, json }, `bulk ${type} ${action}`);
      const read = async (type: string, id: string) => (await call(base, "GET", `/api/admin/${type}/${id}`, { cookie: admin })).json;
      const contentVersion = async () => (await db.select({ v: schema.siteSettings.contentVersion }).from(schema.siteSettings).where(eq(schema.siteSettings.id, 1)))[0]?.v ?? 0;
      const audited = async (action: string, ids: string[]) =>
        (await db.select({ id: schema.auditLog.entityId }).from(schema.auditLog).where(and(eq(schema.auditLog.action, action as "publish"), inArray(schema.auditLog.entityId, ids)))).map((r) => String(r.id));

      const f: string[] = [];
      for (const t of types) {
        const items: Json[] = [];
        for (const m of ["Qa", "Qb"]) {
          const b = t.body(m);
          if (t.type === "labels") b.key = `check-${run}-${m.toLowerCase()}`;
          items.push(await make(t.type, b));
        }
        const ids = items.map((i) => i.id as string);
        const marker = (m: string) => ({ labels: `Tagline ${m} EN`, locations: `Office ${m} EN`, services: `Service ${m} EN`, "team-members": `Member${m}${run}`, "client-logos": `Client ${m} ${run}`, "case-studies": `Case ${m} EN`, posts: `Post ${m} EN` })[t.type]!;
        const seen = async (label: string, present: boolean) => {
          for (const [i, m] of ["Qa", "Qb"].entries()) f.push(...judgeMarker(`${t.type} ${label} ${m}`, await call(base, "GET", t.pages(items[i]).en), marker(m), present, t.itemPage));
        };
        let now: Json[] = items;
        for (const [action, audit, status] of [["publish", "publish", "published"], ["unpublish", "unpublish", "draft"], ["archive", "archive", "archived"]] as const) {
          const v = await contentVersion();
          const r = await bulk(t.type, action, editor, { items: now.map(versionOf) });
          f.push(...judgeBulk(`${t.type} ${action}`, r, ids), ...judgeItemAudit(`${t.type} ${action}`, await audited(audit, ids), ids, [v, await contentVersion()]));
          now = await Promise.all(ids.map((id) => read(t.type, id)));
          f.push(...now.filter((x) => x?.status !== status).map((x) => `${t.type} ${action}: ${x?.id} is ${x?.status}`));
          if (action !== "archive") await seen(action, action === "publish");
        }
        const v = await contentVersion();
        const r = await bulk(t.type, "delete", admin, { items: now.map(versionOf) });
        f.push(...judgeBulk(`${t.type} delete`, r, ids), ...judgeItemAudit(`${t.type} delete`, await audited("delete", ids), ids, [v, await contentVersion()]));
        for (const id of ids) f.push(...judgeStatus(`${t.type} after delete`, await call(base, "GET", `/api/admin/${t.type}/${id}`, { cookie: admin }), 404));
      }
      add("bulk publish, move to draft, archive and delete work on all seven types, with an audit row per item", f);

      const member = types.find((x) => x.type === "team-members")!;
      const logo = types.find((x) => x.type === "client-logos")!;
      const noDate = (b: Json, field: string) => ({ ...b, [field]: null });
      {
        // Good, no consent, stale, unknown, good: the refused ones change nothing and do not stop the last one.
        const good = await make("team-members", member.body("Qc"));
        const bare = await make("team-members", noDate(member.body("Qd"), "consentRecordedAt"));
        const old = await make("team-members", member.body("Qe"));
        const last = await make("team-members", member.body("Qf"));
        const ghost = randomUUID();
        const sent = [versionOf(good), versionOf(bare), { id: old.id, version: old.version + 1 }, { id: ghost, version: 1 }, versionOf(last)];
        const r = await bulk("team-members", "publish", editor, { items: sent });
        const after = await Promise.all([good, bare, old, last].map((x) => read("team-members", x.id)));
        const staleDelete = await call(base, "POST", "/api/admin/team-members/bulk/delete", { cookie: admin, json: { items: [{ id: old.id, version: old.version + 1 }] } });
        add("bulk publish with refused items: the others go live, each refusal has its reason, nothing is dated silently", [
          ...judgeBulk("mixed publish", r, sent.map((x) => x.id), { [bare.id]: "publish_rules_failed:consentRecordedAt", [old.id]: "version_conflict", [ghost]: "not_found" }),
          ...(after.map((x) => x?.status).join() === "published,draft,draft,published" ? [] : [`states after: ${after.map((x) => x?.status).join()}`]),
          ...(after[1]?.consentRecordedAt === null && after[1]?.version === bare.version ? [] : ["the member without consent was changed"]),
          ...judgeBulk("delete with a stale version", staleDelete, [old.id], { [old.id]: "version_conflict" }),
          ...judgeStatus("item kept after the stale delete", await call(base, "GET", `/api/admin/team-members/${old.id}`, { cookie: admin }), 200),
        ]);
      }
      {
        const fake = (n: number) => Array.from({ length: n }, () => ({ id: randomUUID(), version: 1 }));
        const twice = randomUUID();
        const at = (items: Json) => call(base, "POST", "/api/admin/posts/bulk/publish", { cookie: editor, json: { items } });
        const cap = fake(100);
        add("bulk lists: empty, over 100, a repeated id and an item without a version are refused; 100 are answered", [
          ...judgeRefused("empty", await at([]), 400, "items"),
          ...judgeRefused("101 items", await at(fake(101)), 400, "items"),
          ...judgeRefused("repeated id", await at([{ id: twice, version: 1 }, { id: twice.toUpperCase(), version: 1 }]), 400, "items"),
          ...judgeStatus("no version", await at([{ id: twice }]), 400),
          ...judgeBulk("100 items", await at(cap), cap.map((x) => x.id), Object.fromEntries(cap.map((x) => [x.id, "not_found"]))),
        ]);
      }
      {
        const f2: string[] = [];
        const date = new Date(Date.now() - 86_400_000).toISOString();
        for (const [t, field] of [[member, "consentRecordedAt"], [logo, "permissionConfirmedAt"]] as const) {
          const made = [await make(t.type, noDate(t.body("Qg"), field)), await make(t.type, noDate(t.body("Qh"), field))];
          const items = made.map(versionOf);
          const ids = items.map((i) => i.id);
          f2.push(
            ...judgeStatus(`${t.type} date as Editor`, await call(base, "POST", `/api/admin/${t.type}/bulk/confirmed-date`, { cookie: editor, json: { items, date } }), 403),
            ...judgeStatus(`${t.type} delete as Editor`, await call(base, "POST", `/api/admin/${t.type}/bulk/delete`, { cookie: editor, json: { items } }), 403),
            ...judgeRefused(`${t.type} empty date`, await call(base, "POST", `/api/admin/${t.type}/bulk/confirmed-date`, { cookie: admin, json: { items, date: null } }), 400, "date"),
          );
          const untouched = await Promise.all(ids.map((id) => read(t.type, id)));
          f2.push(...untouched.filter((x) => x?.[field] !== null || x?.version !== 1).map((x) => `${t.type}: ${x?.id} changed by a refused request`));
          f2.push(...judgeBulk(`${t.type} date`, await bulk(t.type, "confirmed-date", admin, { items, date }), ids));
          const dated = await Promise.all(ids.map((id) => read(t.type, id)));
          f2.push(...dated.filter((x) => Date.parse(x?.[field]) !== Date.parse(date)).map((x) => `${t.type}: date is ${x?.[field]}`));
          f2.push(...dated.filter((x) => x?.status !== "draft").map((x) => `${t.type}: ${x?.id} went ${x?.status} when the date was set`));
          f2.push(...judgeBulk(`${t.type} publish after the date`, await bulk(t.type, "publish", editor, { items: dated.map(versionOf) }), ids));
        }
        add("bulk dates and bulk delete are Admin only; a date is stored, does not publish, and publishing then works", f2);
      }
      {
        const cs = await make("case-studies", types.find((x) => x.type === "case-studies")!.body("Qi"));
        const cl = await make("client-logos", { ...logo.body("Qj"), showOnHome: false });
        const f3: string[] = [];
        for (const [type, rec] of [["case-studies", cs], ["client-logos", cl]] as const) {
          let version = rec.version as number;
          for (const showOnHome of [true, false]) {
            f3.push(...judgeBulk(`${type} home ${showOnHome}`, await bulk(type, "show-on-home", editor, { items: [{ id: rec.id, version }], showOnHome }), [rec.id]));
            const after = await read(type, rec.id);
            if (after?.showOnHome !== showOnHome) f3.push(`${type}: showOnHome is ${after?.showOnHome}, want ${showOnHome}`);
            version = after?.version;
          }
        }
        for (const [type, action] of [["services", "show-on-home"], ["posts", "confirmed-date"]]) f3.push(...judgeStatus(`${type} ${action}`, await call(base, "POST", `/api/admin/${type}/bulk/${action}`, { cookie: admin, json: {} }), 404));
        // A label a team member points at stays; the other one in the same request goes.
        const lb = types.find((x) => x.type === "labels")!;
        const used = await make("labels", { ...lb.body("Qk"), key: `check-${run}-qk` });
        const free = await make("labels", { ...lb.body("Ql"), key: `check-${run}-ql` });
        await make("team-members", { ...member.body("Qm"), labelIds: [used.id] });
        f3.push(...judgeStatus("single delete of a label in use", await call(base, "DELETE", `/api/admin/labels/${used.id}`, { cookie: admin, json: {} }), 409));
        const r = await bulk("labels", "delete", admin, { items: [versionOf(used), versionOf(free)] });
        f3.push(...judgeBulk("delete a label in use", r, [used.id, free.id], { [used.id]: "still_referenced" }));
        f3.push(...judgeStatus("label in use", await call(base, "GET", `/api/admin/labels/${used.id}`, { cookie: admin }), 200), ...judgeStatus("free label", await call(base, "GET", `/api/admin/labels/${free.id}`, { cookie: admin }), 404));
        add("bulk home page switch on the two types that have it; bulk delete keeps an item others use", f3);
      }
      // Items the bulk delete removed are no longer the run's to clean up.
      for (const it of [...created.items]) if ((await call(base, "GET", `/api/admin/${it.type}/${it.id}`, { cookie: admin })).status === 404) created.items.splice(created.items.indexOf(it), 1);
    }

    // ---------- pages and settings ----------
    {
      const pages = await call(base, "GET", "/api/admin/pages", { cookie: editor });
      const home = (pages.json?.items ?? []).find((x: Json) => x.pageKey === "home");
      const tr = (l: "en" | "nl") => {
        const { updatedAt: _u, ...rest } = home.translations[l];
        return rest;
      };
      const marker = `Check ${run}`;
      const put = home
        ? await write(ctx, "PUT", "/api/admin/pages/home", { cookie: editor, json: { version: home.version, translations: { en: { ...tr("en"), metaTitle: marker }, nl: tr("nl") } } })
        : null;
      const seen = await call(base, "GET", "/");
      const back = put?.json
        ? await write(ctx, "PUT", "/api/admin/pages/home", { cookie: editor, json: { version: put.json.version, translations: { en: tr("en"), nl: tr("nl") } } })
        : null;
      const restored = await call(base, "GET", "/");
      const legal = (pages.json?.items ?? []).find((x: Json) => x.pageKey === "privacy");
      const legalTry = legal
        ? await call(base, "PUT", "/api/admin/pages/privacy", {
            cookie: editor,
            json: { version: legal.version, translations: { en: { ...((({ updatedAt: _u, ...r }) => r)(legal.translations.en)), body: doc("Changed") }, nl: (({ updatedAt: _u, ...r }) => r)(legal.translations.nl) } },
          })
        : null;
      add("page SEO fields: an edit is on the next public load; the legal text is Admin only", [
        ...(home ? [] : ["no home page row"]),
        ...(put ? judgeStatus("edit", put, 200) : []),
        ...judgeMarker("home title", seen, `<title>${marker} | Bloodline</title>`, true),
        ...(back ? judgeStatus("restore", back, 200) : []),
        ...judgeMarker("home restored", restored, `<title>${marker}`, false),
        ...(legalTry ? judgeStatus("Editor edits legal text", legalTry, 403) : ["no privacy page row"]),
      ]);
      const se = await call(base, "GET", "/api/admin/settings", { cookie: editor });
      const sa = await call(base, "GET", "/api/admin/settings", { cookie: admin });
      const { updatedAt: _u, updatedBy: _b, redirectsVersion: _r, contentVersion: _c, ...writable } = sa.json ?? {};
      const keep = Object.fromEntries(Object.entries(writable).filter(([k]) => ["version", "organizationName", "legalName", "publicEmail", "openingHours", "sameAs", "defaultOgMediaId", "contactRecipients", "submissionRetentionMonths"].includes(k)));
      const empty = await call(base, "PUT", "/api/admin/settings", { cookie: admin, json: { ...keep, contactRecipients: [] } });
      const sp = await write(ctx, "PUT", "/api/admin/settings", { cookie: admin, json: { ...keep, contactRecipients: [mail("to")] } });
      const stale = await call(base, "PUT", "/api/admin/settings", { cookie: admin, json: { ...keep, contactRecipients: [mail("to")] } });
      add("settings: recipients hidden from Editors, 1 to 10 required, Admin saves with the version read", [
        ...judgeStatus("editor read", se, 200),
        ...judgeRefused("no recipients", empty, 400, "contactRecipients"),
        ...judgeStatus("stale version", stale, 409),
        ...("contactRecipients" in (se.json ?? {}) ? ["Editor sees the recipients"] : []),
        ...("contactRecipients" in (sa.json ?? {}) ? [] : ["Admin does not see the recipients"]),
        ...judgeStatus("admin save", sp, 200),
      ]);
    }

    // ---------- redirects ----------
    {
      const from = `/check-${run}-old/`;
      const c = await write(ctx, "POST", "/api/admin/redirects", { cookie: admin, json: { fromPath: from, toPath: "/about-us/", statusCode: 301, note: null } });
      if (c.json?.id) created.redirects.push(c.json.id);
      const h1 = await call(base, "GET", from);
      const h1b = await call(base, "GET", "/about-us/");
      const e = await write(ctx, "PUT", `/api/admin/redirects/${c.json?.id}`, { cookie: admin, json: { fromPath: from, toPath: "/contact/", statusCode: 301, note: "check" } });
      const h2 = await call(base, "GET", from);
      const h2b = await call(base, "GET", "/contact/");
      const chainFrom = `/check-${run}-chain/`;
      const ch = await write(ctx, "POST", "/api/admin/redirects", { cookie: admin, json: { fromPath: chainFrom, toPath: from, statusCode: 301, note: null } });
      if (ch.json?.id) created.redirects.push(ch.json.id);
      const h3 = await call(base, "GET", chainFrom);
      const test = await call(base, "POST", "/api/admin/redirects/test", { cookie: editor, json: { path: chainFrom } });
      const live = await call(base, "POST", "/api/admin/redirects", { cookie: admin, json: { fromPath: "/about-us/", toPath: "/contact/", statusCode: 301, note: null } });
      const dup = await call(base, "POST", "/api/admin/redirects", { cookie: admin, json: { fromPath: from.toUpperCase().replace("CHECK", "check"), toPath: "/", statusCode: 301, note: null } });
      const toSource = await call(base, "POST", "/api/admin/redirects", { cookie: admin, json: { fromPath: `/check-${run}-x/`, toPath: chainFrom, statusCode: 301, note: null } });
      const loop = await call(base, "PUT", `/api/admin/redirects/${c.json?.id}`, { cookie: admin, json: { fromPath: from, toPath: from, statusCode: 301, note: null } });
      add("redirects: create and edit are on the public site in one hop; chains resolved; live page, duplicate and loop refused", [
        ...judgeStatus("create", c, 201),
        ...judgeOneHop("after create", h1, "/about-us/", h1b),
        ...judgeStatus("edit", e, 200),
        ...judgeOneHop("after edit", h2, "/contact/", h2b),
        ...judgeStatus("chain create", ch, 201),
        ...judgeOneHop("chain source", h3, "/contact/", h2b),
        ...(test.json?.status === 301 && test.json?.location === "/contact/" ? [] : [`test endpoint: ${test.text.slice(0, 120)}`]),
        ...judgeRefused("live page source", live, 422, "fromPath"),
        ...judgeStatus("duplicate", dup, 409),
        ...judgeRefused("loop on edit", loop, 422, "toPath"),
        ...(toSource.status === 201 && toSource.json?.toPath === "/contact/" ? (created.redirects.push(toSource.json.id), []) : [`redirect to a redirect source not resolved: ${toSource.status} ${toSource.text.slice(0, 100)}`]),
      ]);
      for (const id of [...created.redirects]) {
        const d = await write(ctx, "DELETE", `/api/admin/redirects/${id}`, { cookie: admin, json: {} });
        if (d.status === 204) created.redirects.splice(created.redirects.indexOf(id), 1);
      }
      const gone = await call(base, "GET", from);
      add("a deleted redirect stops at once", judgeStatus("after delete", gone, 404));

      // Off-site targets (QA-M1): scheme-relative, backslash and plain http are refused on create and import, and the
      // test tool answers 404 for them; floor: an absolute https target (data-model.md 4.16) is still accepted.
      const bad = ["//evil.example/", "/\\evil.example", "/%2F%2Fevil.example", "http://evil.example/", " //evil.example/"];
      const fails: string[] = [];
      for (const [i, to] of bad.entries()) {
        const r = await call(base, "POST", "/api/admin/redirects", { cookie: admin, json: { fromPath: `/check-${run}-off${i}/`, toPath: to, statusCode: 301, note: null } });
        fails.push(...judgeRefused(`create to ${JSON.stringify(to)}`, r, 422, "toPath"));
      }
      const imp = await call(base, "POST", "/api/admin/redirects/import", { cookie: admin, json: { csv: bad.map((t, i) => `/check-${run}-imp${i}/,${t},301`).join("\n") } });
      if (imp.status !== 200 || imp.json?.rejected?.length !== bad.length) fails.push(`import dry run: ${imp.status} ${imp.text.slice(0, 160)}`);
      for (const path of ["//evil.example/", "/\\evil.example"]) {
        const t = await call(base, "POST", "/api/admin/redirects/test", { cookie: editor, json: { path } });
        if (t.json?.status !== 404 || t.json?.location !== null || t.json?.rule !== "unsafe") fails.push(`test tool on ${JSON.stringify(path)}: ${t.text.slice(0, 120)}`);
      }
      const ok = await write(ctx, "POST", "/api/admin/redirects", { cookie: admin, json: { fromPath: `/check-${run}-https/`, toPath: "https://example.com/page", statusCode: 301, note: null } });
      fails.push(...judgeStatus("https target", ok, 201));
      if (ok.json?.id) await write(ctx, "DELETE", `/api/admin/redirects/${ok.json.id}`, { cookie: admin, json: {} });
      add("redirects: off-site targets refused on create, import and the test tool; an https target still accepted", fails);
    }

    // ---------- submissions ----------
    {
      const values = [`=HYPERLINK("https://evil.example","x")`, `+SUM(1,2)`, `-2+3`, `@cmd`];
      assertRunning("submissions");
      const rows = await db
        .insert(schema.contactSubmissions)
        .values([
          { locale: "en", name: values[0]!, email: mail("sub1"), company: values[1]!, topic: "other", message: values[2]!, sourcePath: "/contact/", privacyNoticeVersion: "check", emailStatus: "failed", emailAttempts: 5 },
          { locale: "nl", name: values[3]!, email: mail("sub2"), company: null, topic: "other", message: "Check", sourcePath: "/nl/contact/", privacyNoticeVersion: "check", emailStatus: "pending" },
        ])
        .returning({ id: schema.contactSubmissions.id });
      created.submissions.push(...rows.map((r) => r.id));
      const list = await call(base, "GET", `/api/admin/submissions?q=${encodeURIComponent(accountPattern("api", run).slice(0, -2))}`, { cookie: admin });
      const view = await write(ctx, "GET", `/api/admin/submissions/${rows[0]!.id}`, { cookie: admin }, "view submission (marks read)");
      const csv = await write(ctx, "GET", `/api/admin/submissions/export.csv?from=${new Date().toISOString().slice(0, 10)}`, { cookie: admin }, "export submissions");
      const resend = await write(ctx, "POST", `/api/admin/submissions/${rows[0]!.id}/resend`, { cookie: admin, json: {} });
      const [after] = await db.select().from(schema.contactSubmissions).where(eq(schema.contactSubmissions.id, rows[0]!.id));
      const busy = await call(base, "POST", `/api/admin/submissions/${rows[1]!.id}/resend`, { cookie: admin, json: {} });
      add("submissions: list, view marks read, CSV export neutralises = + - @, resend", [
        ...judgeStatus("list", list, 200),
        ...((list.json?.items ?? []).length === 2 ? [] : [`list found ${(list.json?.items ?? []).length} of 2`]),
        ...((list.json?.items ?? []).some((x: Json) => "ipHash" in x) ? ["list exposes the IP hash"] : []),
        ...judgeStatus("view", view, 200),
        ...(view.json?.status === "read" ? [] : ["opening did not mark it read"]),
        ...judgeStatus("export", csv, 200),
        ...(String(csv.headers["content-disposition"]).includes("attachment") ? [] : ["export is not an attachment"]),
        ...judgeCsv(csv.text, values),
        ...judgeStatus("resend", resend, 200),
        ...(after?.emailStatus === "sent" ? [] : [`after resend the mail status is ${after?.emailStatus}`]),
        ...judgeStatus("resend while pending", busy, 409),
      ]);
      const del = await write(ctx, "DELETE", `/api/admin/submissions/${rows[1]!.id}`, { cookie: admin, json: {} });
      if (del.status === 204) created.submissions.splice(created.submissions.indexOf(rows[1]!.id), 1);
      add("a submission can be deleted", judgeStatus("delete", del, 204));
    }

    // ---------- export, audit, clean-up through the API ----------
    {
      const ex = await write(ctx, "GET", "/api/admin/export/content.json", { cookie: admin }, "export content");
      const keys = Object.keys(ex.json ?? {});
      add("content export has every content table and no recipients", [
        ...judgeStatus("export", ex, 200),
        ...["labels", "services", "case_studies", "posts", "post_translations", "media", "redirects", "site_settings"].filter((k) => !keys.includes(k)).map((k) => `export lacks ${k}`),
        ...(ex.text.includes("contactRecipients") ? ["export includes the recipients"] : []),
      ]);
      const f: string[] = [];
      for (const it of [...created.items].reverse()) {
        const d = await write(ctx, "DELETE", `/api/admin/${it.type}/${it.id}`, { cookie: admin, json: {} });
        if (d.status === 204) created.items.splice(created.items.indexOf(it), 1);
        else f.push(`delete ${it.type}: ${d.status} ${d.text.slice(0, 100)}`);
      }
      for (const id of [...created.media]) {
        const before = await call(base, "GET", `/api/admin/media/${id}`, { cookie: editor });
        const urls: string[] = [before.json?.url, ...(before.json?.variants ?? []).map((v: Json) => v.url)].filter(Boolean);
        const d = await write(ctx, "DELETE", `/api/admin/media/${id}`, { cookie: editor, json: {} });
        if (d.status === 204) created.media.splice(created.media.indexOf(id), 1);
        else f.push(`delete media: ${d.status} ${d.text.slice(0, 100)}`);
        if (!urls.length) f.push(`media ${id}: no stored files listed before delete`);
        for (const u of urls) if ((await call(base, "GET", u)).status !== 404) f.push(`${u} still served after delete`);
      }
      add("Admin deletes every item and file the run made", f);
      const au = await call(base, "GET", `/api/admin/audit?userId=${adminId}&pageSize=5`, { cookie: admin });
      add("audit log lists the run's writes", [...judgeStatus("audit", au, 200), ...((au.json?.total ?? 0) > 10 ? [] : [`audit total ${au.json?.total}`])]);
      add(`an audit row for every write in the run (${ctx.writes.length} writes)`, judgeAudit(ctx.writes, 60));
    }
  } finally {
    await clean.run();
  }
  return ctx.cases;
}

// Removes what the run made directly in the database (anything the API deletes above already went), and puts the page
// versions and the settings row back so a later seed run sees no admin edit.
async function cleanup(
  db: Ctx["db"],
  run: string,
  created: { users: string[]; media: string[]; redirects: string[]; submissions: string[]; items: { type: string; id: string }[] },
  pageVersions: { key: string; locale: string; version: number }[],
  settings: typeof schema.siteSettings.$inferSelect | undefined,
) {
  const tables: Record<string, unknown> = {
    labels: schema.labels,
    locations: schema.locations,
    services: schema.services,
    "team-members": schema.teamMembers,
    "client-logos": schema.clientLogos,
    "case-studies": schema.caseStudies,
    posts: schema.posts,
  };
  for (const it of created.items.reverse()) {
    const t = tables[it.type] as typeof schema.labels;
    await db.delete(t).where(eq(t.id, it.id));
  }
  await db.delete(schema.redirects).where(like(schema.redirects.fromPath, `/check-${run}%`));
  await db.delete(schema.redirects).where(like(schema.redirects.toPath, `%check-${run}%`));
  if (created.media.length) await db.delete(schema.media).where(inArray(schema.media.id, created.media));
  if (created.submissions.length) await db.delete(schema.contactSubmissions).where(inArray(schema.contactSubmissions.id, created.submissions));
  await db.delete(schema.users).where(like(schema.users.email, accountPattern("api", run)));
  for (const p of pageVersions) {
    await db
      .update(schema.fixedPageTranslations)
      .set({ version: p.version })
      .where(and(eq(schema.fixedPageTranslations.pageKey, p.key as "home"), eq(schema.fixedPageTranslations.locale, p.locale as "en")));
  }
  if (settings) {
    const { id: _id, updatedAt: _u, ...values } = settings;
    await db.update(schema.siteSettings).set(values).where(eq(schema.siteSettings.id, 1));
  }
}

// ---------- self-test ----------

async function inProcess(mutate: (router: express.Router) => void): Promise<{ base: string; server: Server }> {
  const app = express();
  const server = createServer(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const router = createApiRouter(apiDeps(base));
  mutate(router);
  app.use("/api", router);
  return { base, server };
}

type Layer = { name?: string; handle?: { name?: string }; route?: { path: string; methods: Record<string, boolean>; stack: { handle: unknown }[] } };
const layers = (r: express.Router) => (r as unknown as { stack: Layer[] }).stack;

async function selfTest(base: string): Promise<number> {
  const db = getDb();
  const run = randomBytes(4).toString("hex");
  const cases: Case[] = [];
  const plant = (name: string, fail: string[]) => cases.push({ name, fail });
  const fake = (status: number, text = "", headers: IncomingHttpHeaders = {}): Res => ({ status, headers, body: Buffer.from(text), text, json: null });

  plant("status judge: 200 where 401 is wanted", judgeStatus("x", fake(200), 401));
  plant("cookie judge: no Secure, no SameSite", judgeCookie(`${SESSION_COOKIE}=${"a".repeat(43)}; Path=/; HttpOnly`));
  plant("cookie judge: logout cookie not cleared", judgeCookie(`${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict`, true));
  plant("marker judge: marker missing from a published page", judgeMarker("x", fake(200, "<p>other</p>"), "Check A", true));
  plant("marker judge: an unpublished item still answers 200", judgeMarker("x", fake(200, "<p>none</p>"), "Check A", false, true));
  plant("CSV judge: a formula cell left as is", judgeCsv(`\uFEFF"id","createdAt"\r\n"1","=HYPERLINK(1)"\r\n`, ["=HYPERLINK(1)"]));
  plant("CSV judge: the value deleted instead of neutralised (floor)", judgeCsv(`\uFEFF"id","createdAt"\r\n"1",""\r\n`, ["+SUM(1)"]));
  plant("SVG judge: script and handler kept", judgeSvg(`<svg onload="x()"><script>x()</script><rect/></svg>`));
  plant("SVG judge: everything stripped (floor)", judgeSvg(`<svg></svg>`));
  plant("audit judge: a write with no audit row", judgeAudit([...Array.from({ length: 60 }, () => ({ label: "w", rows: 1 })), { label: "silent write", rows: 0 }], 60));
  plant("one-hop judge: the target redirects again", judgeOneHop("x", fake(301, "", { location: "/a/" }), "/a/", fake(301)));
  plant("lockout judge: the 6th attempt is let in", judgeLockout([401, 401, 401, 401, 401, 204], 5, undefined));
  plant("refusal judge: publish allowed", judgeRefused("x", fake(200), 422, "nl.tagline"));
  const answer = (results: Json[]) => ({ status: 200, json: { results } });
  plant("bulk judge: an item without a result", judgeBulk("x", answer([{ id: "a", ok: true }]), ["a", "b"]));
  plant("bulk judge: a refused item reported as done", judgeBulk("x", answer([{ id: "a", ok: true }, { id: "b", ok: true }]), ["a", "b"], { b: "version_conflict" }));
  plant("bulk judge: one refusal stops the rest", judgeBulk("x", answer([{ id: "a", ok: false, error: { code: "not_found" } }, { id: "b", ok: false, error: { code: "not_found" } }]), ["a", "b"], { a: "not_found" }));
  plant("bulk judge: refused without naming the field", judgeBulk("x", answer([{ id: "a", ok: false, error: { code: "publish_rules_failed" } }]), ["a"], { a: "publish_rules_failed:consentRecordedAt" }));
  plant("item audit judge: one row for two items", judgeItemAudit("x", ["a"], ["a", "b"], [1, 3]));
  plant("item audit judge: content version not moved", judgeItemAudit("x", ["a", "b"], ["a", "b"], [3, 3]));

  // Router known-bads: each on its own in-process server with the real router changed in one place.
  const editorPw = genPassword();
  const servers: Server[] = [];
  const clean = new Cleanup();
  clean.add("self-test account", () => db.delete(schema.users).where(like(schema.users.email, accountPattern("api", run))));
  clean.add("in-process servers", async () => {
    for (const s of servers) await new Promise((r) => s.close(() => r(null)));
  });
  try {
    assertRunning("account");
    const [ed] = await db
      .insert(schema.users)
      .values({ email: accountEmail("api", run, "st"), name: "Check self-test", role: "editor", status: "active", passwordHash: await hashPassword(editorPw), passwordChangedAt: new Date() })
      .returning({ id: schema.users.id });
    const session = await createSession(db, ed!.id, { ipHash: null, userAgent: "check" });
    const cookie = sessionCookie(session.token).split(";")[0]!.split("=")[1]!;

    const planted = createApiRouter(apiDeps(base));
    planted.get("/admin/zz-unclassified", (_q, s) => void s.json({}));
    plant("classification judge: a route without an access level", judgeClassified(listRoutes(planted), 60));

    const strip = (r: express.Router) => {
      const l = layers(r).find((x) => x.route?.path === "/admin/audit");
      l?.route?.stack.shift();
    };
    const open = await inProcess(strip);
    servers.push(open.server);
    const anon = await call(open.base, "GET", "/api/admin/audit");
    plant("anonymous judge: an admin route without its guard", judgeSweep([{ route: "GET /admin/audit", status: anon.status }], 401, 1));
    const asEditor = await call(open.base, "GET", "/api/admin/audit", { cookie });
    plant("Editor judge: an Admin-only route without its guard", judgeSweep([{ route: "GET /admin/audit", status: asEditor.status }], 403, 1));

    const freeDelete = await inProcess((r) => layers(r).find((x) => x.route?.path === "/admin/labels/bulk/delete")?.route?.stack.shift());
    servers.push(freeDelete.server);
    const bulkDelete = await call(freeDelete.base, "POST", "/api/admin/labels/bulk/delete", { cookie, json: { items: [{ id: randomUUID(), version: 1 }] } });
    plant("Editor judge: bulk delete without its guard", judgeSweep([{ route: "POST /admin/labels/bulk/delete", status: bulkDelete.status }], 403, 1));

    const noCsrf = await inProcess((r) => {
      const st = layers(r);
      const i = st.findIndex((x) => x.handle?.name === "csrfCheck" || x.name === "csrfCheck");
      if (i >= 0) st.splice(i, 1);
    });
    servers.push(noCsrf.server);
    const forged = await call(noCsrf.base, "PUT", "/api/admin/profile", { csrf: false, cookie, body: Buffer.from(JSON.stringify({ name: "Forged" })), headers: { "content-type": "application/json", origin: "https://evil.example" } });
    plant("CSRF judge: the guard removed lets a foreign Origin write", judgeStatus("foreign Origin", forged, 403));
  } finally {
    await clean.run();
  }

  const DECLARED = 24;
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

async function main(): Promise<number> {
  loadRootEnv();
  const args = process.argv.slice(2);
  const base = (args.find((a) => /^https?:\/\//.test(a)) ?? "").replace(/\/$/, "");
  const li = args.indexOf("--server-log");
  const logFile = li >= 0 ? args[li + 1] : undefined;
  if (!base || (!logFile && !args.includes("--self-test"))) {
    console.error("usage: tsx src/check-admin-api.ts <base-url> --server-log <file> [--self-test]");
    return 2;
  }
  installStopHandlers();
  await sweepLeftovers();
  if (args.includes("--self-test")) return selfTest(base);
  const cases = await run(base, logFile!);
  const DECLARED = 54;
  const failed = cases.filter((c) => c.fail.length).length;
  if (cases.length !== DECLARED) {
    console.log(`RESULT FAIL | ${cases.length} cases ran, declared ${DECLARED}`);
    return 1;
  }
  console.log(failed ? `RESULT FAIL | ${failed} of ${cases.length} cases` : `RESULT PASS | ${cases.length} of ${cases.length} cases`);
  return failed ? 1 : 0;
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
