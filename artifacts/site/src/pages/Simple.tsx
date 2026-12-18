import type { FixedPage, GlobalData, LegalData } from "@workspace/content";
import { safeHref } from "@workspace/content/rich-text";
import { PageHead } from "../components/blocks";
import { ArrowRight } from "../components/icons";
import { Copy, fill, Rich } from "../components/text";
import type { Crumb } from "../routes";

// T11 Thank you: no breadcrumbs, no closing call to action, noindex.
export function ThankYou({ g, d }: { g: GlobalData; d: FixedPage }) {
  const c = d.copy;
  const home = c["3.link-1"];
  const cases = c["3.link-2"];
  return (
    <>
      <PageHead g={g} crumbs={null} h1={<Copy c={c["1.heading"]} />}>
        <p className="v2-intro">
          <Copy c={c["1.confirmation"]} />
        </p>
      </PageHead>
      <section className="v2-box" aria-labelledby="next-h">
        <div className="v2-in">
          <h2 className="v2-h2" id="next-h" style={{ marginTop: 0 }}>
            <Copy c={c["2.section-heading"]} accent={1} />
          </h2>
          <p className="v2-intro">
            <Copy c={c["2.next-step"]} />
          </p>
          <div className="v2-actions" style={{ justifyContent: "flex-start" }}>
            {home?.href ? (
              <a className="v2-btn" href={safeHref(home.href)}>
                <Copy c={home} /> <ArrowRight />
              </a>
            ) : null}
            {cases?.href ? (
              <a className="v2-ghost" href={safeHref(cases.href)}>
                <Copy c={cases} />
              </a>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}

// T12 Legal. The body is the client's text (register item 10); until it arrives only the intro and contact line show.
export function Legal({ g, crumbs, d, which, updated }: { g: GlobalData; crumbs: Crumb[] | null; d: LegalData; which: "privacy" | "terms"; updated: string | null }) {
  const c = d.copy;
  const n = which === "privacy" ? 1 : 2;
  // Terms: option A (website terms) ships until the client answers strategy Q12.
  const intro = which === "privacy" ? c["1.intro"] : c["2.intro-option-a-website-terms"];
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<Copy c={c[`${n}.heading`]} />}>
        {updated ? (
          <p className="v2-intro">
            <Copy c={fill(c[`${n}.last-updated-label`], { date: updated })} />
          </p>
        ) : null}
        <p className="v2-intro">
          <Copy c={intro} />
        </p>
      </PageHead>
      <section className="v2-box" aria-labelledby="legal-contact-h">
        <div className="v2-in v2-article">
          {d.bodyHtml ? <Rich html={d.bodyHtml} /> : null}
          <h2 className="v2-h2" id="legal-contact-h" style={{ marginTop: d.bodyHtml ? 56 : 0, fontSize: "clamp(28px, 2.8vw, 40px)" }}>
            <Copy c={c[`${n}.contact-heading`]} />
          </h2>
          <p className="v2-intro">
            <Copy c={c[`${n}.contact-line`]} link={c[`${n}.contact-email-link`]} linkClass="v2-link" />
          </p>
        </div>
      </section>
    </>
  );
}

// T13 404: answers with status 404; links back to the main pages.
export function NotFound({ g, d }: { g: GlobalData; d: FixedPage }) {
  const c = d.copy;
  const links = ["1.link-1", "1.link-2", "1.link-3", "1.link-4"].map((k) => c[k]);
  return (
    <PageHead g={g} crumbs={null} h1={<Copy c={c["1.heading"]} />}>
      <p className="v2-intro">
        <Copy c={c["1.text"]} />
      </p>
      <ul className="v2-chips" style={{ justifyContent: "flex-start", marginTop: 32 }}>
        {links.map((l, i) =>
          l?.href ? (
            <li key={i}>
              <a className="v2-chip" href={safeHref(l.href)}>
                <Copy c={l} />
              </a>
            </li>
          ) : null,
        )}
      </ul>
    </PageHead>
  );
}
