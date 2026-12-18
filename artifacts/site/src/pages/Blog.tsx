import type { BlogIndexData, GlobalData, PostCard, PostPageData } from "@workspace/content";
import { FIXED_PATHS } from "@workspace/i18n";
import { H2, PageHead, Section } from "../components/blocks";
import { Copy, fill, Picture, plain, Rich, T } from "../components/text";
import type { Crumb, PostDates } from "../routes";

function PostCardItem({ p, dates, level }: { p: PostCard; dates: PostDates; level: "h2" | "h3" }) {
  const Heading = level;
  const when = dates[p.id];
  return (
    <article className="v2-post">
      {p.cover ? (
        <div className="img">
          <Picture m={p.cover} sizes="(max-width: 700px) 100vw, 400px" emptyAlt />
        </div>
      ) : null}
      {when ? (
        <time className="when" dateTime={when.iso}>
          {when.published}
        </time>
      ) : null}
      <Heading>
        <a href={p.path}>
          <T v={p.title} />
        </a>
      </Heading>
      <p className="excerpt">
        <T v={p.excerpt} />
      </p>
      {p.label ? (
        <p className="lbl">
          <T v={p.label.name} />
        </p>
      ) : null}
    </article>
  );
}

// T08 Blog index: newest first, 12 per page (?page=n).
export function BlogIndex({ g, crumbs, d, dates, page, pages }: { g: GlobalData; crumbs: Crumb[] | null; d: BlogIndexData; dates: PostDates; page: number; pages: number }) {
  const c = d.copy;
  const gc = g.copy;
  const href = (n: number) => (n === 1 ? FIXED_PATHS.blog.en : `${FIXED_PATHS.blog.en}?page=${n}`);
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<Copy c={c["1.heading"]} />}>
        <p className="v2-intro">
          <Copy c={c["1.intro"]} />
        </p>
      </PageHead>
      <section className="v2-box">
        <div className="v2-in">
          {d.posts.length ? (
            <ul className="v2-posts" style={{ marginTop: 0 }}>
              {d.posts.map((p) => (
                <li key={p.id} style={{ display: "flex" }}>
                  <PostCardItem p={p} dates={dates} level="h2" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="v2-empty">
              <Copy c={gc["8.blog-index-with-no-published-post-in-this-language"]} />{" "}
              <a href={FIXED_PATHS.caseStudies.en}>
                <Copy c={gc["8.blog-index-link-under-the-empty-line"]} />
              </a>
            </p>
          )}
          {pages > 1 ? (
            <nav className="v2-pager" aria-label={c["3.pagination-name"]?.text}>
              {page > 1 ? (
                <a className="v2-ghost" href={href(page - 1)}>
                  <Copy c={c["3.previous-link"]} />
                </a>
              ) : null}
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) =>
                n === page ? (
                  <span key={n} className="v2-chip" aria-current="page">
                    <Copy c={fill(c["3.current-page"], { n: String(n) })} />
                  </span>
                ) : (
                  <a key={n} className="v2-chip" href={href(n)} aria-label={fill(c["3.page-link-name"], { n: String(n) })?.text}>
                    {n}
                  </a>
                ),
              )}
              {page < pages ? (
                <a className="v2-ghost" href={href(page + 1)}>
                  <Copy c={c["3.next-link"]} />
                </a>
              ) : null}
            </nav>
          ) : null}
        </div>
      </section>
    </>
  );
}

// T09 Blog article.
export function Post({ g, crumbs, d, dates }: { g: GlobalData; crumbs: Crumb[] | null; d: PostPageData; dates: PostDates }) {
  const c = d.copy;
  const p = d.post;
  const when = dates[p.id];
  const related = p.relatedServices.length > 0 || p.relatedCase;
  return (
    <>
      <PageHead g={g} crumbs={crumbs} h1={<T v={p.title} />}>
        <div className="meta-row" style={{ marginTop: 24 }}>
          {when ? (
            <span>
              <Copy c={c["5.published-label"]} />{" "}
              <time dateTime={when.iso}>{when.published}</time>
            </span>
          ) : null}
          {when?.updated ? (
            <span>
              <Copy c={c["5.updated-label-only-when-the-updated-date-differs"]} />{" "}
              <time dateTime={when.isoUpdated}>{when.updated}</time>
            </span>
          ) : null}
          {p.author ? (
            <span>
              <Copy
                c={fill(c["5.author-line-only-when-an-author-is-set"], {
                  "first name": plain(p.author.firstName),
                  surname: plain(p.author.lastName),
                  role: plain(p.author.role),
                })}
              />
            </span>
          ) : null}
          {p.label ? (
            <span>
              <T v={p.label.name} />
            </span>
          ) : null}
        </div>
        {p.cover ? (
          <div className="v2-hero-img">
            <Picture m={p.cover} sizes="(max-width: 1240px) 100vw, 1184px" priority />
          </div>
        ) : null}
      </PageHead>
      <section className="v2-box">
        <div className="v2-in v2-article">
          <Rich html={p.bodyHtml} />
          {related ? (
            <div style={{ marginTop: 56 }}>
              <h2 className="v2-h2" id="related-h" style={{ fontSize: "clamp(28px, 2.8vw, 40px)" }}>
                <Copy c={c["5.related-links-heading-shown-when-a-related-service-or-case-is-set"]} />
              </h2>
              <ul className="v2-related">
                {p.relatedServices.map((s) => (
                  <li key={s.id}>
                    <a className="v2-link" href={s.path}>
                      <Copy c={fill(c["5.related-service-link-pattern"], { "service name": plain(s.name) })} />
                    </a>
                  </li>
                ))}
                {p.relatedCase ? (
                  <li>
                    <a className="v2-link" href={p.relatedCase.path}>
                      <Copy c={fill(c["5.related-case-link-pattern"], { "client name": plain(p.relatedCase.clientName) })} />
                    </a>
                  </li>
                ) : null}
              </ul>
            </div>
          ) : null}
        </div>
      </section>
      {p.more.length ? (
        <Section labelledBy="more-h">
          <H2 id="more-h" c={c["5.more-posts-heading-hidden-when-there-are-none"]} accent={1} />
          <ul className="v2-posts">
            {p.more.map((m) => (
              <li key={m.id} style={{ display: "flex" }}>
                <PostCardItem p={m} dates={dates} level="h3" />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}
