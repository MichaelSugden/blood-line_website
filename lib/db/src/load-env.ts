import { existsSync } from "node:fs";
import path from "node:path";

// The repository root is the nearest folder above the working directory holding pnpm-workspace.yaml.
export function findRepoRoot(start = process.cwd()): string | undefined {
  let dir = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

// Loads the root .env when it exists; variables already set in the environment win.
export function loadRootEnv(): void {
  const root = findRepoRoot();
  const file = root && path.join(root, ".env");
  if (file && existsSync(file)) process.loadEnvFile(file);
}
