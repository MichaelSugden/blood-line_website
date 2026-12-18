import assert from "node:assert/strict";
import { test } from "node:test";
import { parseConsent } from "../src/components/consent";
import { matchRoute } from "../src/routes";
import { fromWire, toWire } from "../src/wire";

test("every English fixed path in the sitemap matches its route", () => {
  const table: [string, string][] = [
    ["/", "home"],
    ["/services/", "services"],
    ["/about-us/", "about"],
    ["/about-us/meet-the-team/", "team"],
    ["/case-studies/", "caseStudies"],
    ["/blog/", "blog"],
    ["/contact/", "contact"],
    ["/thank-you/", "thankYou"],
    ["/privacy-policy/", "privacy"],
    ["/terms-of-service/", "terms"],
    ["/nl/", "nlPlaceholder"],
  ];
  for (const [path, id] of table) assert.equal(matchRoute(path).id, id, path);
});

test("item routes take a slug; malformed paths are 404", () => {
  assert.deepEqual(matchRoute("/case-study/foravida/"), { id: "caseStudy", slug: "foravida" });
  assert.deepEqual(matchRoute("/services/brand-strategy/"), { id: "service", slug: "brand-strategy" });
  assert.deepEqual(matchRoute("/blog/website-migration-seo-checklist/"), { id: "post", slug: "website-migration-seo-checklist" });
  for (const bad of ["/services", "/case-study/Foravida/", "/case-study/foravida", "/blog/a/b/", "/case-study/../", "/nope/", "/services/-x/"]) {
    assert.equal(matchRoute(bad).id, "notFound", bad);
  }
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
