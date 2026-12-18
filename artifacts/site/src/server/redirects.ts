import { FIXED_PATHS, LOCALES } from "@workspace/i18n";

// URL normalisation and code-level redirect rules (technical SEO sections 1, 2.1 and 2.3). Pure functions; the server
// adds the database lookups and answers with at most one redirect per request.

// Paths the normaliser never touches: build files, fonts, design images, media keys, the API and the admin.
const UNTOUCHED = /^\/(?:assets|fonts|design|media|api|admin)(?:\/|$)/;
// A last segment with a file extension keeps its form (no trailing slash), as do the old sitemap files.
const FILE = /\/[^/]*\.[a-z0-9]{1,5}$/i;

// Lookup and canonical form of a request path: lowercase, and a trailing slash unless it names a file.
// Null for paths the normaliser leaves alone.
export function normalisePath(path: string): string | null {
  if (UNTOUCHED.test(path)) return null;
  const lower = path.toLowerCase();
  if (FILE.test(lower) || lower.endsWith("/")) return lower;
  return `${lower}/`;
}

export type CodeRule = { kind: "gone" } | { kind: "moved"; to: string } | { kind: "upload"; path: string };

// Rules that are code, not table rows (section 2.3), applied to the normalised path.
export function codeRule(path: string): CodeRule | null {
  if (/^\/wp-admin(?:\/|$)/.test(path) || path === "/wp-login.php" || path === "/xmlrpc.php") return { kind: "gone" };
  if (/^\/wp-json(?:\/|$)/.test(path)) return { kind: "gone" };
  if (path === "/feed/" || path === "/comments/feed/" || /^\/[^/]+\/feed\/$/.test(path)) return { kind: "gone" };
  if (/^\/wp-content\/uploads\//.test(path)) return { kind: "upload", path };
  // Blog page 1 has no /page/1/ URL (section 1).
  for (const locale of LOCALES) {
    if (path === `${FIXED_PATHS.blog[locale]}page/1/`) return { kind: "moved", to: FIXED_PATHS.blog[locale] };
  }
  return null;
}

// Path of an old upload URL ("https://bloodline.agency/wp-content/uploads/..."), lowercased for matching.
export function legacyUploadPath(url: string): string | null {
  try {
    const u = new URL(url);
    return u.pathname.startsWith("/wp-content/uploads/") ? u.pathname.toLowerCase() : null;
  } catch {
    return null;
  }
}

// Host and protocol fix (section 2.1 step 1): only on the indexable production site, for the www host, the platform's
// *.replit.app address and plain http behind the proxy. Targets are always built from SITE_URL, never from a header.
export function needsHostFix(siteUrl: string, host: string | undefined, forwardedProto: string | undefined): boolean {
  const canonical = new URL(siteUrl);
  const h = (host ?? "").toLowerCase().replace(/:\d+$/, "");
  if (h === `www.${canonical.hostname}` || h.endsWith(".replit.app")) return true;
  // The proxy appends its own entry, so the last one is the one it set.
  const proto = forwardedProto?.split(",").at(-1)?.trim().toLowerCase();
  return canonical.protocol === "https:" && proto === "http";
}
