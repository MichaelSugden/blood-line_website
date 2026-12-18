import { hreflangSet, type SiteUrl } from "@workspace/content";
import { LOCALES, type Locale } from "@workspace/i18n";

// robots.txt and the XML sitemaps (technical SEO sections 5 and 6), built from the same URL list as hreflang.

export function robotsTxt(siteUrl: string, indexable: boolean): string {
  // Off production crawling stays open so crawlers can read the noindex header; no sitemap is announced.
  if (!indexable) return "User-agent: *\nAllow: /\n";
  return `User-agent: *\nDisallow: /admin/\nDisallow: /api/\n\nSitemap: ${siteUrl}/sitemap.xml\n`;
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const day = (d: Date) => d.toISOString().slice(0, 10);

export const SITEMAP_FILES: Record<Locale, string> = { en: "/sitemap-en.xml", nl: "/sitemap-nl.xml" };

export function sitemapIndex(siteUrl: string, urls: SiteUrl[]): string {
  const entries = LOCALES.map((locale) => {
    const own = urls.filter((u) => u.locale === locale && u.indexable);
    const last = own.reduce<Date | null>((m, u) => (!m || u.lastmod > m ? u.lastmod : m), null);
    return `  <sitemap>\n    <loc>${xml(siteUrl + SITEMAP_FILES[locale])}</loc>${last ? `\n    <lastmod>${day(last)}</lastmod>` : ""}\n  </sitemap>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join("\n")}\n</sitemapindex>\n`;
}

// One language's sitemap: every indexable page of that language; pairs carry en, nl and x-default alternates.
export function sitemapFor(siteUrl: string, urls: SiteUrl[], locale: Locale): string {
  const entries = urls
    .filter((u) => u.locale === locale && u.indexable)
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((u) => {
      const pair = hreflangSet(urls, u.group);
      const links = pair
        ? [...pair.map((p) => [p.locale, p.path]), ["x-default", pair.find((p) => p.locale === "en")!.path]]
            .map(([hl, p]) => `\n    <xhtml:link rel="alternate" hreflang="${hl}" href="${xml(siteUrl + p)}" />`)
            .join("")
        : "";
      return `  <url>\n    <loc>${xml(siteUrl + u.path)}</loc>\n    <lastmod>${day(u.lastmod)}</lastmod>${links}\n  </url>`;
    });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.join("\n")}\n</urlset>\n`;
}
