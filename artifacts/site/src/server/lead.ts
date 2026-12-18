import { createHmac, timingSafeEqual } from "node:crypto";
import type { Lead } from "./head";

// One-time signed flag for generate_lead (technical SEO section 14): set by the form handler on a stored submission,
// read and cleared by the thank-you page, so a direct visit or a reload sends nothing.

export const LEAD_COOKIE = "bl_lead";
export const LEAD_TTL_SEC = 600;

type Payload = { l: "en" | "nl"; t: string; p: string; n: string; e: number };

const sign = (secret: string, body: string) => createHmac("sha256", secret).update(`lead:${body}`).digest("base64url");

export function leadCookieValue(secret: string, lead: Lead, id: string, now = Date.now()): string {
  const body = Buffer.from(JSON.stringify({ l: lead.formLanguage, t: lead.serviceTopic, p: lead.sourcePath, n: id, e: Math.floor(now / 1000) + LEAD_TTL_SEC } satisfies Payload)).toString("base64url");
  return `${body}.${sign(secret, body)}`;
}

// The lead and its submission id, or null for a missing, forged, expired or malformed value.
export function readLead(secret: string, value: string | undefined, now = Date.now()): { lead: Lead; id: string } | null {
  const m = /^([A-Za-z0-9_-]{1,600})\.([A-Za-z0-9_-]{43})$/.exec(value ?? "");
  if (!m) return null;
  const want = Buffer.from(sign(secret, m[1]!));
  const got = Buffer.from(m[2]!);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const p = JSON.parse(Buffer.from(m[1]!, "base64url").toString("utf8")) as Partial<Payload>;
    if ((p.l !== "en" && p.l !== "nl") || typeof p.t !== "string" || !/^[a-z0-9-]{1,60}$/.test(p.t)) return null;
    if (typeof p.p !== "string" || !/^\/[a-z0-9/-]{0,80}$/.test(p.p) || typeof p.n !== "string" || typeof p.e !== "number") return null;
    if (p.e * 1000 < now) return null;
    return { lead: { formLanguage: p.l, serviceTopic: p.t, sourcePath: p.p }, id: p.n };
  } catch {
    return null;
  }
}

// Submission ids already reported by this instance, so a replayed cookie sends nothing either.
const seen = new Map<string, number>();
export function firstUse(id: string, now = Date.now()): boolean {
  for (const [k, exp] of seen) if (exp < now) seen.delete(k);
  if (seen.has(id)) return false;
  seen.set(id, now + LEAD_TTL_SEC * 1000);
  return true;
}
