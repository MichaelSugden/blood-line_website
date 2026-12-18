import { loadRootEnv } from "./load-env";
import { runMigrations, SchemaBaselineError } from "./migrate";

loadRootEnv();
try {
  const r = await runMigrations();
  console.log(r.action === "baselined" ? "existing schema matches the migrations: recorded them as applied" : `migrations applied (${r.applied} new)`);
} catch (e) {
  if (!(e instanceof SchemaBaselineError)) throw e;
  console.error(e.message);
  process.exit(1);
}
