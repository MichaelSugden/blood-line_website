import assert from "node:assert/strict";
import { test } from "node:test";
import { counterparts, hreflangSet, type SiteUrl } from "@workspace/content";
import { robotsTxt, sitemapFor, sitemapIndex } from "../src/server/machine";

const d = new Date("2026-12-15T10:00:00Z");
const urls: SiteUrl[] = [
  { group: "fixed:home", locale: "en", path: "/", indexable: true, lastmod: d },
  { group: "fixed:home", locale: "nl", path: "/nl/", indexable: true, lastmod: d },
  { group: "fixed:thankYou", locale: "en", path: "/thank-you/", indexable: false, lastmod: d },
  { group: "fixed:thankYou", locale: "nl", path: "/nl/bedankt/", indexable: false, lastmod: d },
  { group: "post:b2", locale: "nl", path: "/nl/blog/verschil-seo-en-sea/", indexable: true, lastmod: d },
  { group: "post:b3", locale: "en", path: "/blog/nearshore-vs-offshore-development/", indexable: true, lastmod: d },
];

test("hreflang sets only for pairs where both pages are indexable", () => {
  assert.deepEqual(hreflangSet(urls, "fixed:home")?.map((u) => u.path), ["/", "/nl/"]);
  assert.equal(hreflangSet(urls, "fixed:thankYou"), null);
  assert.equal(hreflangSet(urls, "post:b2"), null);
  assert.deepEqual(counterparts(urls, "fixed:thankYou", "en").map((u) => u.path), ["/nl/bedankt/"]);
  assert.deepEqual(counterparts(urls, "post:b2", "nl"), []);
});

test("sitemaps: indexable pages of one language, alternates only on pairs, no x-default on a single-language post", () => {
  const nl = sitemapFor("https://example.test", urls, "nl");
  assert.equal(nl.match(/<url>/g)?.length, 2);
  assert.ok(!nl.includes("bedankt"));
  const post = nl.slice(nl.indexOf("verschil-seo-en-sea") - 40);
  assert.ok(!post.includes("xhtml:link"), "a Dutch-only post has no alternates");
  assert.ok(nl.includes('<xhtml:link rel="alternate" hreflang="x-default" href="https://example.test/" />'));
  assert.ok(nl.includes("<lastmod>2026-12-15</lastmod>"));
  const index = sitemapIndex("https://example.test", urls);
  assert.deepEqual([...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]), ["https://example.test/sitemap-en.xml", "https://example.test/sitemap-nl.xml"]);
});

test("robots.txt: open with no sitemap off production; production blocks admin and api and names the sitemap", () => {
  assert.equal(robotsTxt("https://x.test", false), "User-agent: *\nAllow: /\n");
  assert.ok(!robotsTxt("https://x.test", false).includes("Disallow: /\n"));
  assert.equal(robotsTxt("https://x.test", true), "User-agent: *\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: https://x.test/sitemap.xml\n");
});
