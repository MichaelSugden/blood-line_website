import type { HomeData } from "@workspace/content";
import { safeHref } from "@workspace/content/rich-text";
import { FIXED_PATHS } from "@workspace/i18n";
import { HeroCanvas } from "../components/hero-canvas";
import { ArrowRight, ArrowUpRight } from "../components/icons";
import { Copy, fill, Picture, plain, T } from "../components/text";

const two = (n: number) => String(n).padStart(2, "0");

// T01, a port of the approved V2 home page (docs/design/mockup.html#v2) with content from the database.
export function Home({ d, regionText }: { d: HomeData; regionText: { heading: string; cities: string }[] }) {
  const c = d.copy;
  return (
    <>
      <section className="v2-box v2-hero" aria-labelledby="h1">
        <HeroCanvas />
        <div className="v2-hero-in">
          <p className="v2-eyebrow c">
            <Copy c={c["1.eyebrow"]} />
          </p>
          <h1 className="v2-h1" id="h1">
            <Copy c={c["1.heading"]} accent={1} />
          </h1>
          <p className="v2-intro">
            <Copy c={c["1.intro"]} />
          </p>
          <ul className="v2-chips">
            <li>
              <a className="v2-chip" href="#labels">
                <Copy c={c["1.chip-1-anchor-labels"]} />
              </a>
            </li>
            <li className="dot" aria-hidden="true" />
            <li>
              <a className="v2-chip" href="#cases">
                <Copy c={c["1.chip-2-anchor-cases"]} />
              </a>
            </li>
          </ul>
          <a className="v2-btn" href={FIXED_PATHS.contact.en}>
            <Copy c={c["1.button-to-contact"]} /> <ArrowRight />
          </a>
          <a className="v2-sub" href="#family">
            <Copy c={c["1.link-anchor-family"]} />
          </a>
        </div>
      </section>

      <section className="v2-box" id="family" aria-labelledby="family-h">
        <div className="v2-in">
          <div className="v2-head">
            <div>
              <p className="v2-eyebrow">
                <Copy c={c["2.eyebrow"]} />
              </p>
              <h2 className="v2-h2" id="family-h">
                <Copy c={c["2.heading"]} accent={1} />
              </h2>
              <p className="v2-intro">
                <Copy c={c["2.intro"]} />
              </p>
            </div>
            <a className="v2-more" href={FIXED_PATHS.team.en}>
              <Copy c={c["2.link-to-about-us-meet-the-team"]} /> <ArrowUpRight />
            </a>
          </div>
          <div className="v2-places">
            {d.regions.map((r, i) => (
              <article className="v2-place" key={r.region}>
                <Picture m={r.image} sizes="(max-width: 900px) 100vw, 50vw" />
                <p className="v2-tag">
                  <Copy c={c[`2.card-${i + 1}-tag`]} />
                </p>
                <h3>
                  <T v={regionText[i]?.heading} />
                </h3>
                <p>
                  <T v={regionText[i]?.cities} />
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="v2-box" aria-labelledby="why-h">
        <div className="v2-in v2-why">
          <div>
            <p className="v2-eyebrow">
              <Copy c={c["3.eyebrow"]} />
            </p>
            <h2 className="v2-h2" id="why-h">
              <Copy c={c["3.heading"]} accent={1} />
            </h2>
          </div>
          <div className="v2-why-t">
            <p className="lead">
              <Copy c={c["3.lead"]} />
            </p>
            <p>
              <Copy c={c["3.paragraph-2"]} />
            </p>
            <p>
              <Copy c={c["3.paragraph-3"]} />
            </p>
          </div>
        </div>
      </section>

      <section className="v2-box v2-feature" aria-labelledby="choose-h">
        <img className="v2-glow" src="/design/glow.webp" width={635} height={677} alt="" loading="lazy" decoding="async" />
        <div className="v2-in">
          <h2 className="v2-h2" id="choose-h" style={{ marginTop: 0 }}>
            <Copy c={c["4.heading"]} accent={1} />
          </h2>
          <ol className="v2-steps">
            {[1, 2, 3, 4].map((n) => (
              <li className={`v2-step${n === 1 ? " on" : ""}`} key={n}>
                <span className="v2-step-n" aria-hidden="true">
                  <Copy c={c[`4.step-${n}-number`]} />
                </span>
                <h3>
                  <Copy c={c[`4.step-${n}-title`]} />
                </h3>
                <p>
                  <Copy c={c[`4.step-${n}-text`]} />
                </p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="v2-box v2-numbers" aria-labelledby="num-h">
        <img className="v2-numbg" src="/design/numbers.webp" width={640} height={310} alt="" loading="lazy" decoding="async" />
        <div className="v2-in">
          <div className="v2-head">
            <h2 className="v2-h2" id="num-h" style={{ marginTop: 0 }}>
              <Copy c={c["5.heading"]} accent={1} />
            </h2>
            <p>
              <Copy c={c["5.intro"]} />
            </p>
          </div>
          <ul className="v2-nums">
            {[1, 2, 3, 4, 5]
              .filter((n) => c[`5.figure-${n}`] && c[`5.figure-${n}-label`])
              .map((n) => (
                <li key={n}>
                  <b className={n === 1 ? "acc" : undefined}>
                    <Copy c={c[`5.figure-${n}`]} />
                  </b>
                  <span className="lbl">
                    <Copy c={c[`5.figure-${n}-label`]} />
                  </span>
                </li>
              ))}
          </ul>
        </div>
      </section>

      <section className="v2-box" aria-labelledby="values-h">
        <div className="v2-in">
          <p className="v2-eyebrow">
            <Copy c={c["6.eyebrow"]} />
          </p>
          <h2 className="v2-h2" id="values-h">
            <Copy c={c["6.heading"]} accent={1} />
          </h2>
          <ol className="v2-cards">
            {[1, 2, 3, 4, 5].map((n) => (
              <li className={n > 3 ? "w3" : undefined} key={n}>
                <div className="v2-card">
                  <p className="v2-tag" aria-hidden="true">
                    <Copy c={c[`6.card-${n}-tag`]} />
                  </p>
                  <h3>
                    <Copy c={c[`6.card-${n}-title`]} />
                  </h3>
                  <p>
                    <Copy c={c[`6.card-${n}-text`]} />
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="v2-box" id="labels" aria-labelledby="labels-h">
        <div className="v2-in">
          <p className="v2-eyebrow">
            <Copy c={c["7.eyebrow"]} />
          </p>
          <h2 className="v2-h2" id="labels-h">
            <Copy c={c["7.heading"]} accent={1} />
          </h2>
          <ul className="v2-cards v2-labels">
            {d.labels.map((l, i) => {
              const href = l.websiteUrl ? safeHref(l.websiteUrl) : undefined;
              const body = (
                <>
                  <span className="v2-card-top">
                    <span className="v2-tag">
                      <Copy c={fill(c["7.card-tag-pattern"], { "two-digit position": two(i + 1), "discipline line": plain(l.discipline) })} />
                    </span>
                    <span className="v2-badge">{l.countries.join(", ")}</span>
                  </span>
                  <span className="v2-logo">
                    <Picture m={l.logo} sizes="150px" emptyAlt />
                  </span>
                  <h3>
                    <T v={l.name} />
                  </h3>
                  <p>
                    <T v={l.tagline} />
                  </p>
                  <span className="v2-round go" aria-hidden="true">
                    <ArrowUpRight />
                  </span>
                </>
              );
              return (
                <li className={i < 2 ? "w3" : undefined} key={l.key}>
                  {href ? (
                    <a className="v2-card" href={href}>
                      {body}
                    </a>
                  ) : (
                    <div className="v2-card">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="v2-box" id="cases" aria-labelledby="cases-h">
        <div className="v2-in">
          <p className="v2-eyebrow">
            <Copy c={c["8.eyebrow"]} />
          </p>
          <h2 className="v2-h2" id="cases-h">
            <Copy c={c["8.heading"]} accent={1} />
          </h2>
          {d.clientLogos.length ? (
            <ul className="v2-clients">
              {d.clientLogos.map((logo) =>
                logo.logo ? (
                  <li key={logo.id}>
                    <Picture m={logo.logo} sizes="116px" alt={plain(logo.name)} />
                  </li>
                ) : null,
              )}
            </ul>
          ) : null}
          <ul className="v2-cases">
            {d.caseStudies.map((cs) => (
              <li key={cs.id}>
                <a className="v2-case" href={cs.path}>
                  <div className="img">
                    <Picture m={cs.image} sizes="(max-width: 700px) 100vw, (max-width: 1180px) 50vw, 400px" emptyAlt />
                  </div>
                  <p className="v2-case-k">
                    <T v={cs.clientName} />
                  </p>
                  <h3>
                    <T v={cs.cardTitle} />
                  </h3>
                  {cs.primaryService ? (
                    <p className="v2-case-s">
                      <T v={cs.primaryService.name} />
                    </p>
                  ) : null}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="v2-box v2-statement" aria-labelledby="group-h">
        <img src="/design/statement.webp" width={1351} height={760} alt="" loading="lazy" decoding="async" />
        <div className="v2-in">
          <h2 className="v2-eyebrow" id="group-h">
            <Copy c={c["9.heading-styled-as-eyebrow"]} />
          </h2>
          <p className="stmt">
            <Copy c={c["9.statement"]} accent={5} />
          </p>
          <div className="cols">
            <p>
              <Copy c={c["9.column-1"]} />
            </p>
            <p>
              <Copy c={c["9.column-2"]} />
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
