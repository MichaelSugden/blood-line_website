import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { sanitizeSvg, SvgRejectedError, sniffUpload } from "@workspace/images";
import { parseCsv, normaliseTarget } from "../src/admin/redirects";
import { csvCell, submissionsCsv } from "../src/admin/submissions";
import { hashPassword, passwordProblem, verifyPassword } from "../src/auth/password";
import { readCookie, sessionCookie } from "../src/auth/sessions";

const svg = (s: string) => new TextDecoder().decode(sanitizeSvg(new TextEncoder().encode(s)).bytes);

test("password rules: length, email, common list; a random one passes", () => {
  assert.equal(passwordProblem("short", "a@b.c"), "too_short");
  assert.equal(passwordProblem("x".repeat(129), "a@b.c"), "too_long");
  assert.equal(passwordProblem("someone@example.com", "someone@example.com"), "same_as_email");
  assert.equal(passwordProblem("password1234", "a@b.c"), "too_common");
  assert.equal(passwordProblem(randomBytes(16).toString("base64url"), "a@b.c"), null);
});

test("password hash: scrypt N=2^17, salted, verifies, flags old parameters for rehash", async () => {
  const pw = randomBytes(16).toString("base64url");
  const h = await hashPassword(pw);
  assert.match(h, /^scrypt\$131072\$8\$1\$[A-Za-z0-9+/=]{22,}\$[A-Za-z0-9+/=]{80,}$/);
  assert.notEqual(h, await hashPassword(pw));
  assert.deepEqual(await verifyPassword(pw, h), { ok: true, needsRehash: false });
  assert.equal((await verifyPassword(`${pw}x`, h)).ok, false);
  const weak = await hashPassword(pw, { N: 1024, r: 8, p: 1 });
  assert.deepEqual(await verifyPassword(pw, weak), { ok: true, needsRehash: true });
});

test("session cookie: __Host- prefix and strict flags; reading picks the named cookie", () => {
  const c = sessionCookie("abc");
  assert.match(c, /^__Host-bl_session=abc; Path=\/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200$/);
  assert.equal(readCookie("a=1; __Host-bl_session=xyz; b=2", "__Host-bl_session"), "xyz");
  assert.equal(readCookie("bl_session=xyz", "__Host-bl_session"), undefined);
});

test("CSV: formula cells get an apostrophe, the value stays, BOM and CRLF", () => {
  for (const v of ["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx"]) assert.equal(csvCell(v), `"'${v}"`);
  assert.equal(csvCell('plain "quoted"'), '"plain ""quoted"""');
  assert.equal(csvCell(null), '""');
  const out = submissionsCsv([{ id: "1", name: "=cmd" }]);
  assert.ok(out.startsWith("\uFEFF\"id\""));
  assert.ok(out.includes(`"'=cmd"`));
  assert.ok(out.endsWith("\r\n"));
});

test("upload sniffing reads the bytes, not the name", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.equal(sniffUpload(png), "png");
  assert.equal(sniffUpload(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])), "jpeg");
  assert.equal(sniffUpload(new TextEncoder().encode('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>')), "svg");
  assert.equal(sniffUpload(new TextEncoder().encode("<html><body>x</body></html>")), null);
  assert.equal(sniffUpload(new TextEncoder().encode("GIF89a")), null);
});

test("SVG sanitiser removes active content and keeps the drawing", () => {
  const out = svg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" onload="x()">
<script>x()</script><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>
<a href="https://evil.example/"><rect width="1" height="1" onclick="x()" style="fill:url(https://evil.example/a)"/></a>
<image xlink:href="https://evil.example/p.png"/><use href="#ok"/><circle r="1" fill="url(#g)"/></svg>`);
  for (const bad of [/<script/i, /onload|onclick/i, /foreignObject/i, /evil\.example/, /<a[\s>]/]) assert.doesNotMatch(out, bad);
  for (const good of [/<rect/, /<circle/, /href="#ok"/, /url\(#g\)/]) assert.match(out, good);
});

test("SVG sanitiser refuses entities and a non-SVG root", () => {
  assert.throws(() => svg(`<!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg">&x;</svg>`), SvgRejectedError);
  assert.throws(() => svg(`<html xmlns="http://www.w3.org/1999/xhtml"/>`), SvgRejectedError);
});

test("redirect targets and CSV import rows", () => {
  assert.equal(normaliseTarget("/About-Us"), "/about-us/");
  assert.equal(normaliseTarget("/contact/?x=1#f"), "/contact/?x=1#f");
  assert.equal(normaliseTarget("https://example.com/a"), "https://example.com/a");
  assert.equal(normaliseTarget("http://example.com/a"), null);
  assert.equal(normaliseTarget("//evil.example/"), null);
  assert.equal(normaliseTarget("javascript:alert(1)"), null);
  // Every form a browser reads as another host is refused (QA-M1); the absolute https form stays allowed on purpose.
  const bs = String.fromCharCode(92);
  for (const t of ["///evil.example/", `/${bs}evil.example`, `/${bs}/evil.example`, "/%2F%2Fevil.example/", "/%2f/evil.example", `/%5C${bs}evil.example`, "/%5cevil.example", "/\t/evil.example", "/\n/evil.example", `https:${bs}${bs}evil.example`, "https://user:pw@evil.example/", "HTTP://evil.example/", "evil.example/"]) {
    assert.equal(normaliseTarget(t), null, JSON.stringify(t));
  }
  assert.equal(normaliseTarget("/x//evil.example"), "/x//evil.example/");
  assert.deepEqual(parseCsv('\uFEFFfrom,to,status\r\n/a/,"/b,c/",301\n\n'), [["from", "to", "status"], ["/a/", "/b,c/", "301"]]);
});
