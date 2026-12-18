import { confirmHtml, escapeHtml, hasConfirm } from "./confirm";
import { inlineText } from "./inline";
import type { Block, BlockAttrs, Doc, Inline, ListItem, Mark, Paragraph, TableRow } from "./types";

export type ConfirmMode = "highlight" | "fallback";

export type RenderOptions = {
  // highlight: placeholders render in <span data-confirm> (R6). fallback: the "if not confirmed" text ships instead.
  confirm?: ConfirmMode;
  // Decides lines that ship only while a post is published; without it those lines are left out.
  isPostPublished?: (slug: string) => boolean;
  // Renders a blog body image node; without it image nodes are left out.
  renderImage?: (mediaId: string) => string;
};

// Link targets allowed by the data model: http, https, mailto or a site relative path.
export function safeHref(href: string): string | undefined {
  if (/^\/(?!\/)/.test(href)) return href;
  if (/^(https?:\/\/|mailto:)/i.test(href)) return href;
  return undefined;
}

function renderMarks(text: string, marks: Mark[] | undefined): string {
  let html = confirmHtml(text);
  for (const mark of marks ?? []) {
    if (mark.type === "bold") html = `<strong>${html}</strong>`;
    else if (mark.type === "italic") html = `<em>${html}</em>`;
    else {
      const href = safeHref(mark.attrs.href);
      if (href) html = `<a href="${escapeHtml(href)}">${html}</a>`;
    }
  }
  return html;
}

export function renderInline(nodes: Inline[] | undefined): string {
  return (nodes ?? []).map((n) => (n.type === "hardBreak" ? "<br>" : renderMarks(n.text, n.marks))).join("");
}

// Picks the inline content to ship for a block, or undefined when the block is left out.
function choose(attrs: BlockAttrs | undefined, content: Inline[] | undefined, opts: RenderOptions): Inline[] | undefined {
  const mode = opts.confirm ?? "highlight";
  if (attrs?.showWhen && !opts.isPostPublished?.(attrs.showWhen.postSlug)) return undefined;
  if (mode === "highlight") return content ?? [];
  if (hasConfirm(inlineText(content))) {
    if (!attrs?.ifNotConfirmed) return undefined;
    return hasConfirm(inlineText(attrs.ifNotConfirmed)) ? undefined : attrs.ifNotConfirmed;
  }
  return content ?? [];
}

function renderParagraphs(paragraphs: Paragraph[], opts: RenderOptions): string {
  return paragraphs
    .map((p) => {
      const c = choose(p.attrs, p.content, opts);
      return c === undefined ? "" : `<p>${renderInline(c)}</p>`;
    })
    .join("");
}

// List items and quotes follow the block rules as a whole; a swapped fallback renders as one paragraph.
function renderWrapped(attrs: BlockAttrs | undefined, paragraphs: Paragraph[], opts: RenderOptions): string | undefined {
  const flat = inlineFlat(paragraphs);
  const chosen = choose(attrs, flat, opts);
  if (chosen === undefined) return undefined;
  if (chosen !== flat) return `<p>${renderInline(chosen)}</p>`;
  return paragraphs.map((p) => `<p>${renderInline(p.content)}</p>`).join("");
}

function renderItem(item: ListItem, opts: RenderOptions): string {
  const body = renderWrapped(item.attrs, item.content, opts);
  if (body === undefined) return "";
  // A single paragraph renders without its <p>, as list items usually do.
  const single = body.startsWith("<p>") && body.indexOf("<p>", 3) < 0 ? body.slice(3, -4) : body;
  return `<li>${single}</li>`;
}

function inlineFlat(paragraphs: Paragraph[]): Inline[] {
  return paragraphs.flatMap((p) => p.content ?? []);
}

function renderRow(row: TableRow, header: boolean, opts: RenderOptions): string {
  const text = row.content.map((c) => inlineFlat(c.content));
  const mode = opts.confirm ?? "highlight";
  if (row.attrs?.showWhen && !opts.isPostPublished?.(row.attrs.showWhen.postSlug)) return "";
  if (mode === "fallback" && text.some((t) => hasConfirm(inlineText(t)))) return "";
  const cells = row.content
    .map((cell, i) => {
      const tag = header || cell.type === "tableHeader" ? "th" : "td";
      const scope = tag === "th" ? (header ? ' scope="col"' : ' scope="row"') : "";
      return `<${tag}${scope}>${renderInline(text[i])}</${tag}>`;
    })
    .join("");
  return `<tr>${cells}</tr>`;
}

function renderBlock(block: Block, opts: RenderOptions): string {
  switch (block.type) {
    case "paragraph":
      return renderParagraphs([block], opts);
    case "heading": {
      const c = choose(block.attrs, block.content, opts);
      const level = [2, 3, 4].includes(block.attrs.level) ? block.attrs.level : 2;
      return c === undefined ? "" : `<h${level}>${renderInline(c)}</h${level}>`;
    }
    case "bulletList":
    case "orderedList": {
      const items = block.content.map((i) => renderItem(i, opts)).join("");
      const tag = block.type === "bulletList" ? "ul" : "ol";
      return items ? `<${tag}>${items}</${tag}>` : "";
    }
    case "blockquote": {
      const body = renderWrapped(block.attrs, block.content, opts);
      return body === undefined ? "" : `<blockquote>${body}</blockquote>`;
    }
    case "table": {
      const [head, ...rows] = block.content;
      const body = rows.map((r) => renderRow(r, false, opts)).join("");
      if (!head || !body) return "";
      return `<table><thead>${renderRow(head, true, opts)}</thead><tbody>${body}</tbody></table>`;
    }
    case "image":
      return opts.renderImage ? opts.renderImage(block.attrs.mediaId) : "";
    default:
      return "";
  }
}

// Server-side HTML for a rich text document; every text node is escaped.
export function renderRichText(doc: Doc | null | undefined, opts: RenderOptions = {}): string {
  if (!doc || doc.type !== "doc" || !Array.isArray(doc.content)) return "";
  const out: string[] = [];
  doc.content.forEach((block, i) => {
    const prev = doc.content[i - 1];
    const alt = block.type === "paragraph" ? block.attrs?.ifNoneConfirmed : undefined;
    const listGone = (prev?.type === "bulletList" || prev?.type === "orderedList") && out[i - 1] === "";
    if (alt && (opts.confirm ?? "highlight") === "fallback" && listGone) {
      out.push(hasConfirm(inlineText(alt)) ? "" : `<p>${renderInline(alt)}</p>`);
    } else {
      out.push(renderBlock(block, opts));
    }
  });
  return out.join("");
}

// Plain text of a document (search, excerpts, checks); placeholders keep their raw form.
export function richTextPlain(doc: Doc | null | undefined): string {
  if (!doc) return "";
  const walk = (node: unknown): string => {
    if (!node || typeof node !== "object") return "";
    const n = node as { type?: string; text?: string; content?: unknown[] };
    if (n.type === "text") return n.text ?? "";
    return (n.content ?? []).map(walk).join(n.type === "doc" ? "\n" : " ");
  };
  return walk(doc);
}
