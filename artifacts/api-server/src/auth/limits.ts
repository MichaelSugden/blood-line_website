import type { Database } from "@workspace/db";
import { sql } from "drizzle-orm";

// Login lockout (auth-and-roles.md section 6): 5 failures per account or 20 per address in 15 minutes lock for 15 minutes.
export const LOGIN_LIMITS = { email: 5, ip: 20, windowSec: 900, lockSec: 900 } as const;

type Exec = Pick<Database, "execute">;

export async function lockedFor(db: Exec, keys: string[]): Promise<number> {
  const r = await db.execute<{ retry: number }>(sql`
    select ceil(extract(epoch from (locked_until - now())))::int as retry from rate_limits
    where key in (${sql.join(keys.map((k) => sql`${k}`), sql`, `)}) and locked_until > now()
    order by locked_until desc limit 1`);
  return Number(r.rows[0]?.retry ?? 0);
}

// Counts one failure; reaching the limit sets the lock.
export async function recordFailure(db: Exec, key: string, limit: number): Promise<number> {
  const window = sql.raw(`interval '${LOGIN_LIMITS.windowSec} seconds'`);
  const lock = sql.raw(`interval '${LOGIN_LIMITS.lockSec} seconds'`);
  const r = await db.execute<{ count: number }>(sql`
    insert into rate_limits (key, count, window_started_at, locked_until)
    values (${key}, 1, now(), case when 1 >= ${limit} then now() + ${lock} else null end)
    on conflict (key) do update set
      count = case when rate_limits.window_started_at <= now() - ${window} then 1 else rate_limits.count + 1 end,
      window_started_at = case when rate_limits.window_started_at <= now() - ${window} then now() else rate_limits.window_started_at end,
      locked_until = case
        when (case when rate_limits.window_started_at <= now() - ${window} then 1 else rate_limits.count + 1 end) >= ${limit} then now() + ${lock}
        else rate_limits.locked_until end
    returning count`);
  return Number(r.rows[0]?.count ?? 0);
}

export async function clearKey(db: Exec, key: string): Promise<void> {
  await db.execute(sql`delete from rate_limits where key = ${key}`);
}
