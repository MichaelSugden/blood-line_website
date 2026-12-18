import { type Database, schema } from "@workspace/db";
import { FIXED_PATHS, LOCALES } from "@workspace/i18n";
import { eq, isNotNull } from "drizzle-orm";

// URL normalisation and code-level redirect rules (technical SEO sections 1, 2.1 and 2.3), and the one decision the site
// server and the admin's redirect test both use. The server answers with at most one redirect per request.

// Paths the normaliser never touches: build files, fonts, design images, media keys, the API and the admin.
const UNTOUCHED = /^\/(?:assets|fonts|design|media|api|admin)(?:\/|$)/;
// A last segment with a file extension keeps its form (no trailing slash), as do the old sitemap files.
const FILE = /\/[^/]*\.[a-z0-9]{1,5}$/i;

// Characters a browser drops or rewrites inside a URL: controls, space and backslash.
const BAD_CHAR = /[\x00-\x20\x7f\\]/;
// "//host" and "/\host" are read by browsers as another host; the encoded forms are refused too, in case a proxy decodes.
const SCHEME_RELATIVE = /^\/(?:[\/\\]|%2f|%5c)/i;

// True for a request path that could make a Location leave the site. Such paths are never normalised or redirected.
export function isUnsafePath(path: string): boolean {
  return !path.startsWith("/") || SCHEME_RELATIVE.test(path) || BAD_CHAR.test(path);
}

// A Location value the site may send: a site path (with query or fragment), the same under the site's own origin, or
// an absolute https URL (stored redirect rows, data-model.md 4.16).
export function isSafeLocation(to: string, siteOrigin?: string): boolean {
  if (/[\x00-\x20\x7f]/.test(to)) return false;
  if (siteOrigin && to.startsWith(`${siteOrigin}/`)) return isSafeLocation(to.slice(siteOrigin.length));
  if (to.startsWith("/")) return !isUnsafePath(to.split(/[?#]/)[0]!);
  if (!/^https:\/\/[^\\]*$/i.test(to)) return false;
  try {
    const u = new URL(to);
    return u.protocol === "https:" && Boolean(u.hostname) && !u.username && !u.password;
  } catch {
    return false;
  }
}

// Lookup and canonical form of a request path: lowercase, and a trailing slash unless it names a file.
// Null for paths the normaliser leaves alone, unsafe paths included.
export function normalisePath(path: string): string | null {
  if (UNTOUCHED.test(path) || isUnsafePath(path)) return null;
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

export type RedirectDecision =
  | { kind: "row"; id: string; status: 301 | 302 | 410; to: string }
  | { kind: "gone" }
  | { kind: "moved"; to: string }
  | { kind: "upload"; to: string | null }
  | { kind: "canonical"; to: string }
  | { kind: "unsafe" }
  | { kind: "none" };

// What the site does with a request path before routing (technical SEO section 2.1): table row, code rule, canonical
// form. Shared by the site middleware and the admin's redirect test, so the two cannot disagree.
export async function redirectDecision(db: Database, path: string): Promise<RedirectDecision> {
  if (isUnsafePath(path)) return { kind: "unsafe" };
  const lookup = normalisePath(path);
  if (lookup === null) return { kind: "none" };
  const [row] = await db.select().from(schema.redirects).where(eq(schema.redirects.fromPath, lookup));
  if (row) return { kind: "row", id: row.id, status: row.statusCode as 301 | 302 | 410, to: row.toPath };
  const rule = codeRule(lookup);
  if (rule?.kind === "gone") return { kind: "gone" };
  if (rule?.kind === "moved") return { kind: "moved", to: rule.to };
  if (rule?.kind === "upload") {
    // An old upload goes to the same file under /media/ when it was migrated; otherwise it is gone (section 2.3).
    const media = await db.select({ key: schema.media.storageKey, url: schema.media.legacyUrl }).from(schema.media).where(isNotNull(schema.media.legacyUrl));
    const hit = media.find((m) => m.url && legacyUploadPath(m.url) === rule.path);
    return { kind: "upload", to: hit ? `/media/${hit.key}` : null };
  }
  if (lookup !== path) return { kind: "canonical", to: lookup };
  return { kind: "none" };
}
