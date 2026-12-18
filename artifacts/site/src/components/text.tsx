import type { CopyView, MediaView } from "@workspace/content";
import { type ConfirmPart, confirmParts, confirmPlain, safeHref } from "@workspace/content/rich-text";
import type { ReactNode } from "react";
import { fromWire, slotToken } from "../wire";

// Every visible text field goes through these helpers: placeholders render as <span data-confirm> (ruling R6), never
// with their brackets.

const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const unescape = (s: string) => s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m);

// Parts of a fixed copy line, read back from its marked HTML (confirmHtml output).
export function copyParts(c: CopyView): ConfirmPart[] {
  const parts: ConfirmPart[] = [];
  const re = /<span data-confirm>([\s\S]*?)<\/span>/g;
  let last = 0;
  for (const m of c.html.matchAll(re)) {
    if ((m.index ?? 0) > last) parts.push({ text: unescape(c.html.slice(last, m.index)), confirm: false });
    parts.push({ text: unescape(m[1] ?? ""), confirm: true });
    last = (m.index ?? 0) + m[0].length;
  }
  if (last < c.html.length) parts.push({ text: unescape(c.html.slice(last)), confirm: false });
  return parts;
}

type Opts = {
  // Wraps the last N words of the line in the V2 gradient accent (design treatment, text unchanged).
  accent?: number;
  // Turns the first occurrence of a link line's text into a link.
  link?: CopyView | { text: string; href: string } | undefined;
  linkClass?: string;
};

function renderParts(parts: ConfirmPart[], opts: Opts = {}): ReactNode[] {
  const out: ReactNode[] = [];
  let linked = false;
  const lastPlain = parts.map((p) => !p.confirm).lastIndexOf(true);
  parts.forEach((p, i) => {
    if (p.confirm) {
      out.push(<span key={i} data-confirm="">{p.text}</span>);
      return;
    }
    let text = p.text;
    const link = opts.link;
    const href = link?.href ? safeHref(link.href) : undefined;
    if (!linked && link && href && link.text && text.includes(link.text)) {
      const at = text.indexOf(link.text);
      out.push(text.slice(0, at));
      out.push(<a key={`${i}a`} className={opts.linkClass} href={href}>{link.text}</a>);
      text = text.slice(at + link.text.length);
      linked = true;
    }
    if (opts.accent && i === lastPlain && !linked) {
      const words = text.split(" ");
      const n = Math.min(opts.accent, words.length);
      const head = words.slice(0, words.length - n).join(" ");
      out.push(head ? `${head} ` : "");
      out.push(<span key={`${i}c`} className="acc">{words.slice(words.length - n).join(" ")}</span>);
      return;
    }
    out.push(text);
  });
  return out;
}

// A fixed copy line (from lib/content pageCopy).
export function Copy({ c, ...opts }: { c: CopyView | undefined } & Opts) {
  if (!c) return null;
  return <>{renderParts(copyParts(c), opts)}</>;
}

// A plain text value from the database (raw placeholders allowed).
export function T({ v, ...opts }: { v: string | null | undefined } & Opts) {
  if (!v) return null;
  return <>{renderParts(confirmParts(fromWire(v)), opts)}</>;
}

// Text for attributes (alt, aria-label): brackets removed.
export const plain = (v: string | null | undefined) => (v ? confirmPlain(fromWire(v)) : "");

// Fills a copy pattern such as "Meet the {label name} team"; page data carries each slot as its wire token.
export function fill(c: CopyView | undefined, values: Record<string, string>): CopyView | undefined {
  if (!c) return undefined;
  const sub = (s: string) => Object.entries(values).reduce((acc, [k, v]) => acc.split(slotToken(k)).join(v), s);
  return { ...c, text: sub(c.text), html: sub(c.html) };
}

// A copy line holding a comma separated list (crumb names, quick links).
export const listOf = (c: CopyView | undefined) => (c ? c.text.split(", ").map((s) => s.trim()) : []);

// Rich text rendered on the server by renderRichText (lib/content); this is the only HTML injection point.
export function Rich({ html, className }: { html: string; className?: string }) {
  if (!html) return null;
  return <div className={className ?? "prose"} dangerouslySetInnerHTML={{ __html: html }} />;
}

type PictureProps = {
  m: MediaView | null | undefined;
  sizes: string;
  // Above the fold: no lazy loading, high fetch priority (technical SEO section 13).
  priority?: boolean;
  // Card images take an empty alt: the card title is the link text.
  emptyAlt?: boolean;
  // Overrides the stored alt (client logos take the client name).
  alt?: string;
  className?: string;
};

export function Picture({ m, sizes, priority, emptyAlt, alt: altText, className }: PictureProps) {
  if (!m) return null;
  const alt = altText ?? (emptyAlt || m.decorative ? "" : plain(m.alt));
  return (
    <picture>
      {m.sources.map((s) => (
        <source key={s.format} type={`image/${s.format}`} srcSet={s.srcset} sizes={sizes} />
      ))}
      <img
        className={className}
        src={m.src}
        alt={alt}
        width={m.width ?? undefined}
        height={m.height ?? undefined}
        loading={priority ? "eager" : "lazy"}
        decoding={priority ? "auto" : "async"}
        fetchPriority={priority ? "high" : undefined}
      />
    </picture>
  );
}
