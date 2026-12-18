import { loadRootEnv } from "./load-env";
import { runMigrations } from "./migrate";

loadRootEnv();
await runMigrations();
console.log("migrations applied");
