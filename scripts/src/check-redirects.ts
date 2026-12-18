// Redirect check against a running site: every row of the redirects table answers exactly one redirect to its target,
// and the target answers 200 (technical SEO sections 2.1 to 2.3). Rows are read from the database the server uses.
// Off-site forms (scheme-relative, backslash, encoded, control characters) are sent raw and must never redirect, and
// every stored target must be a site path or an absolute https URL (QA-M1).
// Usage: tsx src/check-redirects.ts <base-url> [--indexable] [--self-test]
import { request } from "node:http";
import { connect } from "node:net";
import { isSafeLocation } from "@workspace/content";
import { closeDb, getPool, loadRootEnv } from "@workspace/db";

type Row = { from_path: string; to_path: string; status_code: number };
type Res = { status: number; location: string | null };

async function get(url: string, host?: string): Promise<Res> {
  // node:http, so a test can send its own Host header (fetch does not allow it).
  const u = new URL(url);
  return new Promise((resolve, reject) => {
    const req = request(
      { hostname: u.hostname, port: u.port, path: u.pathname + u.search, method: "GET", headers: host ? { host } : {}, timeout: 20000 },
      (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode ?? 0, location: res.headers.location ?? null }));
      },
    );
    req.on("timeout", () => req.destroy(new Error(`timeout ${url}`)));
    req.on("error", reject);
    req.end();
  });
}

// One case: the first answer must be `status` (and point at `to`); a redirect target must answer 200 with no further hop.
type Want = { status: number; to?: string; targetStatus?: number };

export function judge(want: Want, base: string, first: Res, target: Res | null): string[] {
  const fail: string[] = [];
  if (first.status !== want.status) fail.push(`answered ${first.status}, wanted ${want.status}`);
  if (want.to !== undefined) {
    const loc = first.location ?? "";
    const abs = loc.startsWith("/") ? base + loc : loc;
    const wantAbs = want.to.startsWith("/") ? base + want.to : want.to;
    if (abs !== wantAbs) fail.push(`location "${loc}", wanted "${want.to}"`);
    if (!target) fail.push("target not fetched");
    else if (target.status !== (want.targetStatus ?? 200)) fail.push(`target answered ${target.status}${target.location ? ` to ${target.location}` : ""} (a second hop or a dead target)`);
  }
  return fail;
}

async function run(base: string, want: Want, path: string, host?: string): Promise<string[]> {
  const first = await get(base + path, host);
  let target: Res | null = null;
  if (want.to !== undefined && first.location) {
    const loc = first.location.startsWith("/") ? base + first.location : first.location;
    target = await get(loc.split("#")[0]!);
  }
  return judge(want, base, first, target);
}

// Raw request target, written to the socket as is (no client-side URL parsing), so "/\\x" and a tab reach the server.
async function rawGet(base: string, target: string, host?: string): Promise<Res> {
  const u = new URL(base);
  return new Promise((resolve, reject) => {
    const sock = connect(Number(u.port || 80), u.hostname, () => sock.write(`GET ${target} HTTP/1.1\r\nHost: ${host ?? u.host}\r\nConnection: close\r\n\r\n`));
    let buf = "";
    sock.setTimeout(20000, () => sock.destroy(new Error(`timeout ${target}`)));
    sock.on("data", (d: Buffer) => (buf += d.toString("latin1")));
    sock.on("error", reject);
    sock.on("close", () => {
      const status = Number(/^HTTP\/1\.1 (\d{3})/.exec(buf)?.[1] ?? 0);
      const head = buf.slice(0, buf.indexOf("\r\n\r\n") + 1 || buf.length);
      resolve({ status, location: /\r\nlocation: ([^\r]*)/i.exec(head)?.[1] ?? null });
    });
  });
}

const BS = String.fromCharCode(92);
// Request paths a browser could read as another host (QA-M1): each must answer without a redirect (404, or 400 from the
// HTTP parser). Built from characters, so the file holds no raw control character.
export const OFFSITE_PATHS = [
  "//evil.example",
  "//evil.example/",
  "///evil.example/x",
  "////evil.example",
  "//EVIL.example/",
  "//Evil.Example/Path",
  `/${BS}evil.example`,
  `/${BS}/evil.example`,
  `/${BS}${BS}evil.example/`,
  "/%2F%2Fevil.example",
  "/%2f%2fevil.example/",
  "/%2F/evil.example",
  "/%5Cevil.example",
  "/%5c%5cevil.example/",
  `/%5C${BS}evil.example`,
  "/\t/evil.example",
  "//\tevil.example",
  "/\n/evil.example",
  "/\r\n/evil.example",
  "//evil.example?x=1",
  "//evil.example/%2e%2e",
];

// Where a browser would go: the Location resolved against the request URL.
export function judgeOffsite(base: string, target: string, r: Res): string[] {
  const fail: string[] = [];
  if (r.status >= 300 && r.status < 400) {
    let lands = "unparseable";
    try {
      lands = new URL(r.location ?? "", `${base}/`).origin;
    } catch {
      // stays "unparseable"
    }
    fail.push(`${r.status} to ${JSON.stringify(r.location)} (browser lands on ${lands})`);
  } else if (r.status !== 404 && r.status !== 400) fail.push(`answered ${r.status}, wanted 404 or 400`);
  return fail;
}

// Same-origin floors: an inner double slash and an encoded escape further in still get their one canonical 301.
const SAME_ORIGIN_FLOORS: { path: string; to: string }[] = [
  { path: "/x//evil.example", to: "/x//evil.example/" },
  { path: "/About-Us", to: "/about-us/" },
];

// Stored targets: every row is a site path or an absolute https URL (data-model.md 4.16), never a scheme-relative form.
export function judgeTargets(list: Row[]): string[] {
  return list.filter((r) => r.status_code !== 410 && !isSafeLocation(r.to_path)).map((r) => `${r.from_path} -> ${JSON.stringify(r.to_path)}`);
}

async function offsiteCases(base: string, indexable: boolean): Promise<{ name: string; fail: string[] }[]> {
  const out: { name: string; fail: string[] }[] = [];
  const hosts: (string | undefined)[] = [undefined];
  if (indexable) hosts.push(`www.${new URL(base).host}`);
  for (const host of hosts) {
    for (const t of OFFSITE_PATHS) out.push({ name: `offsite ${host ? `Host ${host} ` : ""}${JSON.stringify(t)}`, fail: judgeOffsite(base, t, await rawGet(base, t, host)) });
  }
  for (const f of SAME_ORIGIN_FLOORS) {
    const r = await rawGet(base, f.path);
    out.push({ name: `same-origin floor ${f.path}`, fail: r.status === 301 && r.location === f.to ? [] : [`answered ${r.status} to ${JSON.stringify(r.location)}, wanted 301 to ${f.to}`] });
  }
  return out;
}

const hasFile = (p: string) => /\/[^/]*\.[a-z0-9]{1,5}$/i.test(p);

// Normalisation and code-rule cases (sections 1 and 2.3), each one hop.
// Off production the sitemap files answer 404 (section 5), so a redirect to them ends there.
const targetStatus = (indexable: boolean, to: string) => (!indexable && /^\/sitemap(?:-[a-z]+)?\.xml$/.test(to) ? 404 : 200);

function extraCases(indexable: boolean, base: string): { path: string; want: Want; host?: string }[] {
  const cases: { path: string; want: Want; host?: string }[] = [
    { path: "/About-Us", want: { status: 301, to: "/about-us/" } },
    { path: "/about-us", want: { status: 301, to: "/about-us/" } },
    { path: "/NL/Diensten/Merkstrategie", want: { status: 301, to: "/nl/diensten/merkstrategie/" } },
    { path: "/nl", want: { status: 301, to: "/nl/" } },
    { path: "/Contact?service=brand-strategy", want: { status: 301, to: "/contact/?service=brand-strategy" } },
    { path: "/Why-Us", want: { status: 301, to: "/about-us/" } },
    { path: "/SITEMAP_INDEX.XML", want: { status: 301, to: "/sitemap.xml", targetStatus: targetStatus(indexable, "/sitemap.xml") } },
    { path: "/blog/page/1/", want: { status: 301, to: "/blog/" } },
    { path: "/nl/blog/page/1/", want: { status: 301, to: "/nl/blog/" } },
    { path: "/wp-admin/", want: { status: 410 } },
    { path: "/wp-login.php", want: { status: 410 } },
    { path: "/xmlrpc.php", want: { status: 410 } },
    { path: "/wp-json/wp/v2/posts", want: { status: 410 } },
    { path: "/feed/", want: { status: 410 } },
    { path: "/comments/feed/", want: { status: 410 } },
    { path: "/case-study/feed/", want: { status: 410 } },
    { path: "/wp-content/uploads/2020/01/never-migrated.jpg", want: { status: 410 } },
    { path: "/about-us/", want: { status: 200 } },
    { path: "/nl/", want: { status: 200 } },
  ];
  if (indexable) {
    const host = new URL(base).host;
    cases.push(
      { path: "/Why-Us", host: `www.${host}`, want: { status: 301, to: `${base}/about-us/` } },
      { path: "/nl/cases/", host: `www.${host}`, want: { status: 301, to: `${base}/nl/cases/` } },
      { path: "/services", host: "bloodline-site.replit.app", want: { status: 301, to: `${base}/services/` } },
    );
  }
  return cases;
}

async function rows(): Promise<Row[]> {
  const { rows: r } = await getPool().query<Row>("select from_path, to_path, status_code from redirects order by from_path");
  return r;
}

// Every table row, plus its uppercase form and (for page paths) its form without the trailing slash.
async function checkRows(base: string, list: Row[], indexable: boolean): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const r of list) {
    const want: Want = r.status_code === 410 ? { status: 410 } : { status: r.status_code, to: r.to_path, targetStatus: targetStatus(indexable, r.to_path) };
    const variants = [r.from_path, r.from_path.toUpperCase()];
    if (!hasFile(r.from_path)) variants.push(r.from_path.replace(/\/$/, ""));
    for (const v of variants) out.set(v, await run(base, want, v));
  }
  return out;
}

async function uploadCase(base: string): Promise<{ path: string; fail: string[] }> {
  // A migrated upload: the stored legacy URL, with its original letter case, must go to the same file under /media/.
  const { rows: m } = await getPool().query<{ legacy_url: string; storage_key: string }>(
    "select legacy_url, storage_key from media where legacy_url like '%/wp-content/uploads/%' and legacy_url ~ '[A-Z]' order by legacy_url limit 1",
  );
  const row = m[0];
  if (!row) return { path: "(none)", fail: ["no migrated upload with uppercase letters in the media table"] };
  const path = new URL(row.legacy_url).pathname;
  return { path, fail: await run(base, { status: 301, to: `/media/${row.storage_key}` }, path) };
}

async function main(): Promise<number> {
  loadRootEnv();
  const args = process.argv.slice(2);
  const base = (args.find((a) => /^https?:\/\//.test(a)) ?? "").replace(/\/$/, "");
  if (!base) {
    console.error("usage: tsx src/check-redirects.ts <base-url> [--indexable] [--self-test]");
    return 2;
  }
  const indexable = args.includes("--indexable");
  if (args.includes("--self-test")) return selfTest(base, indexable);

  const list = await rows();
  let failed = 0;
  let cases = 0;
  const results = await checkRows(base, list, indexable);
  for (const [path, fail] of results) {
    cases++;
    if (fail.length) {
      failed++;
      console.log(`FAIL | row | ${path} | ${fail.join("; ")}`);
    }
  }
  console.log(`rows | ${list.length} rows in the table (${list.filter((r) => r.status_code === 301).length} x 301), ${results.size} requests with variants`);
  for (const c of extraCases(indexable, base)) {
    cases++;
    const fail = await run(base, c.want, c.path, c.host);
    console.log(`${fail.length ? "FAIL" : "ok  "} | ${c.host ? `Host ${c.host} ` : ""}${c.path} | ${c.want.status}${c.want.to ? ` to ${c.want.to}` : ""}${fail.length ? " | " + fail.join("; ") : ""}`);
    failed += fail.length ? 1 : 0;
  }
  for (const c of await offsiteCases(base, indexable)) {
    cases++;
    if (c.fail.length) {
      failed++;
      console.log(`FAIL | ${c.name} | ${c.fail.join("; ")}`);
    }
  }
  console.log(`offsite | ${OFFSITE_PATHS.length * (indexable ? 2 : 1)} unsafe request paths, ${SAME_ORIGIN_FLOORS.length} same-origin floors`);
  const unsafeRows = judgeTargets(list);
  cases++;
  console.log(`${unsafeRows.length ? "FAIL" : "ok  "} | stored targets stay on the site or are absolute https | ${unsafeRows.length ? unsafeRows.join(", ") : `${list.length} rows`}`);
  failed += unsafeRows.length ? 1 : 0;
  const up = await uploadCase(base);
  cases++;
  console.log(`${up.fail.length ? "FAIL" : "ok  "} | upload ${up.path}${up.fail.length ? " | " + up.fail.join("; ") : ""}`);
  failed += up.fail.length ? 1 : 0;
  // Floor: the seeded table holds 64 rows (technical SEO 2.4: 64 x 301).
  cases++;
  if (list.length < 64) {
    failed++;
    console.log(`FAIL | floor | ${list.length} rows, expected at least 64`);
  }
  console.log(failed ? `RESULT FAIL | ${failed} of ${cases} cases` : `RESULT PASS | ${cases} of ${cases} cases`);
  return failed ? 1 : 0;
}

// Known-bad cases: a planted two-hop chain and a dead target in the table, and synthetic answers, must each fail.
async function selfTest(base: string, indexable: boolean): Promise<number> {
  const pool = getPool();
  const planted: Row[] = [
    { from_path: "/b4-planted-chain/", to_path: "/why-us/", status_code: 301 },
    { from_path: "/b4-planted-dead/", to_path: "/b4-no-such-page/", status_code: 301 },
    // An off-site target written straight into the table (the admin refuses it): flagged, and never sent as a Location.
    { from_path: "/b4-planted-offsite/", to_path: "//evil.example/", status_code: 301 },
  ];
  let missed = 0;
  const verdict = (name: string, fail: string[], want: string) => {
    const hit = fail.find((f) => f.includes(want));
    console.log(`${hit ? "caught" : "MISSED"} | ${name} | ${hit ?? fail[0] ?? "no failure"}`);
    missed += hit ? 0 : 1;
  };
  try {
    for (const p of planted) {
      const r = await pool.query("insert into redirects (from_path, to_path, status_code, source, note) values ($1, $2, $3, 'manual', 'check-redirects self-test')", [p.from_path, p.to_path, p.status_code]);
      if (r.rowCount !== 1) throw new Error(`planting ${p.from_path} changed ${r.rowCount} rows`);
    }
    const results = await checkRows(base, await rows(), indexable);
    const failing = [...results].filter(([, f]) => f.length).map(([p]) => p);
    verdict("two-hop chain in the table", results.get("/b4-planted-chain/") ?? [], "target answered 301");
    verdict("dead target in the table", results.get("/b4-planted-dead/") ?? [], "target answered 404");
    verdict("chain also caught in upper case", results.get("/B4-PLANTED-CHAIN/") ?? [], "target answered 301");
    verdict("off-site stored target flagged", judgeTargets(await rows()), "/b4-planted-offsite/");
    const live = await get(`${base}/b4-planted-offsite/`);
    verdict("off-site stored target refused by the server", live.status === 404 && live.location === null ? ["refused with 404"] : [`answered ${live.status} to ${live.location}`], "refused with 404");
    // Only the planted rows (and their variants) may fail: the other rows must still pass.
    const others = failing.filter((p) => !/b4-planted/i.test(p));
    verdict("no other row failed", others.length ? [] : ["others clean"], "others clean");
  } finally {
    const r = await pool.query("delete from redirects where note = 'check-redirects self-test'");
    if (r.rowCount !== planted.length) console.log(`ERROR | removed ${r.rowCount} planted rows, expected ${planted.length}`);
  }
  verdict("302 instead of 301", judge({ status: 301, to: "/a/" }, base, { status: 302, location: "/a/" }, { status: 200, location: null }), "answered 302");
  verdict("wrong location", judge({ status: 301, to: "/a/" }, base, { status: 301, location: "/b/" }, { status: 200, location: null }), "location");
  verdict("gone answered as 404", judge({ status: 410 }, base, { status: 404, location: null }, null), "answered 404");
  // Off-site judge: today's shapes of the open redirect must each fail.
  verdict("scheme-relative Location", judgeOffsite(base, "//evil.example", { status: 301, location: "//evil.example/" }), "browser lands on http://evil.example");
  verdict("backslash Location", judgeOffsite(base, `/${BS}evil.example`, { status: 301, location: `/${BS}evil.example/` }), "browser lands on http://evil.example");
  verdict("same-origin redirect for an unsafe path", judgeOffsite(base, "/%2F%2Fevil.example", { status: 301, location: "/%2f%2fevil.example/" }), "301 to");
  verdict("unsafe path rendered as a page", judgeOffsite(base, "//evil.example/", { status: 200, location: null }), "answered 200");
  verdict("stored target with a backslash", judgeTargets([{ from_path: "/a/", to_path: `/${BS}evil.example/`, status_code: 301 }]), "/a/");
  verdict("stored http target", judgeTargets([{ from_path: "/b/", to_path: "http://evil.example/", status_code: 301 }]), "/b/");
  const DECLARED = 15;
  console.log(missed ? `SELF-TEST FAIL | ${missed} of ${DECLARED} known-bad cases passed` : `SELF-TEST PASS | ${DECLARED} of ${DECLARED} known-bad cases caught`);
  return missed ? 1 : 0;
}

main()
  .then(async (code) => {
    await closeDb();
    process.exit(code);
  })
  .catch(async (e: unknown) => {
    console.log(`ERROR | ${(e as Error).message}`);
    await closeDb();
    process.exit(2);
  });
