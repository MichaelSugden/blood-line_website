// Content seed (batch B2). Reads only scripts/seed-data/ and docs/copy/<locale>/, so it runs without the intake folder.
// Usage: pnpm seed [--target dev|prod] [--only team-members] [--expect-no-changes] [--skip-migrations].
// Seeds English and Dutch together. --only team-members writes team members, their label links and their photos, nothing else.
import { parseArgs } from "node:util";
import { closeDb, getDb, getPool, loadRootEnv, runMigrations } from "@workspace/db";
import { createStorage, type MediaEnv } from "@workspace/storage";
import { seedContent, seedTeamOnly } from "./seed/content";
import { FLOORS, loadCopies, SEED_LOCALES } from "./seed/run";

// Unknown or incomplete options stop the run: a mistyped --only must never start the full seed.
function options(): { target: MediaEnv; only: boolean; expectNoChanges: boolean; skipMigrations: boolean } {
  const { values } = parseArgs({
    args: process.argv.slice(2).filter((a) => a !== "--"),
    options: {
      target: { type: "string", default: "dev" },
      only: { type: "string" },
      "expect-no-changes": { type: "boolean", default: false },
      "skip-migrations": { type: "boolean", default: false },
    },
  });
  if (values.target !== "dev" && values.target !== "prod") throw new Error("--target must be dev or prod");
  if (values.only !== undefined && values.only !== "team-members") throw new Error("--only takes team-members");
  return { target: values.target, only: values.only !== undefined, expectNoChanges: values["expect-no-changes"], skipMigrations: values["skip-migrations"] };
}

async function main(): Promise<number> {
  const { target, only, expectNoChanges, skipMigrations } = options();
  loadRootEnv();

  if (!skipMigrations) await runMigrations();
  // English first: records are matched on English keys, and every other locale adds its translation rows.
  const copies = only ? [] : loadCopies(console.log);
  const storage = createStorage(target);
  console.log(`storage | ${storage.backend} back end, prefix ${storage.env}/`);

  const started = Date.now();
  const report = await getDb().transaction((tx) => (only ? seedTeamOnly(tx, storage, [...SEED_LOCALES]) : seedContent(tx, storage, copies)));
  const secs = ((Date.now() - started) / 1000).toFixed(1);

  console.log("\ntable | inserted | updated | deleted | unchanged | kept (edited in admin)");
  for (const [table, c] of [...report.sync.counts].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${table} | ${c.inserted} | ${c.updated} | ${c.deleted} | ${c.unchanged} | ${c.kept}`);
  }
  const totals = [...report.sync.counts.values()].reduce(
    (t, c) => ({ inserted: t.inserted + c.inserted, updated: t.updated + c.updated, deleted: t.deleted + c.deleted }),
    { inserted: 0, updated: 0, deleted: 0 },
  );
  console.log(`changes | ${totals.inserted} inserted, ${totals.updated} updated, ${totals.deleted} deleted (${secs} s)`);

  const bytes = report.media.reduce((n, m) => n + m.stored, 0);
  const restored = report.media.reduce((n, m) => n + m.restored, 0);
  console.log(`media | ${report.media.length} files, ${(bytes / 1024 / 1024).toFixed(1)} MB stored with variants, ${restored} files restored`);

  const { rows } = await getPool().query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' order by table_name",
  );
  console.log("\nrows after seed");
  let short = 0;
  for (const { table_name } of rows) {
    if (only && !report.sync.counts.has(table_name)) continue;
    const n = Number((await getPool().query(`select count(*)::int as n from "${table_name}"`)).rows[0].n);
    const floor = only && table_name !== "team_members" ? undefined : FLOORS[table_name];
    const flag = floor !== undefined && n < floor ? `  FAIL below floor ${floor}` : "";
    if (flag) short++;
    console.log(`${table_name} | ${n}${flag}`);
  }
  for (const w of report.warnings) console.log(`note | ${w}`);

  if (short) {
    console.log(`FAIL | seed | ${short} tables below their floor`);
    return 1;
  }
  if (expectNoChanges && report.sync.changes > 0) {
    console.log(`FAIL | idempotency | ${report.sync.changes} rows changed on a run that expected none`);
    return 1;
  }
  console.log(`PASS | seed | ${report.sync.changes} rows changed`);
  return 0;
}

main()
  .then(async (code) => {
    await closeDb();
    process.exit(code);
  })
  .catch(async (e: unknown) => {
    console.log(`FAIL | seed | ${(e as Error).message}`);
    await closeDb();
    process.exit(1);
  });
