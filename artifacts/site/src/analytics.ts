import { parseConsent } from "./components/consent";

// Click events for GTM (technical SEO section 14): event names only, plus the target language for the switch.
// Never an address, a name or any other value a visitor typed.

export type ClickEvent = { event: "click_email" } | { event: "click_linkedin" } | { event: "click_language_switch"; language: string };

// The event for a clicked link, from its href, its lang and whether it sits in the language switch.
export function clickEvent(href: string, lang: string | null, inLanguageSwitch: boolean): ClickEvent | null {
  if (inLanguageSwitch) return { event: "click_language_switch", language: lang === "nl" ? "nl" : "en" };
  if (/^mailto:/i.test(href)) return { event: "click_email" };
  try {
    const u = new URL(href);
    if (u.protocol === "https:" && /(?:^|\.)linkedin\.com$/i.test(u.hostname)) return { event: "click_linkedin" };
  } catch {
    return null;
  }
  return null;
}

// Document click listener: only with GTM enabled and analytics consent stored at the time of the click.
export function trackClicks(): () => void {
  const onClick = (e: MouseEvent) => {
    const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
    if (!a || parseConsent(document.cookie)?.analytics !== true) return;
    const ev = clickEvent(a.getAttribute("href") ?? "", a.getAttribute("lang"), Boolean(a.closest(".v2-lang")));
    if (ev) (window.dataLayer = window.dataLayer ?? []).push(ev);
  };
  document.addEventListener("click", onClick, true);
  return () => document.removeEventListener("click", onClick, true);
}
