import assert from "node:assert/strict";
import { test } from "node:test";
import type { PageData } from "../src/routes";
import { buildHead, jsonLd, robotsValue, scriptJson } from "../src/server/head";
import type { HeadInfo, SiteEnv } from "../src/server/load";

const env: SiteEnv = { siteUrl: "https://example.test", indexable: false, gtmId: null };
const head: HeadInfo = {
  title: "Contact: talk to our specialists | Bloodline",
  description: "Tell us what you want [CONFIRM: to achieve].",
  robots: "index",
  canonicalPath: "/contact/",
  ogType: "website",
  ogImage: null,
  preloadImage: null,
  schema: { type: "contact" },
};
const page = {
  locale: "en",
  path: "/contact/",
  global: { settings: { organizationName: "Bloodline", publicEmail: "info@example.test" }, copy: {} },
  nav: "contact",
  crumbs: [{ name: "Home", href: "/" }, { name: "Contact" }],
  closing: null,
  consent: null,
  gtmId: null,
  year: 2026,
  template: "contact",
} as unknown as PageData;

test("robots: noindex everywhere until SITE_INDEXABLE is true", () => {
  assert.equal(robotsValue(env, head, 200), "noindex, nofollow");
  assert.equal(robotsValue({ ...env, indexable: true }, head, 200), "index, follow, max-image-preview:large");
  assert.equal(robotsValue({ ...env, indexable: true }, { ...head, robots: "noindex" }, 200), "noindex, follow");
  assert.equal(robotsValue({ ...env, indexable: true }, head, 404), "noindex");
});

test("JSON in a script element cannot close the element", () => {
  const out = scriptJson({ x: "</script><script>alert(1)</script>" });
  assert.ok(!out.includes("</script"));
  assert.ok(JSON.stringify({ x: "</script>" }).includes("</script"), "known-bad: plain JSON.stringify would");
});

test("JSON-LD graph: page type, breadcrumb with absolute URLs, last crumb is the page", () => {
  const ld = jsonLd(env, page, head) as { "@graph": Record<string, unknown>[] };
  const types = ld["@graph"].map((n) => n["@type"]);
  assert.deepEqual(types, ["Organization", "WebSite", "ContactPage", "BreadcrumbList"]);
  const crumbs = ld["@graph"][3]!.itemListElement as { item: string }[];
  assert.deepEqual(crumbs.map((c) => c.item), ["https://example.test/", "https://example.test/contact/"]);
  assert.equal(jsonLd(env, page, { ...head, schema: { type: "none" } }), null);
});

test("head: placeholders lose their brackets; canonical only on 200; GTM only with an id and consent", () => {
  const html = buildHead(env, page, head, 200);
  assert.ok(html.includes('content="Tell us what you want to achieve."'));
  assert.ok(!html.includes("[CONFIRM"));
  assert.ok(html.includes('<link rel="canonical" href="https://example.test/contact/" />'));
  assert.ok(!buildHead(env, page, head, 404).includes("canonical"));
  assert.ok(!html.includes("googletagmanager"));
  const withId = { ...page, gtmId: "GTM-ABC1234" } as PageData;
  assert.ok(!buildHead(env, withId, head, 200).includes("googletagmanager"), "no consent yet");
  assert.ok(buildHead(env, { ...withId, consent: { analytics: true } } as PageData, head, 200).includes("googletagmanager"));
  assert.ok(!buildHead(env, { ...page, gtmId: "GTM-1');alert(1)//", consent: { analytics: true } } as PageData, head, 200).includes("googletagmanager"));
});
