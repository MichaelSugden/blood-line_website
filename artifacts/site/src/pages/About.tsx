import type { AboutData, GlobalData } from "@workspace/content";
import { safeHref } from "@workspace/content/rich-text";
import { FIXED_PATHS } from "@workspace/i18n";
import { H2, PageHead, Section } from "../components/blocks";
import { ArrowUpRight } from "../components/icons";
import { Copy, fill, Picture, plain, Rich, T } from "../components/text";
import type { Crumb } from "../routes";

// T04 About, with one section per label (anchor id = label key).
export function About({ g, crumbs, d }: { g: GlobalData; crumbs: Crumb[] | null; d: AboutData }) {
  const c = d.copy;
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<Copy c={c["1.heading"]} />}>
        <p className="lead">
          <Copy c={c["1.paragraph-1"]} />
        </p>
        {[2, 3, 4].map((n) => (
          <p className="v2-intro" key={n}>
            <Copy c={c[`1.paragraph-${n}`]} />
          </p>
        ))}
      </PageHead>

      <Section labelledBy="reasons-h" className="v2-feature">
        <H2 id="reasons-h" c={c["2.section-heading"]} accent={1} />
        <ul className="v2-tiles">
          {[1, 2, 3, 4].map((n) => (
            <li className="v2-tile" key={n}>
              <h3>
                <Copy c={c[`2.reason-${n}-title`]} />
              </h3>
              <p>
                <Copy c={c[`2.reason-${n}-text`]} />
              </p>
            </li>
          ))}
        </ul>
      </Section>

      <Section labelledBy="team-h">
        <div className="v2-two">
          <H2 id="team-h" c={c["3.section-heading"]} accent={1} />
          <div className="v2-text">
            <p>
              <Copy c={c["3.paragraph-1"]} />
            </p>
            <p>
              <Copy c={c["3.paragraph-2"]} />
            </p>
          </div>
        </div>
        <p className="v2-stmt-line">
          <Copy c={c["3.statement"]} accent={4} />
        </p>
        <div>
          {d.labels.map((l) => {
            const site = l.websiteUrl ? safeHref(l.websiteUrl) : undefined;
            return (
              <article className="v2-label" id={l.key} key={l.key} aria-labelledby={`label-${l.key}`}>
                <div>
                  <span className="v2-logo">
                    <Picture m={l.logo} sizes="150px" emptyAlt />
                  </span>
                  <h3 id={`label-${l.key}`}>
                    <T v={l.name} />
                  </h3>
                  <p className="meta">
                    <span className="v2-tag">
                      <T v={l.discipline} />
                    </span>
                    <span className="v2-badge">{l.countries.join(", ")}</span>
                  </p>
                </div>
                <div>
                  <Rich html={l.descriptionHtml} />
                  {l.services.length ? (
                    <div className="svc">
                      <Copy c={c["4.services-line-label"]} />{" "}
                      <ul>
                        {l.services.map((s) => (
                          <li key={s.id}>
                            <a className="v2-link" href={s.path}>
                              <T v={s.name} />
                            </a>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <div className="links">
                    {l.publishedTeamCount > 0 ? (
                      <a className="v2-more" href={`${FIXED_PATHS.team.en}?label=${encodeURIComponent(l.key)}`}>
                        <Copy c={fill(c["4.team-link-pattern-to-about-us-meet-the-team-label-anchor-id"], { "label name": plain(l.name) })} /> <ArrowUpRight />
                      </a>
                    ) : null}
                    {site ? (
                      <a className="v2-more" href={site}>
                        <Copy c={fill(c["4.website-link-pattern-external"], { "label name": plain(l.name) })} /> <ArrowUpRight />
                      </a>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </Section>

      <Section labelledBy="long-h">
        <div className="v2-two">
          <H2 id="long-h" c={c["5.section-heading"]} accent={1} />
          <div className="v2-text">
            <p>
              <Copy c={c["5.paragraph-1"]} />
            </p>
            <p>
              <Copy c={c["5.paragraph-2"]} />
            </p>
          </div>
        </div>
      </Section>
    </>
  );
}
