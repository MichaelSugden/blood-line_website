import assert from "node:assert/strict";
import { test } from "node:test";
import { codeRule, legacyUploadPath, needsHostFix, normalisePath } from "../src/server/redirects";

test("normaliser: lowercase and trailing slash, files and system paths keep their form", () => {
  assert.equal(normalisePath("/Why-Us"), "/why-us/");
  assert.equal(normalisePath("/about-us/"), "/about-us/");
  assert.equal(normalisePath("/nl/Diensten"), "/nl/diensten/");
  assert.equal(normalisePath("/"), "/");
  assert.equal(normalisePath("/sitemap_index.xml"), "/sitemap_index.xml");
  assert.equal(normalisePath("/Page-Sitemap.XML"), "/page-sitemap.xml");
  for (const p of ["/assets/index-AbC.js", "/media/dev/media/x.avif", "/fonts/a.woff2", "/design/logo.png", "/api/healthz", "/admin", "/admin/Users"]) {
    assert.equal(normalisePath(p), null, p);
  }
  // Known-bad shape: a normaliser that slashes every path would never match the old sitemap file rows.
  assert.notEqual(normalisePath("/sitemap_index.xml"), "/sitemap_index.xml/");
});

test("code rules: WordPress system paths and feeds are gone, uploads are looked up, blog page 1 moves", () => {
  for (const p of ["/wp-admin/", "/wp-admin/edit.php", "/wp-login.php", "/xmlrpc.php", "/wp-json/wp/v2/posts/", "/feed/", "/comments/feed/", "/blog/feed/"]) {
    assert.deepEqual(codeRule(p), { kind: "gone" }, p);
  }
  assert.deepEqual(codeRule("/wp-content/uploads/2026/01/logo.png"), { kind: "upload", path: "/wp-content/uploads/2026/01/logo.png" });
  assert.deepEqual(codeRule("/blog/page/1/"), { kind: "moved", to: "/blog/" });
  assert.deepEqual(codeRule("/nl/blog/page/1/"), { kind: "moved", to: "/nl/blog/" });
  for (const p of ["/", "/about-us/", "/blog/page/2/", "/nl/blog/feedback/"]) assert.equal(codeRule(p), null, p);
  assert.equal(legacyUploadPath("https://bloodline.agency/wp-content/uploads/2026/01/Logo2-Medium.png"), "/wp-content/uploads/2026/01/logo2-medium.png");
  assert.equal(legacyUploadPath("not a url"), null);
});

test("host fix: www and the platform address go to SITE_URL; plain http only behind an https origin", () => {
  const site = "https://bloodline.agency";
  assert.equal(needsHostFix(site, "www.bloodline.agency", undefined), true);
  assert.equal(needsHostFix(site, "bloodline-site.replit.app", undefined), true);
  assert.equal(needsHostFix(site, "bloodline.agency", "https"), false);
  assert.equal(needsHostFix(site, "bloodline.agency", "http"), true);
  // The last entry is the one the proxy set; a client-sent first entry is ignored.
  assert.equal(needsHostFix(site, "bloodline.agency", "http, https"), false);
  assert.equal(needsHostFix("http://localhost:3001", "localhost:3001", "http"), false);
  assert.equal(needsHostFix("http://localhost:3001", "www.localhost:3001", undefined), true);
});
