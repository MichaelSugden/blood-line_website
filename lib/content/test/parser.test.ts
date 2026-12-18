import assert from "node:assert/strict";
import { test } from "node:test";
import { CopyParseError, graphemeLength, parseCopyFile } from "../src/copy/parser";

const header = [
  "# Test | English copy",
  "",
  "- Page ID: P99",
  "- Template: T1 Test",
  "- URL: `/test/`",
  "- Primary keyword: none",
  "- Secondary keywords used: none",
  "- Title: `Test page | Bloodline` (21 characters)",
  "- Meta description: `A test page.` (12 characters)",
  "- Status: test",
  "",
  "## 1. Section",
  "",
].join("\n");

test("a shipping line becomes a keyed record", () => {
  const file = parseCopyFile("test.md", `${header}- [fixed] Heading (h1): Hello **there**\n`);
  assert.equal(file.lines.length, 1);
  const [line] = file.lines;
  assert.deepEqual([line!.field, line!.element, line!.tag, line!.text, line!.section], ["fixed", "Heading", "h1", "Hello **there**", "1"]);
});

test("a malformed shipping line fails with its line number", () => {
  assert.throws(() => parseCopyFile("test.md", `${header}- [fixed] Heading: no tag\n`), (e: unknown) => e instanceof CopyParseError && e.line === 13);
});

test("an unclosed placeholder fails", () => {
  assert.throws(() => parseCopyFile("test.md", `${header}- [fixed] Line (p): Up [CONFIRM: 38%\n`), CopyParseError);
});

test("a stated character count must match", () => {
  const wrong = header.replace("(21 characters)", "(20 characters)");
  assert.throws(() => parseCopyFile("test.md", `${wrong}- [fixed] Heading (h1): Hi\n`), CopyParseError);
});

test("graphemes count as one character each", () => {
  assert.equal(graphemeLength("Chandr\u00e9"), 7);
  assert.equal(graphemeLength("Chandre\u0301"), 7);
});
