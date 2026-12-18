import type { GlobalData, TeamData } from "@workspace/content";
import { FIXED_PATHS } from "@workspace/i18n";
import { PageHead, Section } from "../components/blocks";
import { ArrowUpRight } from "../components/icons";
import { Copy, fill, Picture, plain, T } from "../components/text";
import type { Crumb } from "../routes";

const initials = (first: string, last: string | null) => `${first.charAt(0)}${last ? last.charAt(0) : ""}`.toUpperCase();

// T05 Meet the team. The label filter is a plain link (?label=), read on the server, so it works without scripts.
export function Team({ g, crumbs, d }: { g: GlobalData; crumbs: Crumb[] | null; d: TeamData }) {
  const c = d.copy;
  const gc = g.copy;
  const withMembers = d.labels.filter((l) => l.count > 0);
  const active = d.labels.find((l) => l.key === d.filter.label);
  const groups = (active ? [active] : withMembers)
    .map((l) => ({ label: l, members: d.members.filter((m) => m.labelKeys.includes(l.key)) }))
    .filter((grp) => grp.members.length > 0);

  let body;
  if (d.filter.unknown) {
    body = (
      <p className="v2-empty">
        <Copy c={gc["8.team-filter-with-an-unknown-label-in-the-address"]} />{" "}
        <a href={FIXED_PATHS.team.en}>
          <Copy c={gc["8.team-filter-reset-link"]} />
        </a>
      </p>
    );
  } else if (!groups.length) {
    body = (
      <p className="v2-empty">
        <Copy c={gc["8.team-page-with-no-published-member"]} link={{ text: gc["8.team-page-link-in-that-line"]?.text ?? "", href: FIXED_PATHS.about.en }} />
      </p>
    );
  } else {
    body = groups.map(({ label, members }) => (
      <div className="v2-group" key={label.key}>
        <div className="v2-group-head">
          <h2 id={`grp-${label.key}`}>
            <Copy c={fill(c["3.group-heading"], { "label name": plain(label.name) })} />
          </h2>
          <a className="v2-more" href={`${FIXED_PATHS.about.en}#${label.key}`}>
            <Copy c={fill(c["3.group-link-to-about-us-anchor-id"], { "label name": plain(label.name) })} /> <ArrowUpRight />
          </a>
        </div>
        <ul className="v2-members">
          {members.map((m) => {
            const name = [m.firstName, m.lastName].filter(Boolean).join(" ");
            const alt = fill(c["3.photo-alt-default-pattern"], { "first name": m.firstName, surname: m.lastName ?? "", role: m.role ?? "" });
            return (
              <li className="v2-member" key={m.id}>
                <div className="ph">
                  {m.photo ? (
                    <Picture m={m.photo} sizes="(max-width: 900px) 50vw, 280px" alt={m.photo.alt ? plain(m.photo.alt) : m.role ? plain(alt?.text) : name} />
                  ) : (
                    <span className="ini" aria-hidden="true">
                      {initials(m.firstName, m.lastName)}
                    </span>
                  )}
                </div>
                <h3>
                  <T v={name} />
                </h3>
                {m.role ? (
                  <p>
                    <T v={m.role} />
                  </p>
                ) : null}
                {m.city ? (
                  <p>
                    <T v={m.city} />
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      </div>
    ));
  }

  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<Copy c={c["1.heading"]} />}>
        <p className="v2-intro">
          <Copy c={c["1.intro"]} />
        </p>
        {withMembers.length ? (
          <nav className="v2-filter" aria-label={c["2.filter-group-name"]?.text}>
            <ul>
              <li>
                <a className="v2-chip" href={FIXED_PATHS.team.en} aria-current={!active && !d.filter.unknown ? "page" : undefined}>
                  <Copy c={c["2.first-chip-to-the-unfiltered-page"]} />
                </a>
              </li>
              {withMembers.map((l) => (
                <li key={l.key}>
                  <a className="v2-chip" href={`${FIXED_PATHS.team.en}?label=${encodeURIComponent(l.key)}`} aria-current={active?.key === l.key ? "page" : undefined}>
                    <T v={l.name} />
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        {withMembers.length && !d.filter.unknown ? (
          <p className="sr-only" role="status">
            <Copy c={active ? fill(c["2.result-line-visually-hidden-announced-after-filtering"], { "label name": plain(active.name) }) : c["2.result-line-for-all-visually-hidden"]} />
          </p>
        ) : null}
      </PageHead>
      <Section labelledBy={groups.length && !d.filter.unknown ? `grp-${groups[0]?.label.key}` : "h1"}>{body}</Section>
    </>
  );
}
