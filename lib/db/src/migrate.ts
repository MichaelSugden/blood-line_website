import { createRequire } from "node:module";
import path from "node:path";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { databaseUrl } from "./client";

// Arbitrary constant key so concurrent instances apply migrations one at a time.
const MIGRATION_LOCK_KEY = 728_301_457;

// Resolved through the package name so it also works from a bundled server.
export function migrationsFolder(): string {
  const pkg = createRequire(import.meta.url).resolve("@workspace/db/package.json");
  return path.join(path.dirname(pkg), "migrations");
}

export async function runMigrations(connectionString = databaseUrl()): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [MIGRATION_LOCK_KEY]);
    await migrate(drizzle(client), { migrationsFolder: migrationsFolder() });
  } finally {
    await client.query("select pg_advisory_unlock($1)", [MIGRATION_LOCK_KEY]).catch(() => {});
    await client.end();
  }
}
