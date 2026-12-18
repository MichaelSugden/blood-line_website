import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import pg from "pg";
import { databaseUrl } from "./client";
import { loadRootEnv } from "./load-env";
import * as schema from "./schema/index";

// Table names as listed in data-model.md section 4 (4.1 to 4.17), typed here independently of the schema.
const DATA_MODEL_TABLES = [
  "users",
  "sessions",
  "auth_tokens",
  "rate_limits",
  "media",
  "media_translations",
  "labels",
  "label_translations",
  "locations",
  "location_translations",
  "location_labels",
  "services",
  "service_translations",
  "service_labels",
  "team_members",
  "team_member_translations",
  "team_member_labels",
  "client_logos",
  "case_studies",
  "case_study_translations",
  "case_study_services",
  "case_study_labels",
  "case_study_gallery",
  "posts",
  "post_translations",
  "post_services",
  "post_media_refs",
  "fixed_page_translations",
  "site_settings",
  "contact_submissions",
  "redirects",
  "audit_log",
].sort();

const EXPECTED_COUNT = 32;

loadRootEnv();
const failures: string[] = [];
const diff = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));

if (DATA_MODEL_TABLES.length !== EXPECTED_COUNT) failures.push(`list holds ${DATA_MODEL_TABLES.length}, not ${EXPECTED_COUNT}`);

const schemaTables = Object.values(schema)
  .filter((v) => is(v, PgTable))
  .map((t) => getTableName(t as PgTable))
  .sort();

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  const { rows } = await client.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1",
  );
  const dbTables = rows.map((r) => r.table_name);
  console.log(`tables in database: ${dbTables.length}`);
  console.log(dbTables.join("\n"));

  for (const [name, list] of [
    ["database", dbTables],
    ["schema", schemaTables],
  ] as const) {
    const missing = diff(DATA_MODEL_TABLES, list);
    const extra = diff(list, DATA_MODEL_TABLES);
    if (missing.length) failures.push(`${name} misses: ${missing.join(", ")}`);
    if (extra.length) failures.push(`${name} has extra: ${extra.join(", ")}`);
  }

  const users = await client.query<{ n: number }>("select count(*)::int as n from users");
  const n = users.rows[0]?.n;
  console.log(`rows in users: ${n}`);
  if (n !== 0) failures.push(`users holds ${n} rows, expected 0 on a fresh database`);
} catch (error) {
  failures.push(`query failed: ${(error as Error).message}`);
} finally {
  await client.end();
}

if (failures.length) {
  console.log(`FAIL | ${failures.length} problem(s)`);
  for (const f of failures) console.log(`- ${f}`);
  process.exit(1);
}
console.log(`PASS | ${EXPECTED_COUNT} tables match data-model.md section 4; users empty`);
