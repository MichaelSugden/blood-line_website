import assert from "node:assert/strict";
import { test } from "node:test";
import { CONTENT_SCHEMAS, CONTENT_TYPES, PUBLISH_RULES, richText, richTextWithImages, seoTextProblem } from "@workspace/api-zod";
import { toStored } from "../src/lib/rich-json";
import { graphemes, plain, safeNext } from "../src/lib/utils";
import { emptyRecord, FIELDS, missingFields, publicPath } from "../src/screens/content-config";

const keys = (schema: { shape: Record<string, unknown> } | null) => (schema ? Object.keys(schema.shape).sort() : []);

test("every save schema field has a form field, and no form field is unknown to the schema", () => {
  for (const t of CONTENT_TYPES) {
    const s = CONTENT_SCHEMAS[t];
    assert.deepEqual(FIELDS[t].parent.map((f) => f.name).sort(), keys(s.parent as never), `${t} parent`);
    assert.deepEqual(FIELDS[t].tr.map((f) => f.name).sort(), keys(s.translation as never), `${t} translation`);
  }
});

test("a new record passes the save schema of its type", () => {
  for (const t of CONTENT_TYPES) {
    const rec = emptyRecord(t) as Record<string, unknown>;
    const { translations, ...parent } = rec;
    const s = CONTENT_SCHEMAS[t];
    // Required ids and keys are chosen or typed by the user; the rest must parse.
    const r = s.parent.safeParse(parent);
    const bad = r.success ? [] : r.error.issues.map((i) => String(i.path[0]));
    for (const k of bad) assert.ok(["cardMediaId", "primaryServiceId", "logoMediaId", "labelIds", "serviceIds", "key", "anchor", "countryCode"].includes(k), `${t}.${k}`);
    if (!s.translation) continue;
    for (const tr of Object.values(translations as object)) {
      const rt: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } } = s.translation.safeParse(tr);
      const badTr: string[] = rt.success ? [] : (rt.error?.issues ?? []).map((i) => String(i.path[0]));
      for (const k of badTr) assert.equal(k, "slug", `${t} translation ${k}`);
    }
  }
});

test("missing fields follow the shared publish rules", () => {
  const all = missingFields("services", {});
  const rule = PUBLISH_RULES.services;
  assert.deepEqual(all.sort(), [...rule.tr, ...rule.rich, ...rule.lists].sort());
  const full = {
    slug: "a",
    name: "a",
    shortName: "a",
    subtitle: "a",
    summary: "a",
    formLabel: "a",
    metaTitle: "a",
    metaDescription: "a",
    intro: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] },
    keyServices: [{ title: "a", text: "b" }],
    processSteps: [{ title: "a", text: "b" }],
  };
  assert.deepEqual(missingFields("services", full), []);
  assert.deepEqual(missingFields("services", { ...full, keyServices: [{ title: "a", text: " " }] }), ["keyServices"]);
});

test("toStored keeps only what the rich text schema allows", () => {
  const editor = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2, ifNotConfirmed: null, showWhen: null }, content: [{ type: "text", text: "Title" }] },
      {
        type: "paragraph",
        attrs: { ifNotConfirmed: null, ifNoneConfirmed: null, showWhen: { postSlug: "a-post" } },
        content: [
          { type: "text", text: "Link", marks: [{ type: "link", attrs: { href: "/contact/", target: null, rel: null, class: null } }] },
          { type: "text", text: " bold", marks: [{ type: "bold" }] },
        ],
      },
      { type: "bulletList", content: [{ type: "listItem", attrs: { ifNotConfirmed: null }, content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }] }] },
      { type: "orderedList", attrs: { start: 1, type: null }, content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "b" }] }] }] },
      {
        type: "table",
        content: [{ type: "tableRow", content: [{ type: "tableHeader", attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null }, content: [{ type: "paragraph" }] }] }],
      },
    ],
  };
  const stored = toStored(editor);
  const r = richText.safeParse(stored);
  assert.ok(r.success, JSON.stringify(r.error?.issues));
  // Known bad: the raw editor JSON is refused by the same schema, so the check above can fail.
  assert.equal(richText.safeParse(editor).success, false);
  const img = toStored({ type: "doc", content: [{ type: "image", attrs: { mediaId: "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b" } }] });
  assert.ok(richTextWithImages.safeParse(img).success);
  assert.deepEqual(toStored({ type: "doc", content: [{ type: "paragraph" }] }), { type: "doc", content: [] });
});

test("SEO text rule refuses dash punctuation, curly quotes and the title separator", () => {
  const bad: [string, "title" | "description"][] = [
    ["Brand \u2014 strategy", "title"],
    ["Brand \u2013 strategy", "title"],
    ["Brand - strategy", "description"],
    ["Brand -- strategy", "description"],
    ["\u201cQuoted\u201d", "description"],
    ["It\u2019s", "title"],
    ["Services | Bloodline", "title"],
  ];
  const good: [string, "title" | "description"][] = [
    ["Brand strategy, built to last", "title"],
    ["Well-known e-commerce teams", "title"],
    ["Prices from 10-20 days", "description"],
    ['Plain "straight" quotes', "description"],
    ["A | in a description is allowed", "description"],
  ];
  for (const [s, k] of bad) assert.equal(seoTextProblem(s, k), "invalid_characters", s);
  for (const [s, k] of good) assert.equal(seoTextProblem(s, k), null, s);
});

test("character counts measure the visible text", () => {
  assert.equal(graphemes("caf\u00e9"), 4);
  assert.equal(plain("Founded in [CONFIRM: 2013]"), "Founded in 2013");
});

test("sign-in only follows admin paths", () => {
  assert.equal(safeNext("/content/posts"), "/content/posts");
  assert.equal(safeNext("//evil.example"), "/");
  assert.equal(safeNext("https://evil.example"), "/");
  assert.equal(safeNext("/\\evil"), "/");
  assert.equal(safeNext(null), "/");
});

test("preview links point at the public page of the item", () => {
  assert.equal(publicPath("services", "nl", { slug: "branding" }), "/nl/diensten/branding/");
  assert.equal(publicPath("posts", "en", { slug: "" }), null);
  assert.equal(publicPath("team-members", "en", undefined), "/about-us/meet-the-team/");
});
