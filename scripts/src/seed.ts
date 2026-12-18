// Content seed (batch B2). Reads only scripts/seed-data/ and docs/copy/<locale>/, so it runs without the intake folder.
// Usage: pnpm seed [--target dev|prod] [--expect-no-changes] [--skip-migrations]. Seeds English and Dutch together.
import { closeDb, getDb, getPool, loadRootEnv, runMigrations } from "@workspace/db";
import { createStorage, type MediaEnv } from "@workspace/storage";
import { seedContent } from "./seed/content";
import { FLOORS, loadCopies } from "./seed/run";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<number> {
  loadRootEnv();
  const target = (arg("target") ?? "dev") as MediaEnv;
  if (target !== "dev" && target !== "prod") throw new Error("--target must be dev or prod");
  const expectNoChanges = process.argv.includes("--expect-no-changes");

  if (!process.argv.includes("--skip-migrations")) await runMigrations();
  // English first: records are matched on English keys, and every other locale adds its translation rows.
  const copies = loadCopies(console.log);
  const storage = createStorage(target);
  console.log(`storage | ${storage.backend} back end, prefix ${storage.env}/`);

  const started = Date.now();
  const report = await getDb().transaction((tx) => seedContent(tx, storage, copies));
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
    const n = Number((await getPool().query(`select count(*)::int as n from "${table_name}"`)).rows[0].n);
    const floor = FLOORS[table_name];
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
