// Launch readiness, read-only: content in the database, the environment and, with a URL, the running site.
// Usage: pnpm check:launch [url] [--production] [--self-test]. Exit 1 while any issue remains, 2 on an error.
import { closeDb, getPool, loadRootEnv } from "@workspace/db";
import { type Fetched, type Issue, judgeData, judgeUrl, type LaunchEnv, RULE_TITLES, RULES } from "./launch/judge";
import { loadLaunchData } from "./launch/load";
import { selfTest } from "./launch/self-test";

const args = process.argv.slice(2);
const url = args.find((a) => /^https?:\/\//.test(a));
const production = args.includes("--production");

function envOf(e: NodeJS.ProcessEnv): LaunchEnv {
  const keys = ["APP_SECRET", "SITE_URL", "RESEND_API_KEY", "MAIL_FROM", "CONTACT_TO", "SITE_INDEXABLE", "GTM_ID"] as const;
  return Object.fromEntries(keys.filter((k) => e[k] !== undefined).map((k) => [k, e[k]]));
}

// One GET per path, no redirects followed, cached for the run.
function prober(base: string) {
  const cache = new Map<string, Promise<Fetched>>();
  return (p: string) => {
    let hit = cache.get(p);
    if (!hit) {
      hit = (async () => {
        const res = await fetch(new URL(p, base), { redirect: "manual", signal: AbortSignal.timeout(15_000) });
        const headers: Record<string, string> = {};
        res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
        return { status: res.status, headers, body: await res.text() };
      })();
      cache.set(p, hit);
    }
    return hit;
  };
}

function where(): string {
  try {
    const u = new URL(process.env.DATABASE_URL ?? "");
    return `${u.hostname}:${u.port || 5432}${u.pathname}`;
  } catch {
    return "(DATABASE_URL not set)";
  }
}

async function main(): Promise<number> {
  loadRootEnv();
  if (args.includes("--self-test")) {
    // The current alt texts join the floor when a database is reachable.
    let alts: string[] = [];
    if (process.env.DATABASE_URL) alts = (await getPool().query<{ alt: string }>("select alt from media_translations")).rows.map((r) => r.alt);
    return selfTest(alts);
  }
  if (production && !url) {
    console.log("ERROR | --production needs the site URL");
    return 2;
  }
  console.log(`check:launch | database ${where()} | url ${url ?? "none"} | production checks ${production ? "on" : "off"}`);
  const env = envOf(process.env);
  const issues: Issue[] = judgeData(await loadLaunchData(getPool()), env);
  if (url) issues.push(...(await judgeUrl(prober(url), url, production, env)));

  const active = RULES.filter((r) => production || !["indexable", "robots", "sitemaps", "x-robots", "hsts"].includes(r)).filter((r) => url || r !== "reachable");
  for (const rule of active) {
    const list = issues.filter((i) => i.rule === rule);
    if (!list.length) continue;
    console.log(`\n${rule} | ${list.length} | ${RULE_TITLES[rule]}`);
    for (const i of list) console.log(`  - ${i.where}: ${i.detail}`);
  }
  console.log("\nrule | issues");
  for (const rule of active) console.log(`${rule} | ${issues.filter((i) => i.rule === rule).length}`);
  const failing = active.filter((r) => issues.some((i) => i.rule === r)).length;
  if (issues.length) {
    console.log(`RESULT FAIL | ${issues.length} issues in ${failing} of ${active.length} rules`);
    return 1;
  }
  console.log(`RESULT PASS | 0 issues by ${active.length} rules`);
  return 0;
}

main()
  .then(async (code) => {
    await closeDb();
    process.exit(code);
  })
  .catch(async (e: unknown) => {
    console.log(`ERROR | check:launch | ${(e as Error).message}`);
    await closeDb();
    process.exit(2);
  });
