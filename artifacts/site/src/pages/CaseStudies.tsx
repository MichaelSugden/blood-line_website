import type { CaseStudyIndexData, CaseStudyPageData, GlobalData, MediaView } from "@workspace/content";
import { FIXED_PATHS } from "@workspace/i18n";
import { CaseCardItem, H2, PageHead, Section } from "../components/blocks";
import { Copy, fill, Picture, plain, Rich, T } from "../components/text";
import type { Crumb } from "../routes";

// T06 Case study index; the discipline filter is a plain link (?service=), read on the server.
export function CaseStudyIndex({ g, crumbs, d }: { g: GlobalData; crumbs: Crumb[] | null; d: CaseStudyIndexData }) {
  const c = d.copy;
  const gc = g.copy;
  const active = d.services.find((s) => s.slug === d.filter.service);
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<Copy c={c["1.heading"]} />}>
        <p className="v2-intro">
          <Copy c={c["1.intro"]} />
        </p>
        {d.services.length ? (
          <nav className="v2-filter" aria-label={c["2.filter-group-name"]?.text}>
            <ul>
              <li>
                <a className="v2-chip" href={FIXED_PATHS.caseStudies.en} aria-current={!active && !d.filter.unknown ? "page" : undefined}>
                  <Copy c={c["2.first-chip-to-the-unfiltered-page"]} />
                </a>
              </li>
              {d.services.map((s) => (
                <li key={s.id}>
                  <a className="v2-chip" href={`${FIXED_PATHS.caseStudies.en}?service=${encodeURIComponent(s.slug)}`} aria-current={active?.id === s.id ? "page" : undefined}>
                    <T v={s.name} />
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {active ? (
          <p className="sr-only" role="status">
            <Copy c={fill(c["2.result-line-visually-hidden-announced-after-filtering"], { "service name": plain(active.name) })} />
          </p>
        ) : null}
      </PageHead>
      <section className="v2-box">
        <div className="v2-in">
          {d.filter.unknown ? (
            <p className="v2-empty">
              <Copy c={gc["8.case-study-filter-with-an-unknown-discipline-in-the-address"]} />{" "}
              <a href={FIXED_PATHS.caseStudies.en}>
                <Copy c={gc["8.case-study-filter-reset-link"]} />
              </a>
            </p>
          ) : (
            <ul className="v2-cases" style={{ marginTop: 0 }}>
              {d.caseStudies.map((cs) => (
                <li key={cs.id}>
                  <CaseCardItem cs={cs} level="h2" tags={{ label: c["3.discipline-tags-name-visually-hidden"] }} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

function Figure({ m, priority }: { m: MediaView | null; priority?: boolean }) {
  if (!m) return null;
  return (
    <>
      <figure>
        <Picture m={m} sizes="(max-width: 900px) 100vw, 640px" priority={priority} />
      </figure>
      {m.caption ? (
        <p className="v2-figcap">
          <T v={m.caption} />
        </p>
      ) : null}
    </>
  );
}

const SECTIONS = ["about", "challenge", "strategy", "results"] as const;

// T07 Case study detail.
export function CaseStudy({ g, crumbs, d }: { g: GlobalData; crumbs: Crumb[] | null; d: CaseStudyPageData }) {
  const c = d.copy;
  const cs = d.caseStudy;
  return (
    <>
      <PageHead
        g={g}
        crumbs={crumbs}
        eyebrow={
          <>
            {cs.services.length ? (
              <div className="meta-row">
                <p className="sr-only">
                  <Copy c={c["5.discipline-tags-name-visually-hidden"]} />
                </p>
                <ul className="meta-row">
                  {cs.services.map((s) => (
                    <li key={s.id}>
                      <a href={s.path}>
                        <T v={s.name} />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p className="v2-client">
              <T v={cs.clientName} />
            </p>
          </>
        }
        h1={<T v={cs.title} />}
      >
        <p className="v2-intro">
          <T v={cs.subtitle} />
        </p>
        {cs.metrics.length ? (
          <div>
            <h2 className="sr-only">
              <Copy c={c["5.result-figures-name-visually-hidden"]} />
            </h2>
            <ul className="v2-metrics">
              {cs.metrics.map((m) => (
                <li key={m.label}>
                  <b>
                    <T v={m.value} />
                  </b>
                  <span>
                    <T v={m.label} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {cs.hero ? (
          <div className="v2-hero-img">
            <Picture m={cs.hero} sizes="(max-width: 1240px) 100vw, 1184px" priority />
          </div>
        ) : null}
      </PageHead>

      <section className="v2-box">
        <div className="v2-in">
          {SECTIONS.map((key, i) => (
            <div className="v2-chapter" key={key}>
              <div>
                <span className="num" aria-hidden="true">
                  <Copy c={c[`5.section-${i + 1}-number`]} />
                </span>
                <h2 id={`ch-${key}`}>
                  <Copy c={c[`5.section-${i + 1}-heading`]} />
                </h2>
              </div>
              <div>
                <Rich html={cs.sections[key]} />
                <Figure m={cs.sectionImages[key]} />
              </div>
            </div>
          ))}
          {cs.gallery.length ? (
            <div className="v2-chapter">
              <div />
              <div>
                <p className="v2-tag">
                  <Copy c={c["5.image-gallery-name-only-when-more-images-are-set"]} />
                </p>
                <div className="v2-gallery">
                  {cs.gallery.map((m) => (
                    <figure key={m.id}>
                      <Picture m={m} sizes="(max-width: 560px) 100vw, 400px" />
                    </figure>
                  ))}
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {cs.labels.length ? (
        <Section labelledBy="labels-h">
          <H2 id="labels-h" c={c["5.labels-heading"]} />
          <ul className="v2-pills">
            {cs.labels.map((l) => (
              <li key={l.key}>
                <a className="v2-chip" href={`${FIXED_PATHS.about.en}#${l.key}`}>
                  <Copy c={fill(c["5.label-link-to-about-us-anchor-id"], { "label name": plain(l.name) })} />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {cs.more.length ? (
        <Section labelledBy="more-h">
          <H2 id="more-h" c={c["5.more-cases-heading"]} accent={2} />
          <ul className="v2-cases">
            {cs.more.map((m) => (
              <li key={m.id}>
                <CaseCardItem cs={m} level="h3" />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
