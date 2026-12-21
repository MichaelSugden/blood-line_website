import { createHash, randomBytes } from "node:crypto";
import { NOSCRIPT_CSS } from "./head";

// Headers on public responses (api-design.md section 2, QA-M2): CSP with a per-request nonce for the head scripts,
// no framing, a fixed permissions policy, and HSTS only when switched on for an https SITE_URL.

// Hosts the GTM container and GA4 use, Google Signals included: Google's CSP list for Tag Manager and for GA4 with its
// ads features (developers.google.com/tag-platform/security/guides/csp, read 2026-12-18), the GA4 region endpoint on
// analytics.google.com, and google.nl as the only Google country domain (QA2-m1). Scripts stay on Tag Manager only.
const GTM_SCRIPT = ["https://www.googletagmanager.com"];
const SIGNALS = ["https://*.google.com", "https://*.google.nl", "https://*.g.doubleclick.net"];
const GTM_CONNECT = ["https://*.google-analytics.com", "https://*.analytics.google.com", "https://*.googletagmanager.com", ...SIGNALS, "https://pagead2.googlesyndication.com"];
const GTM_IMG = ["https://*.google-analytics.com", "https://*.googletagmanager.com", ...SIGNALS];

export const newNonce = () => randomBytes(16).toString("base64");

const sha256 = (s: string) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;
// The <noscript> style that hides the banner without scripts.
export const NOSCRIPT_STYLE_HASH = sha256(NOSCRIPT_CSS);

// dev: hot reload sockets, and the pages that may frame the site in the Replit workspace. Never set in production.
export type CspOptions = { nonce: string; gtm: boolean; dev?: { sockets: string[]; ancestors?: string[] } };

export function siteCsp(o: CspOptions): string {
  const script = ["'self'", `'nonce-${o.nonce}'`, ...(o.gtm ? GTM_SCRIPT : [])];
  const style = ["'self'", NOSCRIPT_STYLE_HASH];
  const connect = ["'self'", ...(o.gtm ? GTM_CONNECT : [])];
  // Development only: Vite injects styles and talks to its hot reload socket.
  if (o.dev) {
    style.push("'unsafe-inline'");
    connect.push(...o.dev.sockets);
  }
  return [
    "default-src 'self'",
    `script-src ${script.join(" ")}`,
    `style-src ${o.dev ? style.filter((s) => !s.startsWith("'sha256")).join(" ") : style.join(" ")}`,
    `img-src 'self' data: ${o.gtm ? GTM_IMG.join(" ") : ""}`.trim(),
    "font-src 'self'",
    `connect-src ${connect.join(" ")}`,
    `frame-src ${o.gtm ? GTM_SCRIPT.join(" ") : "'none'"}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    `frame-ancestors ${o.dev?.ancestors?.join(" ") ?? "'none'"}`,
  ].join("; ");
}

// Strict policy for public answers that are not pages (redirects, 404 and 410 text, robots.txt, sitemaps).
export const PLAIN_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'";

export const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=()";

// HSTS: only for an https SITE_URL with HSTS=on (README cut-over step, after the domain answers over https).
export function hstsValue(siteUrl: string, env: NodeJS.ProcessEnv): string | null {
  return env.HSTS === "on" && siteUrl.startsWith("https://") ? "max-age=31536000" : null;
}

// Adds the nonce to every executable script element of the template and head (data blocks are left alone).
export const addNonce = (html: string, nonce: string) =>
  html.replace(/<script(?![^>]*\btype="application\/(?:ld\+)?json")(?=[\s>])/g, `<script nonce="${nonce}"`);
