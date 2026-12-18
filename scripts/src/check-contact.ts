// Contact form check (batch B5): the form post against a running site, and the notification job in this process
// against the same database, with the log provider and a fake Resend server started and stopped here.
// Usage: tsx src/check-contact.ts <base-url> [--self-test] [--resend-fake <port>]
// Needs the server's APP_SECRET and DATABASE_URL. Rows it creates use check-<run>-*@example.com and are deleted at the end.
// --resend-fake <port>: the server runs with RESEND_API_KEY, MAIL_FROM, CONTACT_TO and RESEND_BASE_URL=http://127.0.0.1:<port>;
// this check starts the fake server on that port and follows one post end to end.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, request, type Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { appSecret, type ContactService, createContactService, ipHash, issueToken } from "@workspace/api-server";
import { fixedCopy, loadServices } from "@workspace/content";
import { closeDb, getDb, getPool, loadRootEnv, schema } from "@workspace/db";
import {
  cleanDisplayName,
  HOSTILE_NAMES,
  type MailConfig,
  mailFromEnv,
  type MailProvider,
  parseAddressList,
  replyToProblems,
  toRaw,
} from "@workspace/mail";
import { inArray, like } from "drizzle-orm";

const DOCS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs");
type Locale = "en" | "nl";
const CONTACT: Record<Locale, string> = { en: "/contact/", nl: "/nl/contact/" };
const THANKS: Record<Locale, string> = { en: "/thank-you/", nl: "/nl/bedankt/" };
const RAW_HEADERS = ["From", "To", "Reply-To", "Subject", "Date", "Message-ID", "MIME-Version", "Content-Type", "Content-Transfer-Encoding"];

// ---------- HTTP ----------

type Res = { status: number; headers: IncomingMessage["headers"]; body: string };

function http(base: string, method: string, p: string, opts: { body?: string; type?: string; xff?: string; accept?: string } = {}): Promise<Res> {
  const u = new URL(base + p);
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers["content-type"] = opts.type ?? "application/x-www-form-urlencoded";
  if (opts.xff) headers["x-forwarded-for"] = opts.xff;
  if (opts.accept) headers.accept = opts.accept;
  return new Promise((resolve, reject) => {
    const req = request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers, timeout: 20_000 }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString("utf8") }));
    });
    req.on("timeout", () => req.destroy(new Error(`timeout ${method} ${p}`)));
    req.on("error", reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

const form = (fields: Record<string, string | string[]>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) for (const x of Array.isArray(v) ? v : [v]) q.append(k, x);
  return q.toString();
};

const tokenOf = (html: string) => /<input type="hidden" name="token" value="([^"]*)"/.exec(html)?.[1] ?? "";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- expectations from the copy files ----------

type Msgs = Record<"heading" | "summary" | "nameMissing" | "emailMissing" | "emailInvalid" | "topic" | "tooLong" | "failed", string>;
function messages(locale: Locale): Msgs {
  const text = readFileSync(path.join(DOCS, "copy", locale, "contact.md"), "utf8");
  const section = text.slice(text.indexOf("## 3. Form messages"), text.indexOf("## 4."));
  const line = (label: string) => {
    const m = new RegExp(`^- \\[fixed\\] ${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\([^)]*\\): (.+)$`, "m").exec(section);
    if (!m) throw new Error(`copy line "${label}" not found in docs/copy/${locale}/contact.md`);
    return m[1]!.trim();
  };
  return {
    heading: line("Error summary heading, shown above the form after a failed submit"),
    summary: line("Error summary text"),
    nameMissing: line("Name missing"),
    emailMissing: line("Email missing"),
    emailInvalid: line("Email not valid"),
    topic: line("Option not chosen"),
    tooLong: line("Message too long").replace("{max}", new Intl.NumberFormat(locale === "nl" ? "nl-NL" : "en-GB").format(5000)),
    failed: line("Sending failed"),
  };
}

// ---------- judges (shared by the real run and the self-test) ----------

type Row = { email: string; locale: string; name: string; source_path: string; privacy_notice_version: string; ip_hash: string | null; email_status: string; email_attempts: number; email_last_error: string | null; emailed_at: Date | null; all: string };

export function judgeFormPage(r: Res, locale: Locale, selected: string | null): string[] {
  const f: string[] = [];
  if (r.status !== 200) f.push(`status ${r.status}`);
  const formTag = /<form [^>]*>/.exec(r.body)?.[0] ?? "";
  if (!formTag.includes(`action="${CONTACT[locale]}"`) || !formTag.includes('method="post"')) f.push("form does not post to its own language path");
  if (!/^v1\.[0-9]{13}\.[A-Za-z0-9_-]{43}$/.test(tokenOf(r.body))) f.push("no signed token field");
  const hp = /<div class="v2-hp" aria-hidden="true">(<input [^>]*>)<\/div>/.exec(r.body)?.[1] ?? "";
  if (!['name="website"', 'tabindex="-1"', 'value=""', 'type="text"'].every((a) => hp.toLowerCase().includes(a))) f.push("honeypot field missing or not hidden");
  const sel = /<option value="([^"]*)" selected=""/.exec(r.body)?.[1] ?? null;
  if (selected !== sel) f.push(`selected option ${JSON.stringify(sel)}, wanted ${JSON.stringify(selected)}`);
  return f;
}

export function judgeStored(r: Res, locale: Locale, rows: Row[], ip: string, secret: string): string[] {
  const f: string[] = [];
  if (r.status !== 303) f.push(`status ${r.status}, wanted 303`);
  if (r.headers.location !== THANKS[locale]) f.push(`location ${JSON.stringify(r.headers.location)}, wanted ${THANKS[locale]}`);
  if (rows.length !== 1) f.push(`${rows.length} rows stored, wanted exactly 1`);
  const row = rows[0];
  if (row) {
    if (row.locale !== locale) f.push(`row locale ${row.locale}`);
    if (row.source_path !== CONTACT[locale]) f.push(`row source_path ${row.source_path}`);
    if (!/^copy-[0-9a-f]{12}$/.test(row.privacy_notice_version)) f.push(`privacy_notice_version ${row.privacy_notice_version}`);
    if (row.ip_hash !== ipHash(secret, ip)) f.push("ip_hash is not HMAC(APP_SECRET, client address)");
    if (row.all.includes(ip)) f.push("the raw client address is stored");
  }
  return f;
}

export function judgeRefused(r: Res, status: number, rows: Row[], m: Msgs, want: { errors?: string[]; failed?: boolean; kept?: string[]; invalid?: string[] }): string[] {
  const f: string[] = [];
  if (r.status !== status) f.push(`status ${r.status}, wanted ${status}`);
  if (rows.length) f.push(`${rows.length} rows stored, wanted none`);
  const b = r.body;
  if (want.errors?.length) {
    if (!b.includes(esc(m.heading)) || !b.includes(esc(m.summary))) f.push("error summary heading or text missing");
    if (!/<div class="v2-alert" id="f-alert" tabindex="-1" autofocus=""/.test(b)) f.push("error summary is not focused on load");
    for (const e of want.errors) if (!b.includes(esc(e))) f.push(`message missing: ${e}`);
  }
  for (const field of want.invalid ?? []) {
    const tag = new RegExp(`<(?:input|select|textarea)[^>]*id="f-${field}"[^>]*>`).exec(b)?.[0] ?? "";
    if (!tag.includes('aria-invalid="true"')) f.push(`f-${field} has no aria-invalid`);
    if (!new RegExp(`aria-describedby="[^"]*f-${field}-error`).test(tag)) f.push(`f-${field} not described by its error`);
    if (!b.includes(`href="#f-${field}"`)) f.push(`summary does not link to f-${field}`);
    if (!b.includes(`id="f-${field}-error"`)) f.push(`no error line under f-${field}`);
  }
  if (want.failed && !b.includes(esc(m.failed).split("info@")[0]!)) f.push("sending failed line missing");
  for (const k of want.kept ?? []) if (!b.includes(esc(k))) f.push(`entered value not kept: ${k.slice(0, 40)}`);
  return f;
}

export function judgeSilent(r: Res, locale: Locale, rows: Row[]): string[] {
  const f: string[] = [];
  if (r.status !== 303 || r.headers.location !== THANKS[locale]) f.push(`answered ${r.status} to ${r.headers.location}, wanted 303 to ${THANKS[locale]}`);
  if (rows.length) f.push(`${rows.length} rows stored, wanted none`);
  return f;
}

export function judgeRate(statuses: number[], retryAfter: string | undefined, limit: number): string[] {
  const f: string[] = [];
  const firstRefused = statuses.indexOf(429);
  if (firstRefused !== limit) f.push(`first 429 at post ${firstRefused + 1}, wanted post ${limit + 1} (statuses ${statuses.join(",")})`);
  if (statuses.slice(0, limit).some((s) => s !== 303)) f.push("a post under the limit was refused");
  const ra = Number(retryAfter);
  if (!(ra >= 1 && ra <= 600)) f.push(`Retry-After ${retryAfter}`);
  return f;
}

export function judgeMail(row: Row | undefined, want: { status: string; attempts: number; code?: string | null }, secrets: string[]): string[] {
  const f: string[] = [];
  if (!row) return ["row not found"];
  if (row.email_status !== want.status) f.push(`email_status ${row.email_status}, wanted ${want.status}`);
  if (row.email_attempts !== want.attempts) f.push(`email_attempts ${row.email_attempts}, wanted ${want.attempts}`);
  if (want.code !== undefined && row.email_last_error !== want.code) f.push(`email_last_error ${JSON.stringify(row.email_last_error)}, wanted ${JSON.stringify(want.code)}`);
  if (row.email_last_error && !/^[a-z0-9-]{1,40}$/.test(row.email_last_error)) f.push("email_last_error is not a short code");
  if (want.status === "sent" && !row.emailed_at) f.push("emailed_at not set");
  for (const s of secrets) if (row.all.includes(s)) f.push(`row holds ${s.slice(0, 12)}...`);
  return f;
}

// ---------- database ----------

async function rowsFor(emails: string[]): Promise<Row[]> {
  if (!emails.length) return [];
  const r = await getPool().query("select *, row_to_json(c)::text as all from contact_submissions c where email = any($1) order by created_at", [emails]);
  return r.rows as Row[];
}

async function waitFor(emails: string[], status: string, ms = 10_000): Promise<Row[]> {
  const end = Date.now() + ms;
  for (;;) {
    const rows = await rowsFor(emails);
    if ((rows.length && rows.every((r) => r.email_status === status)) || Date.now() > end) return rows;
    await sleep(250);
  }
}

// ---------- fake Resend server ----------

type FakeMode = { status: number; body: string };
type FakeRequest = { method: string; url: string; auth: string; body: string };
async function startFake(port: number): Promise<{ server: Server; port: number; mode: FakeMode; seen: FakeRequest[]; stop: () => Promise<void> }> {
  const mode: FakeMode = { status: 200, body: "" };
  const seen: FakeRequest[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      seen.push({ method: req.method ?? "", url: req.url ?? "", auth: String(req.headers.authorization ?? ""), body: Buffer.concat(chunks).toString("utf8") });
      const body = mode.body || JSON.stringify({ id: `fake-${randomBytes(8).toString("hex")}` });
      res.writeHead(mode.status, { "content-type": "application/json" }).end(body);
    });
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const addr = server.address();
  return { server, port: typeof addr === "object" && addr ? addr.port : port, mode, seen, stop: () => new Promise((r) => server.close(() => r())) };
}

// ---------- in-process service ----------

function memoryLogger() {
  const lines: string[] = [];
  const at = (level: string) => (obj: object, msg: string) => void lines.push(JSON.stringify({ level, ...obj, msg }));
  return { lines, logger: { info: at("info"), warn: at("warn"), debug: at("debug"), error: at("error") } };
}

function service(secret: string, mail: MailConfig, logger: ReturnType<typeof memoryLogger>["logger"]): ContactService {
  const db = getDb();
  return createContactService({
    db,
    pool: getPool(),
    secret,
    mail,
    logger,
    topics: async (locale) => (await loadServices({ db, locale })).map((s) => s.key),
    topicLabel: async (key) => (await loadServices({ db, locale: "en" })).find((s) => s.key === key)?.formLabel ?? fixedCopy("en", "contact")["2.field-4-option-8"]?.text ?? key,
    privacyVersion: () => "copy-000000000000",
  });
}

// Rows for the job cases are dated a day ahead, so the running server's own sweep never picks them up.
async function insertJobRow(email: string, name: string): Promise<string> {
  const [row] = await getDb()
    .insert(schema.contactSubmissions)
    .values({ locale: "en", name, email, topic: "other", message: "JOB-BODY-TEXT", sourcePath: "/contact/", privacyNoticeVersion: "copy-000000000000", createdAt: new Date(Date.now() + 86_400_000) })
    .returning({ id: schema.contactSubmissions.id });
  return row!.id;
}

async function rowById(id: string): Promise<Row | undefined> {
  const r = await getPool().query("select *, row_to_json(c)::text as all from contact_submissions c where id = $1", [id]);
  return r.rows[0] as Row | undefined;
}

// A stored row as the job reads it, for messages built without the database.
const SAMPLE_ROW: typeof schema.contactSubmissions.$inferSelect = {
  id: "00000000-0000-4000-8000-000000000000",
  createdAt: new Date("2026-12-18T09:00:00Z"),
  locale: "en",
  name: "Sample",
  email: "visitor@example.com",
  company: null,
  topic: "other",
  message: "Sample message",
  sourcePath: "/contact/",
  privacyNoticeVersion: "copy-000000000000",
  ipHash: null,
  userAgent: null,
  status: "new",
  emailStatus: "pending",
  emailAttempts: 0,
  emailLastError: null,
  emailedAt: null,
};

// ---------- runner ----------

type Case = { name: string; fail: string[] };

async function run(base: string, secret: string, fakePort: number | null): Promise<Case[]> {
  // With --resend-fake the server sends through this fake for the whole run.
  const fake = fakePort ? await startFake(fakePort) : null;
  try {
    return await runCases(base, secret, fake);
  } finally {
    await fake?.stop();
  }
}

type Fake = Awaited<ReturnType<typeof startFake>>;

async function runCases(base: string, secret: string, fake: Fake | null): Promise<Case[]> {
  const out: Case[] = [];
  const add = (name: string, fail: string[]) => {
    out.push({ name, fail });
    console.log(`${fail.length ? "FAIL" : "ok  "} | ${name}${fail.length ? ` | ${fail.join("; ")}` : ""}`);
  };
  const runId = randomBytes(4).toString("hex");
  let n = 0;
  const email = () => `check-${runId}-${++n}@example.com`;
  const ip = () => `2001:db8:${runId.slice(0, 4)}:${runId.slice(4)}::${(++n).toString(16)}`;
  const m = { en: messages("en"), nl: messages("nl") };
  const usedIps: string[] = [];
  const newIp = () => {
    const v = ip();
    usedIps.push(v);
    return v;
  };

  // Form pages and ?service= preselection.
  const pages = { en: await http(base, "GET", "/contact/"), nl: await http(base, "GET", "/nl/contact/") };
  add("EN form page: posts to /contact/, signed token, hidden honeypot, no option selected", judgeFormPage(pages.en, "en", null));
  add("NL form page: posts to /nl/contact/, signed token, hidden honeypot", judgeFormPage(pages.nl, "nl", null));
  add("?service=brand-strategy preselects the option (EN)", judgeFormPage(await http(base, "GET", "/contact/?service=brand-strategy"), "en", "brand-strategy"));
  add("?service=performance-marketing preselects the option (NL)", judgeFormPage(await http(base, "GET", "/nl/contact/?service=performance-marketing"), "nl", "performance-marketing"));
  add("?service=unknown selects nothing", judgeFormPage(await http(base, "GET", "/contact/?service=unknown"), "en", null));
  const tok = { en: tokenOf(pages.en.body), nl: tokenOf(pages.nl.body) };
  await sleep(3200);

  const valid = (locale: Locale, extra: Record<string, string> = {}) => ({ name: "Check Visitor", email: email(), company: "Check BV", topic: "brand-strategy", message: "Check message\nline two", website: "", token: tok[locale], ...extra });

  // Valid posts in both languages.
  const stored: string[] = [];
  for (const locale of ["en", "nl"] as const) {
    const f = valid(locale);
    const addr = newIp();
    const r = await http(base, "POST", CONTACT[locale], { body: form(f), xff: addr });
    const rows = await rowsFor([f.email]);
    const target = await http(base, "GET", THANKS[locale]);
    const fail = judgeStored(r, locale, rows, addr, secret);
    if (target.status !== 200) fail.push(`thank-you page answered ${target.status}`);
    add(`valid post (${locale.toUpperCase()}) stores one row and answers 303 to ${THANKS[locale]}`, fail);
    stored.push(f.email);
  }
  const sent = await waitFor(stored, "sent");
  add("mail job reaches sent with the server's provider (both rows, one attempt each)", sent.length === 2 ? sent.flatMap((r) => judgeMail(r, { status: "sent", attempts: 1, code: null }, [])) : [`${sent.length} rows found`]);

  // Refused posts: nothing stored, values kept.
  {
    const f = { ...valid("en"), name: "   ", email: "", topic: "", company: "Kept Company <&>", message: "Kept message & more" };
    const r = await http(base, "POST", "/contact/", { body: form(f), xff: newIp() });
    add("missing name, email and option (EN): 422, errors linked to fields, values kept, no row", judgeRefused(r, 422, await rowsFor([f.email]), m.en, { errors: [m.en.nameMissing, m.en.emailMissing, m.en.topic], invalid: ["name", "email", "topic"], kept: [f.company, f.message] }));
  }
  {
    const bad = `not-an-address-${runId}`;
    const f = { ...valid("nl"), email: bad, message: "x".repeat(5001) };
    const r = await http(base, "POST", "/nl/contact/", { body: form(f), xff: newIp() });
    add("invalid email and a 5001 character message (NL): 422, Dutch messages, values kept, no row", judgeRefused(r, 422, await rowsFor([bad]), m.nl, { errors: [m.nl.emailInvalid, m.nl.tooLong], invalid: ["email", "message"], kept: [bad, "Check Visitor"] }));
  }
  {
    const f = valid("en", { topic: "not-a-service" });
    const r = await http(base, "POST", "/contact/", { body: form(f), xff: newIp() });
    add("unknown option value: 422 with the option message, no row", judgeRefused(r, 422, await rowsFor([f.email]), m.en, { errors: [m.en.topic], invalid: ["topic"], kept: [f.email] }));
  }
  const tokenCases: [string, Locale, string][] = [
    ["missing token", "en", ""],
    ["forged token (signature changed)", "en", tok.en.slice(0, -2) + (tok.en.endsWith("AA") ? "BB" : "AA")],
    ["token of the other language", "nl", tok.en],
    ["expired token (25 hours old)", "en", issueToken(secret, "en", Date.now() - 25 * 3600_000)],
    ["token signed with another secret", "en", issueToken("x".repeat(64), "en", Date.now() - 10_000)],
  ];
  for (const [label, locale, token] of tokenCases) {
    const f = valid(locale, { token });
    const r = await http(base, "POST", CONTACT[locale], { body: form(f), xff: newIp() });
    add(`${label}: 400, sending failed line, values kept, no row`, judgeRefused(r, 400, await rowsFor([f.email]), m[locale], { failed: true, kept: [f.email, f.company] }));
  }
  {
    const fresh = tokenOf((await http(base, "GET", "/contact/")).body);
    const f = valid("en", { token: fresh });
    const r = await http(base, "POST", "/contact/", { body: form(f), xff: newIp() });
    add("sent within 3 seconds of the token: 400, values kept, no row (never a fake success)", judgeRefused(r, 400, await rowsFor([f.email]), m.en, { failed: true, kept: [f.email] }));
  }
  for (const [label, website] of [["honeypot filled", "https://spam.example"], ["honeypot of spaces and text", "  x  "]] as const) {
    const f = valid("en", { website });
    const r = await http(base, "POST", "/contact/", { body: form(f), xff: newIp() });
    add(`${label}: 303 to /thank-you/ like a success, no row`, judgeSilent(r, "en", await rowsFor([f.email])));
  }
  {
    const f = { ...valid("nl"), website: "x", name: "" };
    const r = await http(base, "POST", "/nl/contact/", { body: form(f), xff: newIp() });
    add("honeypot is checked before validation (NL, empty name): 303 to /nl/bedankt/, no row", judgeSilent(r, "nl", await rowsFor([f.email])));
  }
  {
    const f = valid("en");
    const r = await http(base, "POST", "/contact/", { body: form({ ...f, name: [f.name, "Second"] }), xff: newIp() });
    add("repeated field: 400, no row", judgeRefused(r, 400, await rowsFor([f.email]), m.en, { failed: true }));
    const g = valid("en");
    const r2 = await http(base, "POST", "/contact/", { body: form({ ...g, extra: "1" }), xff: newIp() });
    add("unknown field: 400, no row", judgeRefused(r2, 400, await rowsFor([g.email]), m.en, { failed: true }));
    const h = valid("en");
    const r3 = await http(base, "POST", "/contact/", { body: JSON.stringify(h), type: "application/json", xff: newIp() });
    add("JSON body: 415, no row", judgeRefused(r3, 415, await rowsFor([h.email]), m.en, { failed: true }));
  }

  // JSON callers (the script enhanced form).
  {
    const f = valid("nl");
    const r = await http(base, "POST", "/nl/contact/", { body: form(f), xff: newIp(), accept: "application/json" });
    const j = JSON.parse(r.body || "{}") as { ok?: boolean; redirect?: string };
    const fail = r.status === 200 && j.ok === true && j.redirect === "/nl/bedankt/" ? [] : [`answered ${r.status} ${r.body.slice(0, 80)}`];
    if ((await rowsFor([f.email])).length !== 1) fail.push("row not stored");
    stored.push(f.email);
    add("JSON caller, valid (NL): 200 {ok, redirect: /nl/bedankt/}, one row", fail);
    const g = valid("en", { email: "" });
    const r2 = await http(base, "POST", "/contact/", { body: form(g), xff: newIp(), accept: "application/json" });
    const j2 = JSON.parse(r2.body || "{}") as { error?: { code?: string; fields?: Record<string, string> }; token?: string };
    add("JSON caller, invalid: 422 validation_failed with field codes and a token", r2.status === 422 && j2.error?.code === "validation_failed" && j2.error.fields?.email === "missing" && tokenOf(`<input type="hidden" name="token" value="${j2.token}"`) ? [] : [`answered ${r2.status} ${r2.body.slice(0, 120)}`]);
  }

  // Rate limit: 5 per IP in 10 minutes, the 6th refused; the first X-Forwarded-For entry never counts.
  {
    const addr = newIp();
    const statuses: number[] = [];
    const emails: string[] = [];
    let retry: string | undefined;
    for (let i = 0; i < 6; i++) {
      const f = valid("en");
      emails.push(f.email);
      const r = await http(base, "POST", "/contact/", { body: form(f), xff: `198.51.100.${i + 1}, ${addr}` });
      statuses.push(r.status);
      if (r.status === 429) retry = String(r.headers["retry-after"]);
      if (i === 5) {
        const refused = judgeRefused(r, 429, (await rowsFor([f.email])), m.en, { failed: true, kept: [f.email] });
        add("6th post from one address: 429, sending failed line, values kept, no row", refused);
      }
    }
    add("rate limit trips at the 6th post in 10 minutes, with Retry-After (first XFF entry varied)", judgeRate(statuses, retry, 5));
    const rows = await rowsFor(emails);
    add("rate limit: exactly 5 rows stored for 6 posts", rows.length === 5 ? [] : [`${rows.length} rows`]);
    const other = valid("en");
    const r = await http(base, "POST", "/contact/", { body: form(other), xff: newIp() });
    add("another address is not limited", judgeStored(r, "en", await rowsFor([other.email]), usedIps[usedIps.length - 1]!, secret));
    const keys = await getPool().query<{ key: string; count: number }>("select key, count from rate_limits where key = $1", [`contact:ip:${ipHash(secret, addr)}`]);
    add("rate_limits row keyed on the IP hash, count 6, no raw address in any key", keys.rows[0]?.count === 6 && !(await getPool().query("select 1 from rate_limits where key like '%2001:db8%' or key like '%198.51.100%'")).rowCount ? [] : [`row ${JSON.stringify(keys.rows[0])}`]);
    stored.push(...emails, other.email);
  }

  // Hostile display names through the full path: the stored name builds a single safe Reply-To.
  {
    const quiet = memoryLogger();
    const svc = service(secret, mailFromEnv({}, quiet.logger), quiet.logger);
    const names = HOSTILE_NAMES.filter((x) => [...cleanDisplayName(x)].length <= 120 && x.trim());
    const rawTok = tokenOf((await http(base, "GET", "/contact/")).body);
    await sleep(3200);
    const fail: string[] = [];
    for (const name of names.slice(0, 5)) {
      const f = { ...valid("en"), name, token: rawTok };
      const r = await http(base, "POST", "/contact/", { body: form(f), xff: newIp() });
      const [row] = await rowsFor([f.email]);
      stored.push(f.email);
      if (r.status !== 303 || !row) {
        fail.push(`${JSON.stringify(name.slice(0, 20))}: answered ${r.status}`);
        continue;
      }
      const full = (await getDb().select().from(schema.contactSubmissions).where(inArray(schema.contactSubmissions.email, [f.email])))[0]!;
      const raw = toRaw(await svc.buildMessage(full));
      const p = replyToProblems(raw, { name: cleanDisplayName(row.name), address: f.email }, RAW_HEADERS);
      if (p.length) fail.push(`${JSON.stringify(name.slice(0, 20))}: ${p.join(", ")}`);
    }
    add(`hostile names posted through the form (5): one Reply-To header, one mailbox, name kept`, fail);
    const all: string[] = [];
    for (const name of HOSTILE_NAMES) {
      const msg = await svc.buildMessage({ ...SAMPLE_ROW, name, email: "visitor@example.com" });
      const p = replyToProblems(toRaw(msg), { name: cleanDisplayName(name), address: "visitor@example.com" }, RAW_HEADERS);
      if (p.length) all.push(`${JSON.stringify(name.slice(0, 20))}: ${p.join(", ")}`);
    }
    add(`hostile names in the raw message the adapter builds (${HOSTILE_NAMES.length}): no header injection`, all);
  }

  // Notification job in this process, against the same database.
  await jobCases(secret, runId, add);

  if (fake) await endToEndResend(base, fake, valid, add);

  // Every row this run created goes; the floor proves the run stored what it claims.
  const created = await getPool().query("select count(*)::int as n from contact_submissions where email like $1", [`check-${runId}-%`]);
  add(`floor: rows created by this run (${created.rows[0].n}) are at least the stored posts (${stored.length})`, created.rows[0].n >= stored.length ? [] : ["fewer rows than stored posts"]);
  await getDb().delete(schema.contactSubmissions).where(like(schema.contactSubmissions.email, `check-${runId}-%`));
  await getPool().query("delete from rate_limits where key = any($1)", [usedIps.map((a) => `contact:ip:${ipHash(secret, a)}`)]);
  return out;
}

// The job cases set the admin recipients list themselves and put the stored value back afterwards.
async function jobCases(secret: string, runId: string, add: (name: string, fail: string[]) => void) {
  const pool = getPool();
  const stored = await pool.query("select contact_recipients from site_settings where id = 1");
  if (stored.rowCount !== 1) {
    add("precondition: a site settings row exists", ["no site settings row"]);
    return;
  }
  try {
    await setRecipients([]);
    await jobCasesWith(secret, runId, add);
  } finally {
    await setRecipients(stored.rows[0].contact_recipients as string[]);
  }
}

async function setRecipients(list: string[]) {
  const r = await getPool().query("update site_settings set contact_recipients = $1::jsonb where id = 1", [JSON.stringify(list)]);
  if (r.rowCount !== 1) throw new Error("site settings row not updated");
}

async function jobCasesWith(secret: string, runId: string, add: (name: string, fail: string[]) => void) {
  const pool = getPool();
  // The sweep reads every due row: refuse to run when rows outside this check are due, so none of them is sent here.
  const foreign = await pool.query("select count(*)::int as n from contact_submissions where email_status in ('pending','failed') and email_attempts < 5 and email not like $1", [`check-${runId}-%`]);
  const n = foreign.rows[0].n as number;
  add("precondition: no other notification is waiting (the sweep cases touch only this run's rows)", n === 0 ? [] : [`${n} other rows are pending`]);
  if (n) return;

  const key = `re_fake_${runId}_KEY`;
  const marker = `FAKE-BODY-${runId}`;
  let k = 0;
  const mail = () => `check-${runId}-job${++k}@example.com`;

  // Log provider.
  {
    const log = memoryLogger();
    const svc = service(secret, mailFromEnv({ CONTACT_TO: "office@example.com" }, log.logger), log.logger);
    const id = await insertJobRow(mail(), "Job Visitor");
    const result = await svc.deliver(id);
    const row = await rowById(id);
    const fail = judgeMail(row, { status: "sent", attempts: 1, code: null }, []);
    if (result !== "sent") fail.push(`deliver returned ${result}`);
    const info = log.lines.filter((l) => l.includes('"level":"info"')).join("\n");
    if (info.includes("JOB-BODY-TEXT") || info.includes("Job Visitor")) fail.push("info log holds visitor data");
    if (!info.includes("office@example.com")) fail.push("info log has no recipient");
    if (info.includes(`check-${runId}-job`)) fail.push("info log holds the visitor address");
    add("log provider: job reaches sent; info log has recipient, subject and id, no visitor data", fail);
  }

  const fake = await startFake(0);
  try {
    const env = { RESEND_API_KEY: key, MAIL_FROM: "no-reply@example.com", CONTACT_TO: "office@example.com", RESEND_BASE_URL: `http://127.0.0.1:${fake.port}` };
    const log = memoryLogger();
    const svc = service(secret, mailFromEnv(env, log.logger), log.logger);

    // Success through the fake server.
    {
      const name = 'Eve "x" <a@example.org>, Bcc: b@example.org';
      const id = await insertJobRow(mail(), name);
      const before = fake.seen.length;
      const result = await svc.deliver(id);
      const row = await rowById(id);
      const fail = judgeMail(row, { status: "sent", attempts: 1, code: null }, [key]);
      if (result !== "sent") fail.push(`deliver returned ${result}`);
      const req = fake.seen[before];
      if (fake.seen.length - before !== 1 || !req) fail.push(`${fake.seen.length - before} requests to the fake server`);
      else {
        if (req.method !== "POST" || req.url !== "/emails") fail.push(`request ${req.method} ${req.url}`);
        if (req.auth !== `Bearer ${key}`) fail.push("no bearer key");
        const p = JSON.parse(req.body) as { reply_to?: string; to?: string[] };
        const list = parseAddressList(String(p.reply_to ?? ""));
        if (list.boxes.length !== 1 || list.boxes[0]!.address !== row?.email || list.boxes[0]!.name !== cleanDisplayName(name) || list.problems.length) fail.push(`reply_to ${JSON.stringify(p.reply_to)}`);
        if (JSON.stringify(p.to) !== '["office@example.com"]') fail.push(`to ${JSON.stringify(p.to)}`);
      }
      add("fake Resend server: job reaches sent from the returned id; one POST /emails, bearer key, one Reply-To mailbox", fail);
    }

    // 200 without an id is not a sent message.
    {
      fake.mode.status = 200;
      fake.mode.body = JSON.stringify({ message: marker });
      const id = await insertJobRow(mail(), "No Id");
      await svc.deliver(id);
      add("fake Resend 200 without an id: not sent (resend-200-rejected), no reply body stored", judgeMail(await rowById(id), { status: "pending", attempts: 1, code: "resend-200-rejected" }, [marker, key]));
    }

    // Provider failure: retries with backoff, then failed with a code.
    {
      fake.mode.status = 500;
      fake.mode.body = JSON.stringify({ error: marker });
      const id = await insertJobRow(mail(), "Failing Visitor");
      const created = (await rowById(id)) as unknown as { created_at: Date };
      const t0 = new Date(created.created_at);
      const before = fake.seen.length;
      const first = await svc.deliver(id);
      const fail = judgeMail(await rowById(id), { status: "pending", attempts: 1, code: "resend-500" }, [marker, key]);
      if (first !== "retry") fail.push(`first attempt returned ${first}`);
      // Not due before the backoff ends; due after it.
      const early = await svc.sweep(new Date(t0.getTime() + 60_000));
      if (early.retry + early.failed + early.sent) fail.push("sweep retried before the 2 minute backoff");
      const steps = [2, 10, 30, 120].map((mins) => new Date(t0.getTime() + mins * 60_000 + 1000));
      for (const at of steps) await svc.sweep(at);
      const extra = await svc.sweep(new Date(t0.getTime() + 24 * 3600_000));
      if (extra.retry + extra.failed + extra.sent) fail.push("a sixth attempt was made");
      const mine = fake.seen.slice(before).filter((q) => q.body.includes(id)).length;
      if (mine !== 5) fail.push(`${mine} requests for this row to the fake server, wanted 5`);
      fail.push(...judgeMail(await rowById(id), { status: "failed", attempts: 5, code: "resend-500" }, [marker, key]));
      const logText = log.lines.join("\n");
      if (logText.includes(marker) || logText.includes(key)) fail.push("the log holds the reply body or the key");
      add("fake Resend 500: retried on the backoff steps (2, 10, 30, 120 min), then failed after 5 attempts with resend-500; no body or key stored or logged", fail);
    }

    // Recipient order: the admin settings list first, CONTACT_TO (office@) only when the list is empty (first fake case).
    // Runs after the sweep cases, so its pending row is never swept here.
    {
      fake.mode.status = 200;
      fake.mode.body = "";
      const team = ["team@example.com", "lead@example.com"];
      const sentTo = async (svcUsed: ContactService) => {
        const id = await insertJobRow(mail(), "Order Visitor");
        const before = fake.seen.length;
        const result = await svcUsed.deliver(id);
        const req = fake.seen[before];
        return { id, result, to: req ? (JSON.parse(req.body) as { to?: string[] }).to : undefined, requests: fake.seen.length - before };
      };
      const fail: string[] = [];
      await setRecipients(team);
      const a = await sentTo(svc);
      if (a.result !== "sent" || JSON.stringify(a.to) !== JSON.stringify(team)) fail.push(`settings and CONTACT_TO both set: ${a.result}, to ${JSON.stringify(a.to)}`);
      const noEnvTo = service(secret, mailFromEnv({ ...env, CONTACT_TO: "" }, log.logger), log.logger);
      const b = await sentTo(noEnvTo);
      if (b.result !== "sent" || JSON.stringify(b.to) !== JSON.stringify(team)) fail.push(`settings set, CONTACT_TO empty: ${b.result}, to ${JSON.stringify(b.to)}`);
      await setRecipients([]);
      const c = await sentTo(noEnvTo);
      fail.push(...judgeMail(await rowById(c.id), { status: "pending", attempts: 1, code: "no-recipient" }, [key]));
      if (c.requests !== 0) fail.push(`both empty: ${c.requests} requests to the fake server`);
      add("recipients: the settings list wins over CONTACT_TO and works without it; both empty sends nothing (no-recipient)", fail);
    }
  } finally {
    await fake.stop();
  }
}

async function endToEndResend(base: string, fake: Fake, valid: (l: Locale) => Record<string, string> & { email: string }, add: (name: string, fail: string[]) => void) {
  {
    const f = valid("en");
    const r = await http(base, "POST", "/contact/", { body: form(f), xff: `2001:db8:ffff::${randomBytes(2).toString("hex")}` });
    const rows = await waitFor([f.email], "sent");
    const fail = r.status === 303 ? [] : [`answered ${r.status}`];
    fail.push(...judgeMail(rows[0], { status: "sent", attempts: 1, code: null }, []));
    const mine = fake.seen.filter((q) => q.body.includes(f.email));
    if (mine.length !== 1) fail.push(`${mine.length} requests for this post to the fake server`);
    else if (!mine[0]!.auth.startsWith("Bearer ")) fail.push("no bearer key");
    add(`end to end with the fake Resend server on port ${fake.port}: 303, one request, then sent`, fail);
    fake.mode.status = 503;
    const g = valid("en");
    await http(base, "POST", "/contact/", { body: form(g), xff: `2001:db8:fffe::${randomBytes(2).toString("hex")}` });
    await sleep(1500);
    add("end to end, provider down: row stays pending with resend-503 after the first attempt", judgeMail((await rowsFor([g.email]))[0], { status: "pending", attempts: 1, code: "resend-503" }, []));
    fake.mode.status = 200;
  }
}

// ---------- self-test: every judge and the planted implementations must fail on known-bad input ----------

async function selfTest(secret: string): Promise<number> {
  const m = messages("en");
  const okRow: Row = { email: "a@example.com", locale: "en", name: "A", source_path: "/contact/", privacy_notice_version: "copy-0123456789ab", ip_hash: ipHash(secret, "2001:db8::1"), email_status: "sent", email_attempts: 1, email_last_error: null, emailed_at: new Date(), all: "{}" };
  const res = (status: number, body = "", location?: string): Res => ({ status, body, headers: location ? { location } : {} });
  const goodRefused = `<div class="v2-alert" id="f-alert" tabindex="-1" autofocus="">${esc(m.heading)} ${esc(m.summary)} ${esc(m.nameMissing)} <a href="#f-name"></a><input id="f-name" aria-invalid="true" aria-describedby="f-name-error"/><p id="f-name-error"></p> kept@example.com`;
  const cases: [string, string[]][] = [];
  const plant = (name: string, fail: string[]) => cases.push([name, fail]);

  plant("form page without a token", judgeFormPage(res(200, '<form method="post" action="/contact/"><div class="v2-hp" aria-hidden="true"><input type="text" name="website" tabindex="-1" autoComplete="off" value=""/></div>'), "en", null));
  plant("form page with a visible honeypot", judgeFormPage(res(200, `<form method="post" action="/contact/"><input type="hidden" name="token" value="v1.1797584313090.${"a".repeat(43)}"/><input type="text" name="website"/>`), "en", null));
  plant("valid post answered 200", judgeStored(res(200), "en", [okRow], "2001:db8::1", secret));
  plant("valid NL post sent to the English thank-you page", judgeStored(res(303, "", "/thank-you/"), "nl", [{ ...okRow, locale: "nl", source_path: "/nl/contact/" }], "2001:db8::1", secret));
  plant("valid post stored twice", judgeStored(res(303, "", "/thank-you/"), "en", [okRow, okRow], "2001:db8::1", secret));
  plant("raw client address stored", judgeStored(res(303, "", "/thank-you/"), "en", [{ ...okRow, all: '{"ip":"2001:db8::1"}' }], "2001:db8::1", secret));
  plant("invalid post stored a row", judgeRefused(res(422, goodRefused), 422, [okRow], m, { errors: [m.nameMissing], invalid: ["name"], kept: ["kept@example.com"] }));
  plant("invalid post lost the entered values", judgeRefused(res(422, goodRefused.replace("kept@example.com", "")), 422, [], m, { errors: [m.nameMissing], invalid: ["name"], kept: ["kept@example.com"] }));
  plant("invalid field without aria-invalid", judgeRefused(res(422, goodRefused.replace(' aria-invalid="true"', "")), 422, [], m, { errors: [m.nameMissing], invalid: ["name"] }));
  plant("invalid post answered 200", judgeRefused(res(200, goodRefused), 422, [], m, { errors: [m.nameMissing], invalid: ["name"] }));
  plant("bad token accepted (303)", judgeRefused(res(303, ""), 400, [], m, { failed: true }));
  plant("honeypot stored a row", judgeSilent(res(303, "", "/thank-you/"), "en", [okRow]));
  plant("honeypot answered with an error page", judgeSilent(res(422, ""), "en", []));
  plant("rate limit never trips", judgeRate([303, 303, 303, 303, 303, 303], undefined, 5));
  plant("rate limit trips one post early", judgeRate([303, 303, 303, 303, 429, 429], "600", 5));
  plant("mail row left pending", judgeMail({ ...okRow, email_status: "pending", emailed_at: null }, { status: "sent", attempts: 1, code: null }, []));
  plant("provider reply body stored", judgeMail({ ...okRow, email_status: "failed", email_attempts: 5, email_last_error: "resend-500", all: '{"x":"FAKE-BODY-1"}' }, { status: "failed", attempts: 5, code: "resend-500" }, ["FAKE-BODY-1"]));
  plant("error column holds a reply body", judgeMail({ ...okRow, email_status: "failed", email_attempts: 5, email_last_error: '{"error":"x"}' }, { status: "failed", attempts: 5 }, []));

  // Planted implementations, judged by the same rules as the real run.
  const naive = HOSTILE_NAMES.filter((name) => {
    const raw = toRaw({ from: { address: "no-reply@example.com" }, to: ["office@example.com"], replyTo: { address: "visitor@example.com" }, subject: "S", text: "t", messageId: "<i@example.com>", date: new Date() });
    return replyToProblems(raw.replace(/^Reply-To: .*$/m, `Reply-To: ${name} <visitor@example.com>`), { name: cleanDisplayName(name), address: "visitor@example.com" }, RAW_HEADERS).length > 0;
  });
  plant(`naive Reply-To (name pasted in): every hostile name caught (${naive.length} of ${HOSTILE_NAMES.length})`, naive.length === HOSTILE_NAMES.length ? ["caught"] : []);

  const fake = await startFake(0);
  try {
    const runId = `st${randomBytes(3).toString("hex")}`;
    const quiet = memoryLogger();
    // A provider on the old rule: any 2xx counts as sent.
    const anyTwoXx: MailProvider = { name: "resend", send: async () => ({ ok: true, id: "planted" }) };
    // A provider that keeps the reply body as its error code.
    const keepsBody: MailProvider = {
      name: "resend",
      send: async () => {
        const r = await fetch(`http://127.0.0.1:${fake.port}/emails`, { method: "POST", body: "{}" });
        return { ok: false, code: await r.text() };
      },
    };
    fake.mode.status = 200;
    fake.mode.body = JSON.stringify({ message: "FAKE-NO-ID" });
    const a = service(secret, { provider: anyTwoXx, from: { address: "no-reply@example.com" }, to: ["office@example.com"] }, quiet.logger);
    const idA = await insertJobRow(`check-${runId}-a@example.com`, "A");
    await a.deliver(idA);
    plant("2xx without an id counted as sent", judgeMail(await rowById(idA), { status: "pending", attempts: 1, code: "resend-200-rejected" }, []));
    fake.mode.status = 500;
    fake.mode.body = "FAKE-BODY-PLANT";
    const b = service(secret, { provider: keepsBody, from: { address: "no-reply@example.com" }, to: ["office@example.com"] }, quiet.logger);
    const idB = await insertJobRow(`check-${runId}-b@example.com`, "B");
    await b.deliver(idB);
    plant("reply body kept as the error code", judgeMail(await rowById(idB), { status: "pending", attempts: 1 }, ["FAKE-BODY-PLANT"]));
    await getDb().delete(schema.contactSubmissions).where(like(schema.contactSubmissions.email, `check-${runId}-%`));
  } finally {
    await fake.stop();
  }

  const DECLARED = 21;
  let missed = 0;
  for (const [name, fail] of cases) {
    console.log(`${fail.length ? "caught" : "MISSED"} | ${name} | ${fail[0] ?? "no failure"}`);
    if (!fail.length) missed++;
  }
  if (cases.length !== DECLARED) {
    console.log(`ERROR | ${cases.length} known-bad cases ran, declared ${DECLARED}`);
    return 1;
  }
  console.log(missed ? `SELF-TEST FAIL | ${missed} of ${DECLARED} known-bad cases passed` : `SELF-TEST PASS | ${DECLARED} of ${DECLARED} known-bad cases caught`);
  return missed ? 1 : 0;
}

async function main(): Promise<number> {
  loadRootEnv();
  const args = process.argv.slice(2);
  const base = (args.find((a) => /^https?:\/\//.test(a)) ?? "").replace(/\/$/, "");
  if (!base) {
    console.error("usage: tsx src/check-contact.ts <base-url> [--self-test] [--resend-fake <port>]");
    return 2;
  }
  const secret = appSecret(process.env, true).secret;
  if (args.includes("--self-test")) return selfTest(secret);
  const fi = args.indexOf("--resend-fake");
  const fakePort = fi >= 0 ? Number(args[fi + 1]) : null;
  if (fakePort !== null && !(fakePort > 1024 && fakePort < 65536)) {
    console.error("--resend-fake needs a port number");
    return 2;
  }
  const cases = await run(base, secret, fakePort);
  const DECLARED = 39 + (fakePort ? 2 : 0);
  const failed = cases.filter((c) => c.fail.length).length;
  if (cases.length !== DECLARED) {
    console.log(`RESULT FAIL | ${cases.length} cases ran, declared ${DECLARED}`);
    return 1;
  }
  console.log(failed ? `RESULT FAIL | ${failed} of ${cases.length} cases` : `RESULT PASS | ${cases.length} of ${cases.length} cases`);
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
