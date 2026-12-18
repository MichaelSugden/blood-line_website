import { randomUUID } from "node:crypto";
import {
  CONTACT_FIXED_TOPICS,
  type ContactFormState,
  contactPostShape,
  contactValues,
  emptyContactValues,
  validateContact,
} from "@workspace/api-zod";
import { type Database, schema } from "@workspace/db";
import { type MailConfig, type MailLogger, type MailMessage, pickRecipients } from "@workspace/mail";
import { and, eq, lt, ne, sql } from "drizzle-orm";
import { hitRateLimit } from "./rate-limit";
import { checkToken, ipHash, issueToken, TOKEN_MIN_AGE_MS } from "./security";

const cs = schema.contactSubmissions;

export const CONTACT_RATE = { limit: 5, windowSec: 600 } as const;
export const MAIL_MAX_ATTEMPTS = 5;
// Minutes after the submission before attempt n+1 is due (index = attempts made); the first try runs at once.
export const RETRY_AFTER_MINUTES = [2, 2, 10, 30, 120] as const;
const SWEEP_LOCK = 7_205_005;

export type ContactLocale = "en" | "nl";

export type PostInput = {
  locale: ContactLocale;
  body: unknown;
  ip: string | null;
  userAgent?: string;
  sourcePath: string;
  now?: number;
};

export type PostOutcome =
  | { kind: "redirect"; id: string | null; event: "stored" | "honeypot" }
  | { kind: "form"; status: 400 | 422 | 429; state: ContactFormState; retryAfterSec?: number; event: string };

type Logger = MailLogger & { error: (obj: object, msg: string) => void };

export type ContactServiceOptions = {
  db: Database;
  // Session level advisory lock for the retry sweep needs one connection held for the whole run.
  pool: { connect: () => Promise<{ query: (q: string, v?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>; release: () => void }> };
  secret: string;
  mail: MailConfig;
  logger: Logger;
  // Service keys offered on the page in this language.
  topics: (locale: ContactLocale) => Promise<string[]>;
  // Option label for the notification subject.
  topicLabel: (key: string) => Promise<string>;
  // Version of the privacy line shown beside the form.
  privacyVersion: (locale: ContactLocale) => string;
};

export type DeliveryResult = "sent" | "retry" | "failed" | "skipped";

export function createContactService(o: ContactServiceOptions) {
  const token = (locale: ContactLocale, now?: number) => issueToken(o.secret, locale, now);

  const form = (status: 400 | 422 | 429, state: ContactFormState, event: string, retryAfterSec?: number): PostOutcome => {
    o.logger.info({ event: "contact", outcome: event, status }, "contact form refused");
    return { kind: "form", status, state, event, retryAfterSec };
  };

  // Order of checks from api-design.md section 3: honeypot, validation, token, too fast, rate limit, store.
  async function handle(input: PostInput): Promise<PostOutcome> {
    const now = input.now ?? Date.now();
    const raw = (input.body && typeof input.body === "object" ? input.body : {}) as Record<string, unknown>;

    if (typeof raw.website === "string" ? raw.website.trim() !== "" : raw.website !== undefined) {
      o.logger.info({ event: "contact", outcome: "honeypot" }, "contact form honeypot filled");
      return { kind: "redirect", id: null, event: "honeypot" };
    }

    const shape = contactPostShape.safeParse(raw);
    if (!shape.success) {
      return form(400, { values: emptyContactValues(), errors: {}, formError: "send_failed", token: token(input.locale, now) }, "malformed");
    }
    const post = shape.data;
    const values = contactValues(post);
    const tokenCheck = checkToken(o.secret, post.token, input.locale, now);
    // A valid posted token is kept on a re-render; otherwise the page carries a fresh one.
    const nextToken = tokenCheck.ok ? post.token! : token(input.locale, now);

    const topics = [...(await o.topics(input.locale)), ...CONTACT_FIXED_TOPICS];
    const valid = validateContact(values, topics);
    if (!valid.ok) {
      o.logger.info({ event: "contact", outcome: "invalid", fields: valid.errors }, "contact form refused");
      return { kind: "form", status: 422, state: { values, errors: valid.errors, formError: null, token: nextToken }, event: "invalid" };
    }

    if (!tokenCheck.ok) return form(400, { values, errors: {}, formError: "send_failed", token: nextToken }, `token_${tokenCheck.reason}`);
    if (tokenCheck.ageMs < TOKEN_MIN_AGE_MS) return form(400, { values, errors: {}, formError: "send_failed", token: nextToken }, "too_fast");

    const hash = input.ip ? ipHash(o.secret, input.ip) : null;
    const rate = await hitRateLimit(o.db, `contact:ip:${hash ?? "unknown"}`, CONTACT_RATE.limit, CONTACT_RATE.windowSec);
    if (!rate.allowed) return form(429, { values, errors: {}, formError: "rate_limited", token: nextToken }, "rate_limited", rate.retryAfterSec);

    const [row] = await o.db
      .insert(cs)
      .values({
        locale: input.locale,
        name: values.name,
        email: values.email,
        company: values.company || null,
        topic: values.topic,
        message: values.message || null,
        sourcePath: input.sourcePath,
        privacyNoticeVersion: o.privacyVersion(input.locale),
        ipHash: hash,
        userAgent: input.userAgent ? input.userAgent.slice(0, 200) : null,
      })
      .returning({ id: cs.id });
    o.logger.info({ event: "contact", outcome: "stored", id: row!.id }, "contact form stored");
    return { kind: "redirect", id: row!.id, event: "stored" };
  }

  // Settings recipients (edited in the admin) win; CONTACT_TO is the fallback when the list is empty.
  async function recipients(): Promise<string[]> {
    const [s] = await o.db.select({ to: schema.siteSettings.contactRecipients }).from(schema.siteSettings).where(eq(schema.siteSettings.id, 1));
    return pickRecipients(s?.to, o.mail.to);
  }

  async function buildMessage(row: typeof cs.$inferSelect, to?: string[]): Promise<MailMessage> {
    const label = await o.topicLabel(row.topic);
    const domain = o.mail.from.address.split("@")[1];
    const text = [
      "New enquiry from the contact form.",
      "",
      `Name: ${row.name}`,
      `Email: ${row.email}`,
      `Company: ${row.company ?? "(not given)"}`,
      `Looking for: ${label}`,
      `Language: ${row.locale}`,
      `Page: ${row.sourcePath}`,
      `Sent: ${row.createdAt.toISOString()}`,
      `Reference: ${row.id}`,
      "",
      "Message:",
      row.message ?? "(no message)",
    ].join("\n");
    return {
      from: o.mail.from,
      to: to ?? (await recipients()),
      replyTo: { name: row.name, address: row.email },
      subject: `Website enquiry | ${label} | ${row.locale.toUpperCase()}`,
      text,
      messageId: `<${randomUUID()}@${domain}>`,
      date: new Date(),
    };
  }

  // One send attempt, claimed by moving the attempt count from `seen`, so two runners never send the same attempt.
  async function deliver(id: string, seen = 0): Promise<DeliveryResult> {
    const [row] = await o.db
      .update(cs)
      .set({ emailAttempts: sql`${cs.emailAttempts} + 1` })
      .where(and(eq(cs.id, id), ne(cs.emailStatus, "sent"), lt(cs.emailAttempts, MAIL_MAX_ATTEMPTS), eq(cs.emailAttempts, seen)))
      .returning();
    if (!row) return "skipped";
    let code: string | null = null;
    try {
      const to = await recipients();
      const result = to.length || o.mail.provider.name === "log" ? await o.mail.provider.send(await buildMessage(row, to)) : { ok: false as const, code: "no-recipient" };
      if (!result.ok) code = result.code;
    } catch (error) {
      code = (error as Error).name === "UnsafeAddressError" ? "unsafe-address" : "error";
    }
    if (code === null) {
      await o.db.update(cs).set({ emailStatus: "sent", emailedAt: new Date(), emailLastError: null }).where(eq(cs.id, id));
      o.logger.info({ event: "contact-mail", id, attempt: row.emailAttempts, outcome: "sent" }, "contact notification sent");
      return "sent";
    }
    const final = row.emailAttempts >= MAIL_MAX_ATTEMPTS;
    await o.db.update(cs).set({ emailStatus: final ? "failed" : "pending", emailLastError: code.slice(0, 40) }).where(eq(cs.id, id));
    o.logger.warn({ event: "contact-mail", id, attempt: row.emailAttempts, outcome: code }, "contact notification not sent");
    return final ? "failed" : "retry";
  }

  // Rows whose next attempt is due (backoff counted from the submission time).
  async function sweep(now = new Date()): Promise<Record<DeliveryResult, number>> {
    const steps = RETRY_AFTER_MINUTES.map((m, i) => `when ${i} then ${m}`).join(" ");
    const due = await o.db.execute<{ id: string; email_attempts: number }>(sql`
      select id, email_attempts from contact_submissions
      where email_status in ('pending', 'failed') and email_attempts < ${MAIL_MAX_ATTEMPTS}
        and created_at <= ${now.toISOString()}::timestamptz - (case email_attempts ${sql.raw(steps)} else 120 end) * interval '1 minute'
      order by created_at limit 50`);
    const count: Record<DeliveryResult, number> = { sent: 0, retry: 0, failed: 0, skipped: 0 };
    for (const r of due.rows) count[await deliver(r.id, Number(r.email_attempts))]++;
    return count;
  }

  // Retry sweep every 5 minutes, one instance at a time (PostgreSQL advisory lock).
  function startSweep(intervalMs = 5 * 60_000): () => void {
    let running = false;
    const run = async () => {
      if (running) return;
      running = true;
      let client: Awaited<ReturnType<ContactServiceOptions["pool"]["connect"]>> | undefined;
      try {
        client = await o.pool.connect();
        const got = await client.query("select pg_try_advisory_lock($1) as ok", [SWEEP_LOCK]);
        if (got.rows[0]?.ok === true) {
          try {
            const c = await sweep();
            if (c.sent + c.retry + c.failed) o.logger.info({ event: "contact-mail-sweep", ...c }, "contact notification retries");
          } finally {
            await client.query("select pg_advisory_unlock($1)", [SWEEP_LOCK]);
          }
        }
      } catch (error) {
        o.logger.error({ err: error }, "contact notification sweep failed");
      } finally {
        client?.release();
        running = false;
      }
    };
    const first = setTimeout(run, 30_000);
    const timer = setInterval(run, intervalMs);
    first.unref();
    timer.unref();
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }

  return { token, handle, deliver, sweep, startSweep, buildMessage };
}

export type ContactService = ReturnType<typeof createContactService>;
