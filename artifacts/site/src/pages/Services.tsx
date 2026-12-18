import type { CaseCard, GlobalData, ServicePageData, ServicesOverviewData } from "@workspace/content";
import { FIXED_PATHS } from "@workspace/i18n";
import { CaseCardItem, H2, PageHead, Section } from "../components/blocks";
import { ArrowUpRight } from "../components/icons";
import { Copy, fill, plain, Rich, T } from "../components/text";
import type { Crumb } from "../routes";

const two = (n: number) => String(n).padStart(2, "0");

// T02 Services overview.
export function ServicesOverview({ g, crumbs, d, cases }: { g: GlobalData; crumbs: Crumb[] | null; d: ServicesOverviewData; cases: CaseCard[] }) {
  const c = d.copy;
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<Copy c={c["1.heading"]} />}>
        <p className="v2-intro">
          <Copy c={c["1.intro-paragraph-1"]} />
        </p>
        <p className="v2-intro">
          <Copy c={c["1.intro-paragraph-2"]} />
        </p>
      </PageHead>

      <Section labelledBy="disc-h">
        <H2 id="disc-h" c={c["2.section-heading"]} accent={1} />
        <ul className="v2-cards">
          {d.services.map((s) => (
            <li key={s.id} id={s.anchor}>
              <div className="v2-card v2-teaser">
                <h3 style={{ marginTop: 0 }}>
                  <a href={s.path}>
                    <T v={s.name} />
                  </a>
                </h3>
                <p>
                  <T v={s.subtitle} />
                </p>
                <ul>
                  {s.keyServices.slice(0, 3).map((k) => (
                    <li key={k.title}>
                      <T v={k.title} />
                    </li>
                  ))}
                </ul>
                <span className="v2-round go" aria-hidden="true">
                  <ArrowUpRight />
                </span>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy="connect-h">
        <div className="v2-two">
          <H2 id="connect-h" c={c["3.section-heading"]} accent={1} />
          <div className="v2-text">
            <p>
              <Copy c={c["3.paragraph-1"]} />
            </p>
            <p>
              <Copy c={c["3.paragraph-2"]} />
            </p>
            <p>
              <Copy c={c["3.paragraph-3"]} link={c["3.link-in-paragraph-3-to-services-marketing-consultancy"]} linkClass="v2-link" />
            </p>
          </div>
        </div>
      </Section>

      {cases.length ? (
        <Section labelledBy="sel-h">
          <H2 id="sel-h" c={c["4.section-heading"]} accent={1} />
          <p className="v2-section-intro">
            <Copy c={c["4.section-intro"]} />
          </p>
          <ul className="v2-cases">
            {cases.map((cs) => (
              <li key={cs.id}>
                <CaseCardItem cs={cs} level="h3" />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

// T03 Service page.
export function ServicePage({ g, crumbs, d }: { g: GlobalData; crumbs: Crumb[] | null; d: ServicePageData }) {
  const c = d.copy;
  const s = d.service;
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<T v={s.name} />}>
        <p className="lead">
          <T v={s.subtitle} />
        </p>
        <Rich html={s.introHtml} className="prose prose-narrow v2-intro" />
      </PageHead>

      <Section labelledBy="key-h">
        <H2 id="key-h" c={c["6.key-services-heading"]} />
        <ul className="v2-tiles">
          {s.keyServices.map((k) => (
            <li className="v2-tile" key={k.title}>
              <h3>
                <T v={k.title} />
              </h3>
              <p>
                <T v={k.text} />
              </p>
            </li>
          ))}
        </ul>
        {s.idealFor.length ? (
          <div style={{ marginTop: 72 }}>
            <h2 className="v2-h2" id="ideal-h" style={{ marginTop: 0, fontSize: "clamp(28px, 2.8vw, 40px)" }}>
              <Copy c={c["6.ideal-for-heading-shown-only-when-the-list-has-items"]} />
            </h2>
            <ul className="v2-ticks">
              {s.idealFor.map((item) => (
                <li key={item}>
                  <T v={item} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Section>

      {s.processSteps.length ? (
        <Section labelledBy="process-h" className="v2-feature">
          <H2 id="process-h" c={c["6.process-heading"]} accent={1} />
          <ol className="v2-steps">
            {s.processSteps.map((step, i) => (
              <li className={`v2-step${i === 0 ? " on" : ""}`} key={step.title}>
                <span className="v2-step-n" aria-hidden="true">
                  <Copy c={fill(c["6.process-step-number"], { "two-digit step number": two(i + 1) })} />
                </span>
                <h3>
                  <T v={step.title} />
                </h3>
                <p>
                  <T v={step.text} />
                </p>
              </li>
            ))}
          </ol>
        </Section>
      ) : null}

      {d.labels.length ? (
        <Section labelledBy="who-h">
          <H2 id="who-h" c={c["6.who-delivers-it-heading"]} accent={1} />
          <p className="v2-section-intro">
            <Copy c={c["6.who-delivers-it-intro"]} />
          </p>
          <ul className="v2-delivers">
            {d.labels.map((l) => (
              <li className="v2-tile" key={l.key}>
                <h3>
                  <T v={l.name} />
                </h3>
                <p>
                  <T v={l.discipline} />
                </p>
                <a className="v2-more" href={`${FIXED_PATHS.about.en}#${l.key}`}>
                  <Copy c={fill(c["6.label-link-to-about-us-anchor-id"], { "label name": plain(l.name) })} /> <ArrowUpRight />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {d.caseStudies.length ? (
        <Section labelledBy="rel-h">
          <H2 id="rel-h" c={c["6.related-case-studies-heading-hidden-when-there-are-none"]} accent={1} />
          <ul className="v2-cases">
            {d.caseStudies.slice(0, 3).map((cs) => (
              <li key={cs.id}>
                <CaseCardItem cs={cs} level="h3" />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
