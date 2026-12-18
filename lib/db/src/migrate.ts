import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { databaseUrl } from "./client";

// Arbitrary constant key so concurrent instances apply migrations one at a time.
const MIGRATION_LOCK_KEY = 728_301_457;
const JOURNAL = `"drizzle"."__drizzle_migrations"`;

// Resolved through the package name so it also works from a bundled server.
export function migrationsFolder(): string {
  const pkg = createRequire(import.meta.url).resolve("@workspace/db/package.json");
  return path.join(path.dirname(pkg), "migrations");
}

export type MigrationResult = { action: "migrated" | "up-to-date" | "baselined"; applied: number };

// Refusal to start: the schema exists but was not made by these migrations, or differs from them.
export class SchemaBaselineError extends Error {
  constructor(public readonly differences: string[]) {
    const shown = differences.slice(0, 25).map((d) => `  - ${d}`);
    if (differences.length > 25) shown.push(`  - and ${differences.length - 25} more`);
    super(
      [
        "The database already holds application tables, but the migrations journal (drizzle.__drizzle_migrations) is empty,",
        "and the live schema does not match the latest migration exactly, so the server will not start:",
        ...shown,
        "Bring the database in line with the committed migrations (for example, restore it, or reset an empty database) and start again.",
      ].join("\n"),
    );
    this.name = "SchemaBaselineError";
  }
}

type Snapshot = {
  tables: Record<
    string,
    {
      name: string;
      columns: Record<string, { name: string; type: string; notNull: boolean; primaryKey: boolean }>;
      indexes: Record<string, unknown>;
      foreignKeys: Record<string, unknown>;
      compositePrimaryKeys: Record<string, unknown>;
      uniqueConstraints: Record<string, unknown>;
      checkConstraints?: Record<string, unknown>;
    }
  >;
  enums: Record<string, { name: string; values: string[] }>;
};

type Expected = {
  tables: Map<string, Map<string, string>>;
  enums: Map<string, string>;
  names: Set<string>;
};

// Snapshot of the newest journal entry: the schema the committed migrations produce.
function expectedSchema(folder: string): Expected {
  const journal = JSON.parse(readFileSync(path.join(folder, "meta/_journal.json"), "utf8")) as { entries: { idx: number }[] };
  const last = journal.entries.at(-1);
  if (!last) throw new Error("migrations journal has no entries");
  const file = path.join(folder, "meta", `${String(last.idx).padStart(4, "0")}_snapshot.json`);
  const snap = JSON.parse(readFileSync(file, "utf8")) as Snapshot;
  const tables = new Map<string, Map<string, string>>();
  const names = new Set<string>();
  for (const t of Object.values(snap.tables)) {
    const cols = new Map<string, string>();
    for (const c of Object.values(t.columns)) cols.set(c.name, `${pgType(c.type)}${c.notNull || c.primaryKey ? " not null" : ""}`);
    tables.set(t.name, cols);
    if (Object.values(t.columns).some((c) => c.primaryKey)) names.add(`${t.name}_pkey`);
    for (const group of [t.indexes, t.foreignKeys, t.compositePrimaryKeys, t.uniqueConstraints, t.checkConstraints ?? {}]) {
      for (const n of Object.keys(group)) names.add(n);
    }
  }
  const enums = new Map(Object.values(snap.enums).map((e) => [e.name, e.values.join(",")]));
  return { tables, enums, names };
}

// Drizzle snapshot type names written the way format_type() reports them.
function pgType(t: string): string {
  const m = /^(char|varchar)\((\d+)\)$/.exec(t);
  if (m) return `${m[1] === "char" ? "character" : "character varying"}(${m[2]})`;
  return { bigserial: "bigint", serial: "integer", smallserial: "smallint" }[t] ?? t;
}

// Lists every difference between the live public schema and the latest migration's snapshot (empty means identical).
export async function compareSchema(client: pg.ClientBase, folder = migrationsFolder()): Promise<string[]> {
  const want = expectedSchema(folder);
  const out: string[] = [];
  const cols = await client.query<{ t: string; c: string; ty: string; nn: boolean }>(`
    select c.relname as t, a.attname as c, format_type(a.atttypid, a.atttypmod) as ty, a.attnotnull as nn
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and a.attnum > 0 and not a.attisdropped`);
  const tablesLive = await client.query<{ t: string }>(
    `select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')`,
  );
  const live = new Map<string, Map<string, string>>(tablesLive.rows.map((r) => [r.t, new Map()]));
  for (const r of cols.rows) live.get(r.t)?.set(r.c, `${r.ty}${r.nn ? " not null" : ""}`);

  for (const t of want.tables.keys()) if (!live.has(t)) out.push(`table ${t} is missing`);
  for (const t of live.keys()) if (!want.tables.has(t)) out.push(`table ${t} is not in the migrations`);
  for (const [t, wantCols] of want.tables) {
    const liveCols = live.get(t);
    if (!liveCols) continue;
    for (const [c, def] of wantCols) {
      const got = liveCols.get(c);
      if (got === undefined) out.push(`column ${t}.${c} is missing`);
      else if (got !== def) out.push(`column ${t}.${c} is ${got}, expected ${def}`);
    }
    for (const c of liveCols.keys()) if (!wantCols.has(c)) out.push(`column ${t}.${c} is not in the migrations`);
  }

  const enums = await client.query<{ e: string; v: string }>(`
    select t.typname as e, string_agg(x.enumlabel, ',' order by x.enumsortorder) as v
    from pg_type t join pg_enum x on x.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' group by t.typname`);
  const liveEnums = new Map(enums.rows.map((r) => [r.e, r.v]));
  for (const [e, v] of want.enums) {
    if (!liveEnums.has(e)) out.push(`enum ${e} is missing`);
    else if (liveEnums.get(e) !== v) out.push(`enum ${e} is (${liveEnums.get(e)}), expected (${v})`);
  }
  for (const e of liveEnums.keys()) if (!want.enums.has(e)) out.push(`enum ${e} is not in the migrations`);

  // Constraint names (primary, foreign, unique, check) and indexes that do not back a constraint.
  const named = await client.query<{ n: string }>(`
    select con.conname as n from pg_constraint con join pg_namespace n on n.oid = con.connamespace
    where n.nspname = 'public' and con.contype in ('p', 'f', 'u', 'c') and con.conrelid <> 0
    union all
    select i.relname from pg_index x join pg_class i on i.oid = x.indexrelid join pg_namespace n on n.oid = i.relnamespace
    where n.nspname = 'public' and not exists (select 1 from pg_constraint con where con.conindid = x.indexrelid)`);
  const liveNames = new Set(named.rows.map((r) => r.n));
  for (const n of want.names) if (!liveNames.has(n)) out.push(`constraint or index ${n} is missing`);
  for (const n of liveNames) if (!want.names.has(n)) out.push(`constraint or index ${n} is not in the migrations`);
  return out;
}

async function journalCount(client: pg.ClientBase): Promise<number> {
  const exists = await client.query(`select to_regclass('drizzle.__drizzle_migrations') is not null as e`);
  if (!exists.rows[0].e) return 0;
  return Number((await client.query(`select count(*)::int as n from ${JOURNAL}`)).rows[0].n);
}

// Anything in public (a table, view or enum type) means the schema was made by something other than our journal.
async function publicSchemaUsed(client: pg.ClientBase): Promise<boolean> {
  const { rows } = await client.query(`
    select exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f'))
        or exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace where n.nspname = 'public' and t.typtype = 'e') as used`);
  return Boolean(rows[0].used);
}

// Records every committed migration as applied, in the table and format drizzle's migrator reads.
async function writeBaseline(client: pg.ClientBase, folder: string): Promise<void> {
  await client.query("begin");
  try {
    await client.query(`create schema if not exists "drizzle"`);
    await client.query(`create table if not exists ${JOURNAL} (id serial primary key, hash text not null, created_at bigint)`);
    for (const m of readMigrationFiles({ migrationsFolder: folder })) {
      await client.query(`insert into ${JOURNAL} ("hash", "created_at") values ($1, $2)`, [m.hash, m.folderMillis]);
    }
    await client.query("commit");
  } catch (e) {
    await client.query("rollback");
    throw e;
  }
}

// Applies pending migrations. An empty journal over an existing schema is accepted only when it matches exactly.
export async function runMigrations(connectionString = databaseUrl()): Promise<MigrationResult> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  const folder = migrationsFolder();
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    const before = await journalCount(client);
    if (before === 0 && (await publicSchemaUsed(client))) {
      const differences = await compareSchema(client, folder);
      if (differences.length) throw new SchemaBaselineError(differences);
      await writeBaseline(client, folder);
      await migrate(drizzle(client), { migrationsFolder: folder });
      return { action: "baselined", applied: 0 };
    }
    await migrate(drizzle(client), { migrationsFolder: folder });
    const applied = (await journalCount(client)) - before;
    return { action: applied ? "migrated" : "up-to-date", applied };
  } finally {
    await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]).catch(() => {});
    await client.end();
  }
}
