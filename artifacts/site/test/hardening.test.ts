import assert from "node:assert/strict";
import { test } from "node:test";
import { isSafeLocation, isUnsafePath, normalisePath } from "@workspace/content";
import { clickEvent } from "../src/analytics";
import { buildHead, NOSCRIPT_CSS } from "../src/server/head";
import { firstUse, leadCookieValue, readLead } from "../src/server/lead";
import { addNonce, hstsValue, NOSCRIPT_STYLE_HASH, siteCsp } from "../src/server/security";
import { requestUrl } from "../src/routes";
import { slotToken, toWire } from "../src/wire";

const BS = String.fromCharCode(92);

test("open redirect (QA-M1): request paths a browser reads as another host are unsafe and never normalised", () => {
  const bad = ["//evil.example", "//evil.example/", "///evil.example/x", "//EVIL.example/", `/${BS}evil.example`, `/${BS}/evil.example`, "/%2F%2Fevil.example", "/%2fevil.example", "/%5Cevil.example", "/%5c%5cevil.example", "/\t/evil.example", "/\n/evil.example", "/a\tb", "evil.example", ""];
  for (const p of bad) {
    assert.equal(isUnsafePath(p), true, JSON.stringify(p));
    assert.equal(normalisePath(p), null, JSON.stringify(p));
  }
  // Floor: ordinary paths, encoded ones in the middle and a double slash after the first segment stay usable.
  for (const p of ["/", "/About-Us", "/nl/diensten", "/x//y", "/a%20b", "/sitemap_index.xml"]) assert.equal(isUnsafePath(p), false, p);
  assert.equal(normalisePath("/About-Us"), "/about-us/");
});

test("open redirect (QA-M1): only site paths, the site's own origin or absolute https URLs are sent as Location", () => {
  const site = "http://localhost:3100";
  for (const ok of ["/about-us/", "/contact/?service=x#f", "/media/a/b.avif", `${site}/about-us/`, "https://bloodline.agency/x/", "https://www.linkedin.com/company/x"]) {
    assert.equal(isSafeLocation(ok, site), true, ok);
  }
  for (const bad of ["//evil.example/", "///evil.example/", `/${BS}evil.example/`, "/%2f%2fevil.example/", "/\t/evil.example", "http://evil.example/", `${site}//evil.example/`, "javascript:alert(1)", `https:${BS}${BS}evil.example`, "https://u:p@evil.example/", "evil.example"]) {
    assert.equal(isSafeLocation(bad, site), false, JSON.stringify(bad));
  }
  // The page router reads "//host/x" as a path on this site, never as another host.
  assert.equal(requestUrl("//evil.example/").host, "localhost");
  assert.equal(requestUrl("//evil.example/").pathname, "//evil.example/");
});

test("CSP (QA-M2): nonce scripts, GTM hosts only when enabled, no inline styles but the noscript hash, no framing", () => {
  const off = siteCsp({ nonce: "abc", gtm: false });
  const on = siteCsp({ nonce: "abc", gtm: true });
  assert.match(off, /script-src 'self' 'nonce-abc';/);
  assert.doesNotMatch(off, /google|doubleclick|unsafe/);
  assert.match(on, /script-src 'self' 'nonce-abc' https:\/\/www\.googletagmanager\.com;/);
  assert.match(on, /connect-src 'self' https:\/\/\*\.google-analytics\.com/);
  // Google Signals and audience hits (QA2-m1): the collect host and google.com in connect-src and img-src.
  for (const d of ["connect-src", "img-src"]) {
    const v = on.split("; ").find((x) => x.startsWith(`${d} `)) ?? "";
    for (const host of ["https://*.g.doubleclick.net", "https://*.google.com", "https://*.google.nl"]) assert.ok(v.split(" ").includes(host), `${d} lacks ${host}`);
  }
  for (const csp of [off, on]) {
    assert.match(csp, /frame-ancestors 'none'/);
    assert.match(csp, /object-src 'none'/);
    assert.match(csp, /base-uri 'none'/);
    assert.ok(csp.includes(`style-src 'self' ${NOSCRIPT_STYLE_HASH}`));
  }
  assert.ok(NOSCRIPT_STYLE_HASH.startsWith("'sha256-") && NOSCRIPT_CSS.includes(".v2-consent"));
  const html = '<script type="module" src="/a.js"></script><script>x()</script><script type="application/json" id="__DATA__">{}</script><script type="application/ld+json">{}</script>';
  const out = addNonce(html, "n1");
  assert.equal(out.match(/nonce="n1"/g)?.length, 2);
  assert.match(out, /<script type="application\/json" id="__DATA__">/);
  assert.match(out, /<script type="application\/ld\+json">/);
});

test("HSTS (QA-M2): only for an https SITE_URL with HSTS=on", () => {
  assert.equal(hstsValue("https://bloodline.agency", { HSTS: "on" }), "max-age=31536000");
  assert.equal(hstsValue("https://bloodline.agency", {}), null);
  assert.equal(hstsValue("https://bloodline.agency", { HSTS: "true" }), null);
  assert.equal(hstsValue("http://localhost:3000", { HSTS: "on" }), null);
});

test("generate_lead flag (QA-M3): signed, expiring, one use; no personal data", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const lead = { formLanguage: "nl" as const, serviceTopic: "brand-strategy", sourcePath: "/nl/contact/" };
  const v = leadCookieValue("s1", lead, "id-1", now);
  assert.deepEqual(readLead("s1", v, now + 1000), { lead, id: "id-1" });
  assert.equal(readLead("s2", v, now), null, "other secret");
  assert.equal(readLead("s1", v, now + 601_000), null, "expired");
  const [body, sig] = v.split(".");
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body!, "base64url").toString()), t: "other" })).toString("base64url");
  assert.equal(readLead("s1", `${forged}.${sig}`, now), null, "changed body");
  assert.equal(readLead("s1", undefined, now), null);
  assert.equal(firstUse("id-x", now), true);
  assert.equal(firstUse("id-x", now), false);
  assert.doesNotMatch(Buffer.from(body!, "base64url").toString(), /@|name|email|company|message/i);
});

test("click events (QA-M3): event names only, never the address", () => {
  assert.deepEqual(clickEvent("mailto:hello@bloodline.agency", null, false), { event: "click_email" });
  assert.deepEqual(clickEvent("https://www.linkedin.com/company/x", null, false), { event: "click_linkedin" });
  assert.deepEqual(clickEvent("/nl/", "nl", true), { event: "click_language_switch", language: "nl" });
  assert.equal(clickEvent("/contact/", null, false), null);
  assert.equal(clickEvent("https://notlinkedin.com/x", null, false), null);
  assert.doesNotMatch(JSON.stringify(clickEvent("mailto:a@b.c", null, false)), /@/);
});

test("template slots (QA-m7): copy lines go to the page data with opaque tokens; database text is left alone", () => {
  const copy = { text: "Meet the {label name} team", html: "Meet the {label name} team" };
  const db = { name: "Uses {braces} in a title", html: "<p>{x}</p>", text: "{y}", id: "1" };
  const wire = toWire({ copy, db });
  for (const v of [wire.copy.text, wire.copy.html]) assert.doesNotMatch(v, /[{}]|label name/);
  assert.equal(wire.copy.text, `Meet the ${slotToken("label name")} team`);
  assert.deepEqual(wire.db, db);
  assert.equal(slotToken("label name"), slotToken("label name"));
  assert.notEqual(slotToken("label name"), slotToken("service name"));
});

test("generate_lead in the head: only with consent, only on the thank-you page, only the three values", () => {
  const env = { siteUrl: "https://bloodline.agency", indexable: true, gtmId: "GTM-TEST000" };
  const head = { title: "T", description: "D", robots: "noindex", canonicalPath: "/thank-you/", ogType: "website", ogImage: null, preloadImage: null, schema: { type: "none" }, alternates: null } as const;
  const page = (template: string, analytics: boolean | null) => ({ template, gtmId: env.gtmId, global: { settings: {} }, consent: analytics === null ? null : { analytics }, locale: "en" }) as never;
  const lead = { formLanguage: "en" as const, serviceTopic: "brand-strategy", sourcePath: "/contact/" };
  const yes = buildHead(env, page("thankYou", true), head as never, 200, lead);
  assert.equal(yes.match(/generate_lead/g)?.length, 1);
  assert.match(yes, /"form_language":"en","service_topic":"brand-strategy","source_path":"\/contact\/"/);
  assert.doesNotMatch(buildHead(env, page("thankYou", false), head as never, 200, lead), /generate_lead/);
  assert.doesNotMatch(buildHead(env, page("thankYou", null), head as never, 200, lead), /generate_lead/);
  assert.doesNotMatch(buildHead(env, page("home", true), head as never, 200, lead), /generate_lead/);
  assert.doesNotMatch(buildHead(env, page("thankYou", true), head as never, 200, null), /generate_lead/);
  assert.doesNotMatch(buildHead({ ...env, indexable: false }, page("thankYou", true), head as never, 200, lead), /generate_lead/);
});
