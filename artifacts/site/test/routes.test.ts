import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConsent } from "../src/components/consent";
import { blogPagePath, matchRoute } from "../src/routes";
import { fromWire, toWire } from "../src/wire";

test("every fixed path in both languages matches its route and locale", () => {
  const table: [string, string, string][] = [
    ["/", "home", "en"],
    ["/services/", "services", "en"],
    ["/about-us/", "about", "en"],
    ["/about-us/meet-the-team/", "team", "en"],
    ["/case-studies/", "caseStudies", "en"],
    ["/blog/", "blog", "en"],
    ["/contact/", "contact", "en"],
    ["/thank-you/", "thankYou", "en"],
    ["/privacy-policy/", "privacy", "en"],
    ["/terms-of-service/", "terms", "en"],
    ["/nl/", "home", "nl"],
    ["/nl/diensten/", "services", "nl"],
    ["/nl/over-ons/", "about", "nl"],
    ["/nl/over-ons/team/", "team", "nl"],
    ["/nl/cases/", "caseStudies", "nl"],
    ["/nl/blog/", "blog", "nl"],
    ["/nl/contact/", "contact", "nl"],
    ["/nl/bedankt/", "thankYou", "nl"],
    ["/nl/privacybeleid/", "privacy", "nl"],
    ["/nl/voorwaarden/", "terms", "nl"],
  ];
  for (const [path, id, locale] of table) {
    const r = matchRoute(path);
    assert.equal(r.id, id, path);
    assert.equal(r.locale, locale, path);
  }
});

test("item routes take a slug in each language; malformed paths are 404 in the path's language", () => {
  assert.deepEqual(matchRoute("/case-study/foravida/"), { id: "caseStudy", locale: "en", slug: "foravida" });
  assert.deepEqual(matchRoute("/services/brand-strategy/"), { id: "service", locale: "en", slug: "brand-strategy" });
  assert.deepEqual(matchRoute("/blog/website-migration-seo-checklist/"), { id: "post", locale: "en", slug: "website-migration-seo-checklist" });
  assert.deepEqual(matchRoute("/nl/cases/foravida/"), { id: "caseStudy", locale: "nl", slug: "foravida" });
  assert.deepEqual(matchRoute("/nl/diensten/merkstrategie/"), { id: "service", locale: "nl", slug: "merkstrategie" });
  assert.deepEqual(matchRoute("/nl/blog/verschil-seo-en-sea/"), { id: "post", locale: "nl", slug: "verschil-seo-en-sea" });
  for (const bad of ["/services", "/case-study/Foravida/", "/case-study/foravida", "/blog/a/b/", "/case-study/../", "/nope/", "/services/-x/"]) {
    assert.deepEqual(matchRoute(bad), { id: "notFound", locale: "en" }, bad);
  }
  for (const bad of ["/nl/diensten", "/nl/cases/a/b/", "/nl/nope/", "/nl/case-study/foravida/"]) {
    assert.deepEqual(matchRoute(bad), { id: "notFound", locale: "nl" }, bad);
  }
});

test("blog pages use the path form; page 1 and malformed numbers are not routes", () => {
  assert.deepEqual(matchRoute("/blog/page/2/"), { id: "blog", locale: "en", page: 2 });
  assert.deepEqual(matchRoute("/nl/blog/page/3/"), { id: "blog", locale: "nl", page: 3 });
  assert.deepEqual(matchRoute("/blog/"), { id: "blog", locale: "en", page: 1 });
  for (const bad of ["/blog/page/0/", "/blog/page/02/", "/blog/page/x/", "/blog/page/2"]) assert.equal(matchRoute(bad).id === "blog", false, bad);
  assert.equal(blogPagePath("nl", 1), "/nl/blog/");
  assert.equal(blogPagePath("nl", 2), "/nl/blog/page/2/");
});

test("consent cookie: only a1 and a0 are read", () => {
  assert.deepEqual(parseConsent("x=1; bl_consent=a1"), { analytics: true });
  assert.deepEqual(parseConsent("bl_consent=a0"), { analytics: false });
  for (const bad of [undefined, "", "bl_consent=a2", "bl_consent=a1x", "xbl_consent=a1"]) assert.equal(parseConsent(bad), null, String(bad));
});

test("page data never carries bracketed placeholders, and reads back unchanged", () => {
  const data = { a: "Open [CONFIRM: Monday] till [CONFIRM: 17:00]", list: ["[CONFIRM: x]"], n: 3, none: null };
  const wire = toWire(data);
  assert.ok(!JSON.stringify(wire).includes("[CONFIRM"));
  assert.equal(fromWire(wire.a), data.a);
  assert.equal(wire.n, 3);
  assert.equal(wire.none, null);
  // Known-bad: the stored form itself fails the same assertion.
  assert.ok(JSON.stringify(data).includes("[CONFIRM"));
});
