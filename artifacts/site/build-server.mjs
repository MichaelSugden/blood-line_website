// Bundles server.ts with the workspace packages into dist/index.mjs; npm packages stay external.
import { existsSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { build } from "esbuild";

const siteDir = import.meta.dirname;
const externals = new Set();

const packageName = (spec) => (spec.startsWith("@") ? spec.split("/").slice(0, 2).join("/") : spec.split("/")[0]);

const externalNpm = {
  name: "external-npm",
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith("@workspace/")) return undefined;
      if (args.path.startsWith("node:") || builtinModules.includes(args.path)) return { path: args.path, external: true };
      externals.add(packageName(args.path));
      return { path: args.path, external: true };
    });
  },
};

await build({
  entryPoints: [path.join(siteDir, "server.ts")],
  outfile: path.join(siteDir, "dist/index.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: true,
  logLevel: "warning",
  plugins: [externalNpm],
});

// Every external must resolve from the site folder at run time, or the server fails on start.
const missing = [...externals].filter((name) => !existsSync(path.join(siteDir, "node_modules", name)));
if (missing.length) {
  console.error(`build-server: not a dependency of @workspace/site: ${missing.join(", ")}`);
  process.exit(1);
}
console.log(`build-server: dist/index.mjs written; externals: ${[...externals].sort().join(", ")}`);
