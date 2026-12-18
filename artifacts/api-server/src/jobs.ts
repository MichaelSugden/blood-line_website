import { type Database, schema } from "@workspace/db";
import { and, eq, isNull, lt, not, or, sql, like } from "drizzle-orm";

// Daily cleanup (api-design.md section 6): expired sessions and tokens, old rate limit rows, submissions past
// retention and audit rows past 12 months. Each run is claimed through a rate_limits row, so one instance runs it.

type Db = Pick<Database, "execute" | "delete" | "select">;

export type CleanupCounts = { sessions: number; tokens: number; rateLimits: number; submissions: number; audit: number };

export async function cleanup(db: Db, now = new Date()): Promise<CleanupCounts> {
  const s = schema;
  const sessions = await db.delete(s.sessions).where(or(lt(s.sessions.idleExpiresAt, now), lt(s.sessions.absoluteExpiresAt, now))).returning({ id: s.sessions.id });
  const tokens = await db.delete(s.authTokens).where(lt(s.authTokens.expiresAt, now)).returning({ id: s.authTokens.id });
  const dayAgo = new Date(now.getTime() - 86_400_000);
  const rateLimits = await db
    .delete(s.rateLimits)
    .where(and(lt(s.rateLimits.windowStartedAt, dayAgo), or(isNull(s.rateLimits.lockedUntil), lt(s.rateLimits.lockedUntil, now)), not(like(s.rateLimits.key, "job:%"))))
    .returning({ key: s.rateLimits.key });
  const [settings] = await db.select({ months: s.siteSettings.submissionRetentionMonths }).from(s.siteSettings).where(eq(s.siteSettings.id, 1));
  const months = settings?.months ?? 24;
  const submissions = await db
    .delete(s.contactSubmissions)
    .where(lt(s.contactSubmissions.createdAt, sql`${now.toISOString()}::timestamptz - make_interval(months => ${months})`))
    .returning({ id: s.contactSubmissions.id });
  const audit = await db
    .delete(s.auditLog)
    .where(lt(s.auditLog.at, sql`${now.toISOString()}::timestamptz - interval '12 months'`))
    .returning({ id: s.auditLog.id });
  return { sessions: sessions.length, tokens: tokens.length, rateLimits: rateLimits.length, submissions: submissions.length, audit: audit.length };
}

// True for exactly one caller per interval across instances.
export async function claimJob(db: Pick<Database, "execute">, name: string, intervalSec: number): Promise<boolean> {
  const key = `job:${name}`;
  await db.execute(sql`insert into rate_limits (key, count, window_started_at) values (${key}, 0, now() - interval '400 days') on conflict (key) do nothing`);
  const r = await db.execute(sql`
    update rate_limits set window_started_at = now(), count = count + 1
    where key = ${key} and window_started_at <= now() - ${sql.raw(`interval '${Math.trunc(intervalSec)} seconds'`)}
    returning key`);
  return r.rows.length === 1;
}
