import assert from "node:assert/strict";
import { test } from "node:test";
import { confirmHtml, confirmPlain } from "../src/rich-text/confirm";
import { applyLink, parseInline } from "../src/rich-text/inline";
import { renderRichText, safeHref } from "../src/rich-text/render";
import type { Doc, Inline } from "../src/rich-text/types";

const t = (text: string): Inline => ({ type: "text", text });
const p = (text: string, attrs?: object): Doc["content"][number] => ({ type: "paragraph", attrs, content: [t(text)] }) as never;
const doc = (...content: Doc["content"]): Doc => ({ type: "doc", content });

test("text is escaped", () => {
  assert.equal(renderRichText(doc(p(`<script>alert("x")</script> & co`))), "<p>&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co</p>");
});

test("placeholders render as marked values, never with brackets", () => {
  assert.equal(confirmHtml("Up [CONFIRM: 38%] in [CONFIRM: 2023]"), "Up <span data-confirm>38%</span> in <span data-confirm>2023</span>");
  assert.equal(confirmPlain("Up [CONFIRM: 38%]"), "Up 38%");
  assert.equal(renderRichText(doc(p("Grew [CONFIRM: <b>]"))), "<p>Grew <span data-confirm>&lt;b&gt;</span></p>");
});

test("fallback mode ships the stored fallback or leaves the block out", () => {
  const withFallback = p("Traffic rose [CONFIRM: 38%].", { ifNotConfirmed: [t("Traffic rose.")] });
  const without = p("Revenue doubled to [CONFIRM: 2m].");
  const plain = p("No figures here.");
  const d = doc(withFallback, without, plain);
  assert.equal(renderRichText(d, { confirm: "fallback" }), "<p>Traffic rose.</p><p>No figures here.</p>");
  assert.match(renderRichText(d), /data-confirm/);
});

test("a paragraph replaces an emptied list only in fallback mode", () => {
  const list = { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [t("[CONFIRM: 12] stores")] }] }] };
  const d = doc(list as never, p("Sold at [CONFIRM: 12] retailers.", { ifNoneConfirmed: [t("Sold at retailers.")] }));
  assert.equal(renderRichText(d, { confirm: "fallback" }), "<p>Sold at retailers.</p>");
  assert.equal(renderRichText(d), "<ul><li><span data-confirm>12</span> stores</li></ul><p>Sold at <span data-confirm>12</span> retailers.</p>");
});

test("lines tied to a post show only while it is published", () => {
  const d = doc(p("Read the checklist.", { showWhen: { postSlug: "seo-checklist" } }));
  assert.equal(renderRichText(d), "");
  assert.equal(renderRichText(d, { isPostPublished: (s) => s === "seo-checklist" }), "<p>Read the checklist.</p>");
});

test("links keep only safe targets", () => {
  assert.equal(safeHref("/services/"), "/services/");
  assert.equal(safeHref("//evil.test/"), undefined);
  assert.equal(safeHref("javascript:alert(1)"), undefined);
  assert.equal(safeHref("mailto:info@bloodline.agency"), "mailto:info@bloodline.agency");
  const linked = applyLink(parseInline("See **our** services page."), "services page", "/services/");
  assert.equal(renderRichText(doc({ type: "paragraph", content: linked })), '<p>See <strong>our</strong> <a href="/services/">services page</a>.</p>');
  const bad: Inline[] = [{ type: "text", text: "x", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }];
  assert.equal(renderRichText(doc({ type: "paragraph", content: bad })), "<p>x</p>");
});

test("a link text that is missing or repeated is an error", () => {
  assert.throws(() => applyLink(parseInline("No match here."), "services", "/services/"));
  assert.throws(() => applyLink(parseInline("one, one"), "one", "/x/"));
});

test("tables drop unconfirmed rows in fallback mode and vanish when empty", () => {
  const cell = (type: "tableCell" | "tableHeader", text: string) => ({ type, content: [{ type: "paragraph", content: [t(text)] }] });
  const row = (...cells: object[]) => ({ type: "tableRow", content: cells });
  const table = { type: "table", content: [row(cell("tableHeader", "Metric"), cell("tableHeader", "Result")), row(cell("tableHeader", "Clicks"), cell("tableCell", "[CONFIRM: +38%]"))] };
  assert.match(renderRichText(doc(table as never)), /<th scope="col">Metric<\/th>.*<th scope="row">Clicks<\/th>/);
  assert.equal(renderRichText(doc(table as never), { confirm: "fallback" }), "");
});
