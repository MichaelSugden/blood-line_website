import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

export class SecretConfigError extends Error {}

// APP_SECRET signs the form token and keys the IP hash. Production refuses to start without a long one; development
// falls back to a random secret per process (tokens then end with a restart).
export function appSecret(env: NodeJS.ProcessEnv, production: boolean): { secret: string; generated: boolean } {
  const s = env.APP_SECRET?.trim() ?? "";
  if (s.length >= 32) return { secret: s, generated: false };
  if (production) throw new SecretConfigError("APP_SECRET must be set to at least 32 characters in production");
  if (s) throw new SecretConfigError("APP_SECRET is shorter than 32 characters");
  return { secret: randomBytes(32).toString("hex"), generated: true };
}

const TOKEN_VERSION = "v1";
export const TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const TOKEN_MIN_AGE_MS = 3000;
// Allowed clock difference between instances for an issue time in the future.
const SKEW_MS = 60_000;

const sign = (secret: string, locale: string, issued: number) =>
  createHmac("sha256", secret).update(`contact-form|${TOKEN_VERSION}|${locale}|${issued}`).digest("base64url");

// Signed form token: HMAC-SHA-256 over the issue time and the page language (api-design.md section 3).
export function issueToken(secret: string, locale: string, now = Date.now()): string {
  return `${TOKEN_VERSION}.${now}.${sign(secret, locale, now)}`;
}

export type TokenCheck = { ok: true; ageMs: number } | { ok: false; reason: "missing" | "malformed" | "forged" | "expired" };

export function checkToken(secret: string, token: string | undefined, locale: string, now = Date.now()): TokenCheck {
  if (!token) return { ok: false, reason: "missing" };
  const m = /^v1\.([0-9]{13})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return { ok: false, reason: "malformed" };
  const issued = Number(m[1]);
  const want = Buffer.from(sign(secret, locale, issued));
  const got = Buffer.from(m[2]!);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return { ok: false, reason: "forged" };
  const ageMs = now - issued;
  if (ageMs > TOKEN_MAX_AGE_MS || ageMs < -SKEW_MS) return { ok: false, reason: "expired" };
  return { ok: true, ageMs };
}

// HMAC-SHA-256(APP_SECRET, ip) (data-model.md 4.15); the raw address is never stored.
export const ipHash = (secret: string, ip: string) => createHmac("sha256", secret).update(ip).digest("hex");

// Proxy hops in front of the app (spike S5, unverified). Default 1: the entry the nearest proxy wrote.
export function proxyHops(env: NodeJS.ProcessEnv): number {
  const raw = env.TRUST_PROXY_HOPS?.trim();
  if (!raw) return 1;
  if (!/^[0-5]$/.test(raw)) throw new SecretConfigError("TRUST_PROXY_HOPS must be a whole number from 0 to 5");
  return Number(raw);
}

const plainIp = (s: string) => {
  const v = s.trim().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, "");
  return isIP(v) ? v.toLowerCase() : null;
};

// Entries of X-Forwarded-For, left to right.
const forwardedList = (header: string | string[] | undefined) =>
  (Array.isArray(header) ? header.join(",") : (header ?? ""))
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

// Spike S5: how many entries a request carried, never the entries. Only with LOG_PROXY_COUNT=1.
export const proxyCountProps = (env: NodeJS.ProcessEnv) =>
  env.LOG_PROXY_COUNT === "1" ? (header: string | string[] | undefined) => ({ forwardedEntries: forwardedList(header).length }) : undefined;

// Client address: the Nth X-Forwarded-For entry from the right (N = hops), never the first one; with fewer entries
// than hops, or hops 0, the socket address.
export function clientIp(forwardedFor: string | string[] | undefined, socketAddress: string | undefined, hops: number): string | null {
  const socket = socketAddress ? plainIp(socketAddress) : null;
  if (hops === 0 || !forwardedFor) return socket;
  const entries = forwardedList(forwardedFor);
  if (entries.length < hops) return socket;
  return plainIp(entries[entries.length - hops]!) ?? socket;
}
