import type { CaseCard, CopyView, GlobalData } from "@workspace/content";
import type { ReactNode } from "react";
import type { Crumb } from "../routes";
import { Breadcrumbs } from "./chrome";
import { Copy, Picture, T } from "./text";

// First box of every inner page: breadcrumbs, H1 and the lines under it.
export function PageHead({ g, crumbs, h1, children, eyebrow }: { g: GlobalData; crumbs: Crumb[] | null; h1: ReactNode; children?: ReactNode; eyebrow?: ReactNode }) {
  return (
    <section className="v2-box v2-pagehead" aria-labelledby="h1">
      <div className="v2-in">
        {crumbs ? <Breadcrumbs g={g} crumbs={crumbs} /> : null}
        {eyebrow}
        <h1 className="v2-h1" id="h1">
          {h1}
        </h1>
        {children}
      </div>
    </section>
  );
}

export function Section({ id, labelledBy, children, className }: { id?: string; labelledBy: string; children: ReactNode; className?: string }) {
  return (
    <section className={`v2-box${className ? ` ${className}` : ""}`} id={id} aria-labelledby={labelledBy}>
      <div className="v2-in">{children}</div>
    </section>
  );
}

export function H2({ id, c, accent }: { id: string; c: CopyView | undefined; accent?: number }) {
  return (
    <h2 className="v2-h2" id={id} style={{ marginTop: 0 }}>
      <Copy c={c} accent={accent} />
    </h2>
  );
}

type CaseCardProps = {
  cs: CaseCard;
  level: "h2" | "h3";
  // Discipline tags link to service pages (case study index); elsewhere the primary discipline is plain text.
  tags?: { label: CopyView | undefined };
};

// Case card from V2. With tags the title is the stretched link, so the tag links are not nested inside it.
export function CaseCardItem({ cs, level, tags }: CaseCardProps) {
  const Heading = level;
  const img = (
    <div className="img">
      <Picture m={cs.image} sizes="(max-width: 700px) 100vw, (max-width: 1180px) 50vw, 400px" emptyAlt />
    </div>
  );
  if (!tags) {
    return (
      <a className="v2-case" href={cs.path}>
        {img}
        <p className="v2-case-k">
          <T v={cs.clientName} />
        </p>
        <Heading>
          <T v={cs.cardTitle} />
        </Heading>
        {cs.primaryService ? (
          <p className="v2-case-s">
            <T v={cs.primaryService.name} />
          </p>
        ) : null}
      </a>
    );
  }
  return (
    <article className="v2-case">
      {img}
      <p className="v2-case-k">
        <T v={cs.clientName} />
      </p>
      <Heading>
        <a className="stretch" href={cs.path}>
          <T v={cs.cardTitle} />
        </a>
      </Heading>
      {cs.services.length ? (
        <div className="tags">
          <p className="sr-only">
            <Copy c={tags.label} />
          </p>
          <ul className="tags" style={{ margin: 0 }}>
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
    </article>
  );
}
