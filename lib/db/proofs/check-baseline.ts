// Start-up migration baseline: every case on its own reset database (DATABASE_URL must be a throwaway server).
import { drizzle } from "drizzle-orm/node-postgres";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { compareSchema, migrationsFolder, runMigrations, SchemaBaselineError } from "../src/migrate";

const DECLARED = 18;
const url = process.env.DATABASE_URL ?? "";
if (!/127\.0\.0\.1:54[4-9]\d\//.test(url)) {
  console.log("ERROR | DATABASE_URL must point at a proof server on 127.0.0.1:5440 to 5499");
  process.exit(2);
}
const client = new pg.Client({ connectionString: url });
await client.connect();
const q = async (text: string) => (await client.query(text)).rows;
const folder = migrationsFolder();
const files = readMigrationFiles({ migrationsFolder: folder });

let cases = 0;
let failed = 0;
function result(name: string, ok: boolean, detail: string) {
  cases++;
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} | ${name} | ${detail}`);
}

async function reset() {
  await q(`drop schema if exists drizzle cascade; drop schema public cascade; create schema public;`);
}
const journal = async () => {
  const [r] = await q(`select to_regclass('drizzle.__drizzle_migrations') is not null as e`);
  if (!r.e) return [] as string[];
  return (await q(`select hash from drizzle.__drizzle_migrations order by created_at`)).map((x) => x.hash as string);
};
const tableCount = async () => Number((await q(`select count(*)::int as n from information_schema.tables where table_schema = 'public'`))[0].n);
const run = async () => {
  try {
    return { ok: true as const, r: await runMigrations(url) };
  } catch (e) {
    return { ok: false as const, e };
  }
};
const expectedHashes = files.map((f) => f.hash);
const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

// A pre-created schema: the full migration SQL run without the journal (as a platform schema sync leaves it).
async function preCreated(upTo = files.length) {
  await reset();
  for (const f of files.slice(0, upTo)) for (const stmt of f.sql) if (stmt.trim()) await q(stmt);
}

// 1 and 2: empty database, then already migrated.
await reset();
let r = await run();
const fresh = r.ok ? r.r : undefined;
result("empty database migrates", r.ok && fresh?.action === "migrated" && fresh.applied === 3 && (await tableCount()) === 32 && same(await journal(), expectedHashes), `${JSON.stringify(fresh ?? String((r as { e: unknown }).e))}, ${await tableCount()} tables, journal ${(await journal()).length}`);
const diffFresh = await compareSchema(client, folder);
result("comparator finds no difference on a migrated database", diffFresh.length === 0 && (await tableCount()) === 32, `${diffFresh.length} differences: ${diffFresh.slice(0, 3).join("; ")}`);
r = await run();
result("already migrated is a no-op", r.ok && r.r.action === "up-to-date" && r.r.applied === 0 && (await journal()).length === 3, JSON.stringify(r.ok ? r.r : String(r.e)));

// 3 to 5: pre-created and matching.
await q(`delete from drizzle.__drizzle_migrations`);
r = await run();
result("matching schema, empty journal: baselined", r.ok && r.r.action === "baselined" && same(await journal(), expectedHashes), `${JSON.stringify(r.ok ? r.r : String(r.e))}, journal hashes equal drizzle's: ${same(await journal(), expectedHashes)}`);
r = await run();
result("start after the baseline is a no-op", r.ok && r.r.action === "up-to-date" && (await journal()).length === 3, JSON.stringify(r.ok ? r.r : String(r.e)));
await preCreated();
r = await run();
result("matching schema made by the SQL alone, no journal schema: baselined", r.ok && r.r.action === "baselined" && same(await journal(), expectedHashes), JSON.stringify(r.ok ? r.r : String(r.e)));

// Hazard proof: without the baseline, drizzle's own migrator fails on the pre-created schema.
await preCreated();
let hazard = "no error";
try {
  await migrate(drizzle(client), { migrationsFolder: folder });
} catch (e) {
  hazard = String((e as { cause?: { message?: string } }).cause?.message ?? (e as Error).message);
}
result("hazard is real: plain migrate on a pre-created schema fails", /already exists/.test(hazard), hazard.slice(0, 120));

// 6: pre-created and different. Each must refuse, name the difference and write no journal row.
const differs: [string, string, string, number?][] = [
  ["extra column", `alter table services add column extra text`, "column services.extra is not in the migrations"],
  ["missing column", `alter table services drop column icon`, "column services.icon is missing"],
  ["column type", `alter table redirects alter column hits type bigint`, "column redirects.hits is bigint not null, expected integer not null"],
  ["nullability", `alter table services alter column anchor drop not null`, "column services.anchor is text, expected text not null"],
  ["missing table", `drop table audit_log`, "table audit_log is missing"],
  ["extra table", `create table extra_table (id int)`, "table extra_table is not in the migrations"],
  ["missing index", `drop index services_status_sort_order_idx`, "constraint or index services_status_sort_order_idx is missing"],
  ["missing foreign key", `alter table services drop constraint services_created_by_users_id_fk`, "constraint or index services_created_by_users_id_fk is missing"],
  ["enum value added", `alter type locale add value 'de'`, "enum locale is (en,nl,de), expected (en,nl)"],
  ["older schema (first two migrations only)", "", "is missing", 2],
  ["only enum types, no tables", "", "table users is missing", 0],
];
for (const [name, mutation, want, upTo] of differs) {
  if (upTo === 0) {
    await reset();
    await q(`create type locale as enum ('en', 'nl')`);
  } else {
    await preCreated(upTo);
  }
  if (mutation) await q(mutation);
  const before = await tableCount();
  const out = await run();
  const diff = !out.ok && out.e instanceof SchemaBaselineError ? out.e.differences : [];
  const msg = !out.ok ? (out.e as Error).message : "";
  const ok =
    !out.ok &&
    out.e instanceof SchemaBaselineError &&
    diff.some((d) => d.includes(want)) &&
    msg.includes("will not start") &&
    (await journal()).length === 0 &&
    (await tableCount()) === before;
  result(`different: ${name} refuses`, ok, out.ok ? `started: ${JSON.stringify(out.r)}` : `${diff.length} differences, first: ${diff[0] ?? String(out.e)}`);
}

await client.end();
if (cases !== DECLARED) {
  console.log(`ERROR | ran ${cases} cases, declared ${DECLARED}`);
  process.exit(2);
}
console.log(failed ? `RESULT FAIL | ${failed} of ${cases} cases` : `RESULT PASS | ${cases} of ${DECLARED} cases`);
process.exit(failed ? 1 : 0);
