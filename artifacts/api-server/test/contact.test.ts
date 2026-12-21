import assert from "node:assert/strict";
import { test } from "node:test";
import { appSecret, checkToken, clientIp, ipHash, issueToken, proxyCountProps, proxyHops, SecretConfigError, TOKEN_MAX_AGE_MS } from "../src/contact/security";

const SECRET = "s".repeat(32);
const T0 = 1_800_000_000_000;

test("form token: valid, other language, forged, expired, malformed", () => {
  const t = issueToken(SECRET, "en", T0);
  assert.deepEqual(checkToken(SECRET, t, "en", T0 + 5000), { ok: true, ageMs: 5000 });
  assert.deepEqual(checkToken(SECRET, t, "nl", T0 + 5000), { ok: false, reason: "forged" });
  assert.deepEqual(checkToken("t".repeat(32), t, "en", T0 + 5000), { ok: false, reason: "forged" });
  const moved = t.replace(String(T0), String(T0 + 1));
  assert.deepEqual(checkToken(SECRET, moved, "en", T0 + 5000), { ok: false, reason: "forged" });
  assert.deepEqual(checkToken(SECRET, t, "en", T0 + TOKEN_MAX_AGE_MS + 1), { ok: false, reason: "expired" });
  assert.deepEqual(checkToken(SECRET, t, "en", T0 - 120_000), { ok: false, reason: "expired" });
  assert.deepEqual(checkToken(SECRET, undefined, "en", T0), { ok: false, reason: "missing" });
  assert.deepEqual(checkToken(SECRET, `${t}x`, "en", T0), { ok: false, reason: "malformed" });
});

test("client address: Nth entry from the right, never the first", () => {
  assert.equal(clientIp("198.51.100.7, 203.0.113.9", "10.0.0.1", 1), "203.0.113.9");
  assert.equal(clientIp("198.51.100.7, 203.0.113.9", "10.0.0.1", 2), "198.51.100.7");
  assert.equal(clientIp("203.0.113.9", "10.0.0.1", 2), "10.0.0.1");
  assert.equal(clientIp("198.51.100.7, 203.0.113.9", "10.0.0.1", 0), "10.0.0.1");
  assert.equal(clientIp(undefined, "::ffff:127.0.0.1", 1), "127.0.0.1");
  assert.equal(clientIp("not-an-ip", "10.0.0.1", 1), "10.0.0.1");
  assert.equal(clientIp(["198.51.100.7", "2001:DB8::1"], "10.0.0.1", 1), "2001:db8::1");
});

test("LOG_PROXY_COUNT: off unless 1; then the number of entries and no address", () => {
  for (const v of [undefined, "", "0", "true"]) assert.equal(proxyCountProps({ LOG_PROXY_COUNT: v }), undefined);
  const count = proxyCountProps({ LOG_PROXY_COUNT: "1" })!;
  assert.deepEqual(count(undefined), { forwardedEntries: 0 });
  assert.deepEqual(count("203.0.113.9"), { forwardedEntries: 1 });
  assert.deepEqual(count("198.51.100.7, 198.51.100.8,, 203.0.113.9"), { forwardedEntries: 3 });
  assert.deepEqual(count(["198.51.100.7", "2001:db8::1, 203.0.113.9"]), { forwardedEntries: 3 });
});

test("IP hash is keyed and never the address", () => {
  const h = ipHash(SECRET, "203.0.113.9");
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.notEqual(h, ipHash("t".repeat(32), "203.0.113.9"));
});

test("APP_SECRET and TRUST_PROXY_HOPS", () => {
  assert.throws(() => appSecret({}, true), SecretConfigError);
  assert.throws(() => appSecret({ APP_SECRET: "short" }, true), SecretConfigError);
  assert.throws(() => appSecret({ APP_SECRET: "short" }, false), SecretConfigError);
  assert.deepEqual(appSecret({ APP_SECRET: SECRET }, true), { secret: SECRET, generated: false });
  assert.equal(appSecret({}, false).generated, true);
  assert.equal(proxyHops({}), 1);
  assert.equal(proxyHops({ TRUST_PROXY_HOPS: "0" }), 0);
  assert.throws(() => proxyHops({ TRUST_PROXY_HOPS: "-1" }), SecretConfigError);
});
