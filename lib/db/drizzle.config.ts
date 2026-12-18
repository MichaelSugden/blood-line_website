import { defineConfig } from "drizzle-kit";

// Generates SQL migrations from the schema; they are applied by src/migrate.ts, never by push.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  strict: true,
  verbose: true,
});
