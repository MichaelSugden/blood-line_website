import type { GlobalData } from "@workspace/content";
import { FIXED_PATHS, type Locale } from "@workspace/i18n";
import { useEffect, useRef, useState } from "react";
import type { Consent } from "../routes";
import { Copy } from "./text";

// Cookie banner (global.md section 7, technical SEO section 14). The choice lives in a first-party cookie the server
// reads, so the banner is in the first HTML only while no choice is stored. Without scripts nothing can track, so a
// <noscript> style hides the banner and the "Cookie settings" button.

export const CONSENT_COOKIE = "bl_consent";
const MAX_AGE = 60 * 60 * 24 * 182;

export function parseConsent(cookieHeader: string | undefined): Consent | null {
  const m = /(?:^|;\s*)bl_consent=(a[01])(?:;|$)/.exec(cookieHeader ?? "");
  return m ? { analytics: m[1] === "a1" } : null;
}

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

// Loads the GTM container after consent (basic consent mode: nothing loads before a choice).
export function loadGtm(id: string) {
  if (document.querySelector("script[data-gtm]")) return;
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
  const s = document.createElement("script");
  s.async = true;
  s.dataset.gtm = "";
  s.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(id)}`;
  document.head.appendChild(s);
}

function store(c: Consent, gtmId: string | null) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${CONSENT_COOKIE}=${c.analytics ? "a1" : "a0"}; Max-Age=${MAX_AGE}; Path=/; SameSite=Lax${secure}`;
  window.gtag?.("consent", "update", { analytics_storage: c.analytics ? "granted" : "denied" });
  if (c.analytics && gtmId) loadGtm(gtmId);
}

type Props = {
  g: GlobalData;
  locale: Locale;
  gtmId: string | null;
  open: boolean;
  initial: Consent | null;
  onClose: () => void;
};

export function CookieBanner({ g, locale, gtmId, open, initial, onClose }: Props) {
  const c = g.copy;
  const [settings, setSettings] = useState(false);
  const [analytics, setAnalytics] = useState(initial?.analytics ?? false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reopened = useRef(false);

  useEffect(() => {
    // Focus moves to the banner only when the visitor reopens it from the footer.
    if (open && reopened.current) headingRef.current?.focus();
    reopened.current = true;
  }, [open]);

  // The settings button disappears when the panel opens, so focus moves to the panel heading.
  useEffect(() => {
    if (settings) headingRef.current?.focus();
  }, [settings]);

  if (!open) return null;
  const choose = (value: Consent) => {
    store(value, gtmId);
    onClose();
  };

  return (
    <section className="v2-consent" aria-labelledby="consent-h">
      <h2 id="consent-h" ref={headingRef} tabIndex={-1}>
        <Copy c={settings ? c["7.settings-panel-heading"] : c["7.banner-heading"]} />
      </h2>
      {settings ? (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            choose({ analytics });
          }}
        >
          <div className="cat">
            <h3>
              <Copy c={c["7.category-1-name"]} />
            </h3>
            <span className="state">
              <Copy c={c["7.category-1-state"]} />
            </span>
            <p>
              <Copy c={c["7.category-1-text"]} />
            </p>
          </div>
          <div className="cat">
            <h3 id="consent-analytics">
              <Copy c={c["7.category-2-name"]} />
            </h3>
            <span className="state">
              <span className="switch">
                <input type="checkbox" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} aria-labelledby="consent-analytics" aria-describedby="consent-analytics-text" />
                <span className="track" aria-hidden="true" />
              </span>
              <span className="sr-only">
                <Copy c={analytics ? c["7.toggle-state-on"] : c["7.toggle-state-off"]} />
              </span>
            </span>
            <p id="consent-analytics-text">
              <Copy c={c["7.category-2-text"]} />
            </p>
          </div>
          <button type="submit" className="v2-btn save">
            <Copy c={c["7.save-button"]} />
          </button>
        </form>
      ) : (
        <>
          <p>
            <Copy c={c["7.banner-text"]} />
          </p>
          <p>
            <Copy c={c["7.banner-text-second-line"]} />
          </p>
          <a className="v2-link" href={FIXED_PATHS.privacy[locale]}>
            <Copy c={c["7.privacy-link"]} />
          </a>
          <div className="row">
            <button type="button" className="v2-ghost" onClick={() => choose({ analytics: true })}>
              <Copy c={c["7.button-1"]} />
            </button>
            <button type="button" className="v2-ghost" onClick={() => choose({ analytics: false })}>
              <Copy c={c["7.button-2"]} />
            </button>
            <button type="button" className="v2-ghost" onClick={() => setSettings(true)}>
              <Copy c={c["7.button-3"]} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
