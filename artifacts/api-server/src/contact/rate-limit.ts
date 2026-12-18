import type { Database } from "@workspace/db";
import { sql } from "drizzle-orm";

export type RateResult = { allowed: boolean; count: number; retryAfterSec: number };

// Fixed window counter in rate_limits (auth-and-roles.md section 6), one atomic statement so it holds across instances.
export async function hitRateLimit(db: Database, key: string, limit: number, windowSec: number): Promise<RateResult> {
  const window = sql.raw(`interval '${Math.trunc(windowSec)} seconds'`);
  const r = await db.execute<{ count: number; retry: number }>(sql`
    insert into rate_limits (key, count, window_started_at) values (${key}, 1, now())
    on conflict (key) do update set
      count = case when rate_limits.window_started_at <= now() - ${window} then 1 else rate_limits.count + 1 end,
      window_started_at = case when rate_limits.window_started_at <= now() - ${window} then now() else rate_limits.window_started_at end
    returning count, ceil(extract(epoch from (window_started_at + ${window} - now())))::int as retry`);
  const row = r.rows[0];
  const count = Number(row?.count ?? 0);
  return { allowed: count <= limit, count, retryAfterSec: Math.max(1, Number(row?.retry ?? windowSec)) };
}
