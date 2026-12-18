import { t } from "@workspace/i18n";
import type { PageData } from "./routes";

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

// Builds the <head> tags on the server; the full SEO head builder arrives in batch B3.
export function buildHead(page: PageData): string {
  const title = page.routeId === "home" ? t(page.locale, "home.title") : t(page.locale, "notFound.title");
  const tags = [`<title>${escapeHtml(title)}</title>`];
  if (page.status === 404) tags.push('<meta name="robots" content="noindex" />');
  return tags.join("\n    ");
}
