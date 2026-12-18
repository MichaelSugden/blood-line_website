import assert from "node:assert/strict";
import { test } from "node:test";
import {
  cleanDisplayName,
  decodeWords,
  encodedWords,
  formatMailbox,
  HOSTILE_NAMES,
  logProvider,
  type MailMessage,
  mailFromEnv,
  MailConfigError,
  pickRecipients,
  replyToProblems,
  resendProvider,
  toRaw,
  UnsafeAddressError,
} from "../src/index";

const HEADERS = ["From", "To", "Reply-To", "Subject", "Date", "Message-ID", "MIME-Version", "Content-Type", "Content-Transfer-Encoding"];
const VISITOR = "visitor@example.com";

const message = (name: string): MailMessage => ({
  from: { name: "Bloodline website", address: "no-reply@example.com" },
  to: ["office@example.com"],
  replyTo: { name, address: VISITOR },
  subject: "Website enquiry | Brand strategy | EN",
  text: "Name: x\nMessage:\nSECRET-BODY-TEXT",
  messageId: "<id@example.com>",
  date: new Date("2026-12-18T09:00:00Z"),
});

function memoryLogger() {
  const lines: { level: string; obj: object; msg: string }[] = [];
  const at = (level: string) => (obj: object, msg: string) => void lines.push({ level, obj, msg });
  return { lines, logger: { info: at("info"), warn: at("warn"), debug: at("debug") }, text: () => JSON.stringify(lines) };
}

test("a plain name is a quoted string", () => {
  assert.equal(formatMailbox({ name: "Jan de Vries", address: VISITOR }), `"Jan de Vries" <${VISITOR}>`);
  assert.equal(formatMailbox({ name: "   ", address: VISITOR }), VISITOR);
});

test("every hostile display name gives one safe Reply-To", () => {
  assert.ok(HOSTILE_NAMES.length >= 15);
  for (const name of HOSTILE_NAMES) {
    const raw = toRaw(message(name));
    assert.deepEqual(replyToProblems(raw, { name: cleanDisplayName(name), address: VISITOR }, HEADERS), [], JSON.stringify(name));
  }
});

test("a naive Reply-To (name pasted into the header) is caught", () => {
  let caught = 0;
  for (const name of HOSTILE_NAMES) {
    const raw = toRaw(message("placeholder")).replace(/^Reply-To: .*$/m, `Reply-To: ${name} <${VISITOR}>`);
    if (replyToProblems(raw, { name: cleanDisplayName(name), address: VISITOR }, HEADERS).length) caught++;
  }
  assert.equal(caught, HOSTILE_NAMES.length, `only ${caught} of ${HOSTILE_NAMES.length} naive headers caught`);
});

test("encoded words stay within 75 characters and decode back", () => {
  const name = "\u00e9".repeat(70) + "\ud83d\ude80".repeat(20);
  const words = encodedWords(name);
  assert.ok(words.length > 1);
  for (const w of words) assert.ok(w.length <= 75, w);
  assert.equal(decodeWords(words.join(" ")).text, name);
});

test("unsafe addresses are refused", () => {
  for (const a of [`${VISITOR}\r\nBcc: x@example.org`, '"a"@example.com', `${VISITOR}, x@example.org`, `<${VISITOR}>`, "a b@example.com", "nodomain"]) {
    assert.throws(() => formatMailbox({ name: "x", address: a }), UnsafeAddressError, a);
  }
});

test("log provider logs recipient, subject and id at info, never the body", async () => {
  const m = memoryLogger();
  const r = await logProvider(m.logger).send(message("Jan"));
  assert.deepEqual(r, { ok: true, id: "<id@example.com>" });
  const info = JSON.stringify(m.lines.filter((l) => l.level === "info"));
  assert.ok(info.includes("office@example.com") && info.includes("Website enquiry"));
  assert.ok(!info.includes("SECRET-BODY-TEXT") && !info.includes(VISITOR));
});

type FakeReply = { status: number; body?: string; throws?: Error };
function fakeFetch(reply: FakeReply) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (reply.throws) throw reply.throws;
    return new Response(reply.body ?? "", { status: reply.status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

const KEY = "re_test_KEY-MARKER-123";
const BODY_MARKER = "PROVIDER-BODY-MARKER";

async function resend(reply: FakeReply) {
  const m = memoryLogger();
  const fake = fakeFetch(reply);
  const r = await resendProvider({ apiKey: KEY, baseUrl: "http://127.0.0.1:1", fetch: fake.f }, m.logger).send(message('Eve "x" <a@b.c>'));
  return { r, m, fake };
}

test("resend: success only with a returned id", async () => {
  const ok = await resend({ status: 200, body: JSON.stringify({ id: "4ef9a417-02e9-4d39-ad75-9611e0fcc33c" }) });
  assert.deepEqual(ok.r, { ok: true, id: "4ef9a417-02e9-4d39-ad75-9611e0fcc33c" });
  const sent = JSON.parse(String(ok.fake.calls[0]!.init.body)) as Record<string, unknown>;
  assert.equal(ok.fake.calls[0]!.url, "http://127.0.0.1:1/emails");
  assert.equal(typeof sent.reply_to, "string");
  const raw = `Reply-To: ${String(sent.reply_to)}\r\n\r\n`;
  assert.deepEqual(replyToProblems(raw, { name: 'Eve "x" <a@b.c>', address: VISITOR }, ["Reply-To"]), []);
  for (const body of ["{}", JSON.stringify({ id: "" }), "not json", JSON.stringify({ id: "bad id\r\n" })]) {
    const r = await resend({ status: 200, body });
    assert.deepEqual(r.r, { ok: false, code: "resend-200-rejected" }, body);
  }
});

test("resend: failures give a short code; the log never holds the key or the reply body", async () => {
  const cases: [FakeReply, string][] = [
    [{ status: 500, body: BODY_MARKER }, "resend-500"],
    [{ status: 422, body: JSON.stringify({ message: BODY_MARKER }) }, "resend-422"],
    [{ status: 200, body: JSON.stringify({ message: BODY_MARKER }) }, "resend-200-rejected"],
    [{ status: 0, throws: Object.assign(new Error("t"), { name: "TimeoutError" }) }, "timeout"],
    [{ status: 0, throws: new TypeError("fetch failed") }, "network"],
  ];
  for (const [reply, code] of cases) {
    const r = await resend(reply);
    assert.deepEqual(r.r, { ok: false, code });
    assert.ok(!r.m.text().includes(KEY) && !r.m.text().includes(BODY_MARKER), code);
  }
});

test("provider choice and configuration", () => {
  const m = memoryLogger();
  assert.equal(mailFromEnv({}, m.logger).provider.name, "log");
  assert.equal(mailFromEnv({ RESEND_API_KEY: "k", MAIL_FROM: "no-reply@example.com", CONTACT_TO: "a@example.com, b@example.com" }, m.logger).provider.name, "resend");
  const bad: NodeJS.ProcessEnv[] = [
    { RESEND_API_KEY: "k", CONTACT_TO: "a@example.com" },
    { RESEND_API_KEY: "k", MAIL_FROM: "no-reply@example.com", CONTACT_TO: "a@example.com", RESEND_BASE_URL: "http://example.com" },
    { CONTACT_TO: "a@example.com\r\nBcc: x@example.org" },
    { MAIL_FROM: "Bloodline <no-reply@example.com>" },
  ];
  for (const env of bad) assert.throws(() => mailFromEnv(env, m.logger), MailConfigError, JSON.stringify(env));
  // The admin settings may supply the recipients, so a key without CONTACT_TO starts.
  assert.deepEqual(mailFromEnv({ RESEND_API_KEY: "k", MAIL_FROM: "no-reply@example.com" }, m.logger).to, []);
});

test("recipients: settings list first, CONTACT_TO only when the list is empty", () => {
  const env = ["env@example.com"];
  assert.deepEqual(pickRecipients(["team@example.com", "lead@example.com"], env), ["team@example.com", "lead@example.com"]);
  assert.deepEqual(pickRecipients(["team@example.com"], []), ["team@example.com"]);
  assert.deepEqual(pickRecipients([], env), env);
  assert.deepEqual(pickRecipients(null, env), env);
  assert.deepEqual(pickRecipients(["  "], env), env);
  assert.deepEqual(pickRecipients([], []), []);
});
