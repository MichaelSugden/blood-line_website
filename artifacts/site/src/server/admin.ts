import { createHash } from "node:crypto";

// Content Security Policy for the admin app: own scripts, styles, images and API calls only; no framing.
export const ADMIN_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

// Development only (Vite middleware): the inline React refresh script by its hash, injected styles, and the HMR socket.
export function adminDevCsp(html: string, hmrPort: number): string {
  const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    (m) => `'sha256-${createHash("sha256").update(m[1] ?? "").digest("base64")}'`,
  );
  return ADMIN_CSP.replace("script-src 'self'", `script-src 'self' ${hashes.join(" ")}`.trim())
    .replace("style-src 'self'", "style-src 'self' 'unsafe-inline'")
    .replace("connect-src 'self'", `connect-src 'self' ws://localhost:${hmrPort} ws://127.0.0.1:${hmrPort}`);
}

// Headers on every admin HTML answer: never cached, never indexed, never framed (frame-ancestors in the CSP).
export const adminHtmlHeaders = (csp: string) => ({
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Content-Security-Policy": csp,
  "X-Robots-Tag": "noindex, nofollow",
});

// Origins allowed on state changing API requests (auth-and-roles.md section 5): SITE_URL, the Replit addresses before
// cut-over, and in development this machine.
export function allowedOrigins(siteUrl: string, env: NodeJS.ProcessEnv, production: boolean, port: number): string[] {
  const out = new Set<string>([new URL(siteUrl).origin]);
  for (const d of [...(env.REPLIT_DOMAINS ?? "").split(","), env.REPLIT_DEV_DOMAIN ?? ""]) {
    const host = d.trim().toLowerCase();
    if (/^[a-z0-9.-]+$/.test(host)) out.add(`https://${host}`);
  }
  if (!production) for (const h of ["localhost", "127.0.0.1"]) out.add(`http://${h}:${port}`);
  return [...out];
}
