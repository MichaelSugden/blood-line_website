import type { GlobalData } from "@workspace/content";
import { safeHref } from "@workspace/content/rich-text";
import { FIXED_PATHS, type Locale } from "@workspace/i18n";
import { type KeyboardEvent, type MouseEvent, useEffect, useRef, useState } from "react";
import type { Crumb, NavKey } from "../routes";
import { ArrowRight, CloseIcon, LinkedIn, MenuIcon } from "./icons";
import { Copy, fill, listOf, T } from "./text";

const NAV: NavKey[] = ["home", "services", "caseStudies", "about", "team", "contact"];

export const linkedInUrl = (g: GlobalData) => {
  const url = g.settings.sameAs.find((u) => /^https:\/\/([a-z]+\.)?linkedin\.com\//.test(u));
  return url ? safeHref(url) : undefined;
};

const navHref = (key: NavKey, locale: Locale) => FIXED_PATHS[key][locale];

const DRAWER_ID = "site-menu";

// Language switch (global.md section 3): the current language, then a link to the same page in the other one.
function LanguageSwitch({ g, alternate }: { g: GlobalData; alternate: { locale: Locale; href: string } }) {
  const c = g.copy;
  return (
    <nav className="v2-lang" aria-label={c["3.switch-group-name"]?.text}>
      <span aria-current="true">
        <Copy c={c["3.current-language"]} />
      </span>
      <a href={alternate.href} lang={alternate.locale} hrefLang={alternate.locale} aria-label={c["3.other-language-accessible-name"]?.text}>
        <Copy c={c["3.other-language"]} />
      </a>
    </nav>
  );
}

export function Header({ g, locale, nav, alternate }: { g: GlobalData; locale: Locale; nav: NavKey | null; alternate: { locale: Locale; href: string } }) {
  const c = g.copy;
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLAnchorElement>(null);
  const closeRef = useRef<HTMLAnchorElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const opened = useRef(false);
  const linkedIn = linkedInUrl(g);

  // While the drawer is open everything behind it is inert, Tab cycles inside it and Escape closes it from anywhere
  // (QA-M4); on close focus returns to the menu button.
  useEffect(() => {
    const drawer = drawerRef.current;
    document.body.classList.toggle("locked", open);
    for (const el of drawer?.parentElement?.children ?? []) if (el !== drawer && el instanceof HTMLElement) el.inert = open;
    if (open) closeRef.current?.focus();
    else if (opened.current) menuRef.current?.focus();
    opened.current = open;
    if (!open || !drawer) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const stops = [...drawer.querySelectorAll<HTMLElement>("a[href], button:not([disabled])")];
      const first = stops[0];
      const last = stops[stops.length - 1];
      const inside = drawer.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Without scripts the menu opens through :target (href="#site-menu"); with scripts it is a toggle button.
  const toggle = (value: boolean) => (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    setOpen(value);
  };
  const space = (value: boolean) => (e: KeyboardEvent) => {
    if (e.key === " ") toggle(value)(e);
  };

  return (
    <>
      <header className="v2-header">
        <a className="logo" href={navHref("home", locale)}>
          <img src="/design/logo.png" width={564} height={165} alt={c["1.logo-image-alt"]?.text ?? ""} />
        </a>
        <nav className="v2-nav" aria-label={c["1.main-navigation-name"]?.text}>
          {NAV.map((key, i) => (
            <a key={key} href={navHref(key, locale)} aria-current={nav === key ? "page" : undefined}>
              <Copy c={c[`1.nav-item-${i + 1}`]} />
            </a>
          ))}
        </nav>
        <div className="v2-hside">
          <LanguageSwitch g={g} alternate={alternate} />
          {linkedIn ? (
            <a className="v2-round" href={linkedIn} aria-label={c["1.linkedin-icon-link-name"]?.text}>
              <LinkedIn />
            </a>
          ) : null}
          <a className="v2-btn sm" href={navHref("contact", locale)}>
            <Copy c={c["1.header-button"]} /> <ArrowRight />
          </a>
          <a
            ref={menuRef}
            className="v2-round v2-menu"
            href={`#${DRAWER_ID}`}
            role="button"
            aria-controls={DRAWER_ID}
            aria-expanded={open}
            onClick={toggle(true)}
            onKeyDown={space(true)}
          >
            <span className="sr-only">
              <Copy c={c["1.menu-button-name"]} />
            </span>
            <MenuIcon />
          </a>
        </div>
      </header>
      <div ref={drawerRef} className={`drawer v2-drawer${open ? " open" : ""}`} id={DRAWER_ID}>
        <a ref={closeRef} className="dclose" href="#top" role="button" onClick={toggle(false)} onKeyDown={space(false)}>
          <span className="sr-only">
            <Copy c={c["2.close-button-name"]} />
          </span>
          <CloseIcon />
        </a>
        <nav aria-label={c["2.drawer-navigation-name"]?.text}>
          <ul>
            {NAV.map((key, i) => (
              <li key={key}>
                <a className="dl" href={navHref(key, locale)} aria-current={nav === key ? "page" : undefined} onClick={() => setOpen(false)}>
                  <Copy c={c[`1.nav-item-${i + 1}`]} />
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <a className="v2-btn" href={navHref("contact", locale)} onClick={() => setOpen(false)}>
          <Copy c={c["2.drawer-button"]} /> <ArrowRight />
        </a>
      </div>
    </>
  );
}

export function Breadcrumbs({ g, crumbs }: { g: GlobalData; crumbs: Crumb[] }) {
  return (
    <nav className="crumbs" aria-label={g.copy["4.breadcrumb-navigation-name"]?.text}>
      <ol>
        {crumbs.map((cr, i) => (
          <li key={i}>
            {cr.href && i < crumbs.length - 1 ? <a href={cr.href}><T v={cr.name} /></a> : <span aria-current="page"><T v={cr.name} /></span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

// Crumb names in the copy's order: Services, Case studies, About, Meet the team, Blog, Contact, Privacy policy, Terms.
export function crumbName(g: GlobalData, which: "services" | "caseStudies" | "about" | "team" | "blog" | "contact" | "privacy" | "terms"): string {
  const order = ["services", "caseStudies", "about", "team", "blog", "contact", "privacy", "terms"];
  return listOf(g.copy["4.crumb-names"])[order.indexOf(which)] ?? "";
}

export function ClosingCta({ g, href, locale }: { g: GlobalData; href: string; locale: Locale }) {
  const c = g.copy;
  const mail = c["6.email-button"];
  return (
    <section className="v2-box v2-final" aria-labelledby="final-h">
      <div className="v2-in">
        <p className="v2-eyebrow c">
          <Copy c={c["6.eyebrow"]} />
        </p>
        <h2 className="v2-h2" id="final-h">
          <Copy c={c["6.heading"]} accent={1} />
        </h2>
        <p className="v2-intro">
          <Copy c={c["6.intro"]} />
        </p>
        <div className="v2-actions">
          <a className="v2-btn" href={href}>
            <Copy c={c["6.primary-button"]} /> <ArrowRight />
          </a>
          <a className="v2-ghost" href={navHref("contact", locale)}>
            <Copy c={c["6.second-button"]} />
          </a>
          {mail ? (
            <a className="v2-ghost" href={`mailto:${g.settings.publicEmail}`}>
              <Copy c={mail} />
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export function Footer({ g, locale, year, onCookieSettings }: { g: GlobalData; locale: Locale; year: number; onCookieSettings: () => void }) {
  const c = g.copy;
  const quick = listOf(c["5.quick-links"]);
  const linkedIn = linkedInUrl(g);
  const copyright = fill(c["5.copyright"], { "copyright sign": "\u00a9", "current year": String(year) });
  return (
    <footer className="v2-foot">
      <div className="v2-foot-in">
        <div className="brand">
          <img src="/design/logo.png" width={564} height={165} alt={c["5.footer-logo-alt"]?.text ?? ""} loading="lazy" />
          <p>
            <Copy c={c["5.brand-tagline"]} />
          </p>
        </div>
        <nav aria-labelledby="f-legal">
          <h2 id="f-legal">
            <Copy c={c["5.column-1-heading"]} />
          </h2>
          <ul>
            <li>
              <a href={FIXED_PATHS.privacy[locale]}>
                <Copy c={c["5.legal-link-1"]} />
              </a>
            </li>
            <li>
              <a href={FIXED_PATHS.terms[locale]}>
                <Copy c={c["5.legal-link-2"]} />
              </a>
            </li>
            {linkedIn ? (
              <li>
                <a href={linkedIn}>
                  <Copy c={c["5.legal-link-3"]} />
                </a>
              </li>
            ) : null}
            <li className="js-only">
              <button type="button" className="linkish" onClick={onCookieSettings}>
                <Copy c={c["5.legal-link-4-proposed-addition-q21"]} />
              </button>
            </li>
          </ul>
        </nav>
        <nav aria-labelledby="f-links">
          <h2 id="f-links">
            <Copy c={c["5.column-2-heading"]} />
          </h2>
          <ul>
            {NAV.map((key, i) => (
              <li key={key}>
                <a href={navHref(key, locale)}>{quick[i]}</a>
              </li>
            ))}
            {g.hasPublishedPost ? (
              <li>
                <a href={FIXED_PATHS.blog[locale]}>
                  <Copy c={c["5.quick-link-shown-only-when-the-language-has-a-published-post-q20"]} />
                </a>
              </li>
            ) : null}
          </ul>
        </nav>
        <div>
          <h2>
            <Copy c={c["5.column-3-heading"]} />
          </h2>
          <ul>
            <li>
              <a href={`mailto:${g.settings.publicEmail}`}>
                <Copy c={c["5.email-link"]} />
              </a>
            </li>
            {g.settings.openingHours ? (
              <li>
                <T v={g.settings.openingHours} />
              </li>
            ) : null}
          </ul>
        </div>
        <p className="copy">
          <Copy c={copyright} />
        </p>
      </div>
    </footer>
  );
}
