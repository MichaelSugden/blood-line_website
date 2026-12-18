// Placeholder for the admin app until its build exists (batch B6 part B): the mount point only, never indexed.

export const ADMIN_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>Bloodline</title>
</head>
<body>
<div id="root"></div>
</body>
</html>
`;

// Content Security Policy for the admin page: own scripts, styles, images and API calls only; no framing.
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
