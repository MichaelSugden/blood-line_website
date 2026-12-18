import type { MediaView } from "@workspace/content";
import { confirmPlain, escapeHtml } from "@workspace/content/rich-text";
import type { PageData } from "../routes";
import type { HeadInfo, SiteEnv } from "./load";

// Head builder (task 3.3, technical SEO sections 4, 5, 7, 8, 13, 14): everything is in the first response.

export const FONT_URL = "/fonts/outfit-latin-wght-5.3.1.woff2";
const ORG_ID = "https://bloodline.agency/#organization";
const SITE_ID = "https://bloodline.agency/#website";
const AREA = ["Netherlands", "Belgium", "Luxembourg", "South Africa"];
const GTM_ID = /^GTM-[A-Z0-9]{4,12}$/;
const OG_LOCALE = { en: "en_GB", nl: "nl_NL" } as const;

const attr = (v: string) => escapeHtml(confirmPlain(v));
const abs = (env: SiteEnv, path: string) => `${env.siteUrl}${path}`;

// JSON for a <script> element: "<" is escaped so text cannot close the element.
export const scriptJson = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");

export function robotsValue(env: SiteEnv, head: HeadInfo, status: number): string {
  if (!env.indexable || head.preview) return "noindex, nofollow";
  if (status === 404) return "noindex";
  return head.robots === "noindex" ? "noindex, follow" : "index, follow, max-image-preview:large";
}

function imageObject(env: SiteEnv, m: MediaView | null) {
  if (!m) return undefined;
  return { "@type": "ImageObject", url: abs(env, m.src), ...(m.width ? { width: m.width } : {}), ...(m.height ? { height: m.height } : {}) };
}

export function jsonLd(env: SiteEnv, page: PageData, head: HeadInfo): Record<string, unknown> | null {
  if (head.schema.type === "none" || !head.canonicalPath || !page.global) return null;
  const url = abs(env, head.canonicalPath);
  const lang = page.locale;
  const g = page.global;
  const org = {
    "@type": "Organization",
    "@id": ORG_ID,
    name: g.settings.organizationName,
    alternateName: "Bloodline Group",
    url: `${env.siteUrl}/`,
    logo: { "@type": "ImageObject", url: abs(env, "/design/favicon-192.png"), width: 192, height: 192 },
    email: g.settings.publicEmail,
    contactPoint: { "@type": "ContactPoint", contactType: "sales", email: g.settings.publicEmail, availableLanguage: ["en", "nl"] },
    areaServed: AREA.map((name) => ({ "@type": "Country", name })),
  };
  const website = { "@type": "WebSite", "@id": SITE_ID, name: g.settings.organizationName, url: `${env.siteUrl}/`, inLanguage: ["en", "nl"], publisher: { "@id": ORG_ID } };
  const s = head.schema;
  const description = confirmPlain(head.description);
  const pageType = s.type === "list" ? s.page : s.type === "about" ? "AboutPage" : s.type === "contact" ? "ContactPage" : "WebPage";
  const webpage: Record<string, unknown> = {
    "@type": pageType,
    "@id": `${url}#webpage`,
    name: confirmPlain(head.title),
    description,
    url,
    inLanguage: lang,
    isPartOf: { "@id": SITE_ID },
  };
  const graph: Record<string, unknown>[] = [org, website, webpage];
  if (s.type === "home" || s.type === "about") webpage.about = { "@id": ORG_ID };
  if (page.crumbs) {
    webpage.breadcrumb = { "@id": `${url}#breadcrumb` };
    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${url}#breadcrumb`,
      itemListElement: page.crumbs.map((c, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: confirmPlain(c.name),
        item: c.href && i < page.crumbs!.length - 1 ? abs(env, c.href) : url,
      })),
    });
  }
  if (s.type === "list") {
    webpage.mainEntity = { "@type": "ItemList", itemListElement: s.items.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: abs(env, p) })) };
  }
  if (s.type === "service") {
    graph.push({ "@type": "Service", "@id": `${url}#service`, name: confirmPlain(s.name), description, provider: { "@id": ORG_ID }, areaServed: org.areaServed, url });
  }
  if (s.type === "about" && head.labels) {
    const labels = head.labels.map((l) => ({ "@type": "Organization", "@id": `https://bloodline.agency/#label-${l.key}`, name: l.name, ...(l.url ? { url: l.url } : {}) }));
    webpage.mentions = labels.map((l) => ({ "@id": l["@id"] }));
    graph.push(...labels);
  }
  if (s.type === "caseStudy") {
    graph.push({
      "@type": "Article",
      "@id": `${url}#article`,
      headline: confirmPlain(s.headline),
      description,
      ...(s.image ? { image: imageObject(env, s.image) } : {}),
      datePublished: s.published,
      dateModified: s.modified,
      author: { "@id": ORG_ID },
      publisher: { "@id": ORG_ID },
      about: { "@type": "Organization", name: confirmPlain(s.clientName) },
      inLanguage: lang,
      mainEntityOfPage: { "@id": `${url}#webpage` },
    });
  }
  if (s.type === "post") {
    graph.push({
      "@type": "BlogPosting",
      "@id": `${url}#article`,
      headline: confirmPlain(s.headline),
      description,
      ...(s.image ? { image: imageObject(env, s.image) } : {}),
      datePublished: s.published,
      dateModified: s.modified,
      inLanguage: lang,
      publisher: { "@id": ORG_ID },
      author: s.author ? { "@type": "Person", name: s.author.name, ...(s.author.jobTitle ? { jobTitle: s.author.jobTitle } : {}), worksFor: { "@id": ORG_ID } } : { "@id": ORG_ID },
      mainEntityOfPage: { "@id": `${url}#webpage` },
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

// Consent mode v2 defaults, before any Google tag (technical SEO section 14).
const consentDefaults = (granted: boolean) =>
  "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;" +
  "gtag('consent','default',{ad_storage:'denied',analytics_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'," +
  "functionality_storage:'denied',personalization_storage:'denied',security_storage:'granted',wait_for_update:500});" +
  (granted ? "gtag('consent','update',{analytics_storage:'granted'});" : "");

// Hides the banner and the "Cookie settings" button without scripts; its hash is in the page CSP.
export const NOSCRIPT_CSS = ".v2-consent,.js-only{display:none!important}";

// Conversion event for one stored submission (technical SEO section 14): no personal data, only these three values.
export type Lead = { formLanguage: "en" | "nl"; serviceTopic: string; sourcePath: string };

export function buildHead(env: SiteEnv, page: PageData, head: HeadInfo, status: number, lead?: Lead | null): string {
  const tags: string[] = [];
  const canonical = head.canonicalPath ? abs(env, head.canonicalPath) : null;
  tags.push(`<title>${attr(head.title)}</title>`);
  if (head.description) tags.push(`<meta name="description" content="${attr(head.description)}" />`);
  tags.push(`<meta name="robots" content="${robotsValue(env, head, status)}" />`);
  if (canonical && status === 200) tags.push(`<link rel="canonical" href="${escapeHtml(canonical)}" />`);
  // hreflang pair plus x-default (the English URL), only on published pairs (technical SEO section 3).
  const pair = status === 200 ? head.alternates : null;
  if (pair) {
    for (const a of pair) tags.push(`<link rel="alternate" hreflang="${a.locale}" href="${escapeHtml(abs(env, a.path))}" />`);
    const en = pair.find((a) => a.locale === "en");
    if (en) tags.push(`<link rel="alternate" hreflang="x-default" href="${escapeHtml(abs(env, en.path))}" />`);
  }
  tags.push(`<link rel="preload" href="${FONT_URL}" as="font" type="font/woff2" crossorigin />`);
  if (head.preloadImage) {
    const avif = head.preloadImage.sources.find((s) => s.format === "avif");
    if (avif) tags.push(`<link rel="preload" as="image" type="image/avif" imagesrcset="${escapeHtml(avif.srcset)}" imagesizes="(max-width: 1240px) 100vw, 1184px" fetchpriority="high" />`);
  }
  tags.push('<link rel="icon" href="/design/favicon-32.png" sizes="32x32" type="image/png" />');
  tags.push('<link rel="apple-touch-icon" href="/design/favicon-192.png" />');
  tags.push('<meta name="theme-color" content="#0d0d0d" />');
  if (status === 200 && page.global) {
    tags.push(`<meta property="og:type" content="${head.ogType}" />`);
    tags.push(`<meta property="og:site_name" content="Bloodline" />`);
    tags.push(`<meta property="og:title" content="${attr(head.title)}" />`);
    tags.push(`<meta property="og:description" content="${attr(head.description)}" />`);
    if (canonical) tags.push(`<meta property="og:url" content="${escapeHtml(canonical)}" />`);
    tags.push(`<meta property="og:locale" content="${OG_LOCALE[page.locale]}" />`);
    for (const a of pair ?? []) if (a.locale !== page.locale) tags.push(`<meta property="og:locale:alternate" content="${OG_LOCALE[a.locale]}" />`);
    if (head.ogImage) {
      tags.push(`<meta property="og:image" content="${escapeHtml(abs(env, head.ogImage.src))}" />`);
      if (head.ogImage.alt) tags.push(`<meta property="og:image:alt" content="${attr(head.ogImage.alt)}" />`);
    }
    tags.push('<meta name="twitter:card" content="summary_large_image" />');
    tags.push(`<meta name="twitter:title" content="${attr(head.title)}" />`);
    tags.push(`<meta name="twitter:description" content="${attr(head.description)}" />`);
  }
  const ld = status === 200 ? jsonLd(env, page, head) : null;
  if (ld) tags.push(`<script type="application/ld+json">${scriptJson(ld)}</script>`);
  // Without scripts nothing can track, so the banner and its footer button are hidden.
  tags.push(`<noscript><style>${NOSCRIPT_CSS}</style></noscript>`);
  // GTM: indexable production only, with a valid id; the container loads after analytics consent (manager ruling, B4).
  if (env.indexable && page.gtmId && GTM_ID.test(page.gtmId) && page.global) {
    const granted = page.consent?.analytics === true;
    tags.push(`<script>${consentDefaults(granted)}</script>`);
    // generate_lead once, on the thank-you page after a stored submission, only with analytics consent.
    if (granted && lead && page.template === "thankYou") {
      const event = { event: "generate_lead", form_language: lead.formLanguage, service_topic: lead.serviceTopic, source_path: lead.sourcePath };
      tags.push(`<script>window.dataLayer.push(${scriptJson(event)});</script>`);
    }
    // Basic consent mode: the container loads only after analytics consent.
    if (granted) {
      tags.push(
        `<script>(function(w,d,i){w.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});var s=d.createElement('script');s.async=true;s.setAttribute('data-gtm','');s.src='https://www.googletagmanager.com/gtm.js?id='+i;d.head.appendChild(s);})(window,document,'${page.gtmId}');</script>`,
      );
    }
  }
  return tags.join("\n    ");
}
