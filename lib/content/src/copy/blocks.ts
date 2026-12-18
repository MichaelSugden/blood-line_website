import { applyLink, parseInline } from "../rich-text/inline";
import type { Block, BlockAttrs, Doc, Inline, ListItem, Paragraph, TableRow } from "../rich-text/types";
import type { CopyLine } from "./parser";

export type LinkResolver = (target: string) => string;

// "Paragraph 2, if not confirmed" -> base "Paragraph 2" and its qualifiers.
export function splitElement(element: string): { base: string; qualifiers: string[] } {
  const [base = "", ...qualifiers] = element.split(", ");
  return { base, qualifiers };
}

export const isFallbackLine = (l: CopyLine) => l.element.endsWith(", if not confirmed");
const isNoneConfirmedLine = (l: CopyLine) => l.element.endsWith(", if no figure is confirmed");
const postCondition = (l: CopyLine) => /, only while post (\S+) is published/.exec(l.element)?.[1];

// Target of a link line: "Link in paragraph 3, to /services/ (a)" -> "/services/".
export function linkTarget(element: string): string | undefined {
  return /, to (.+)$/.exec(element)?.[1]?.trim();
}

type Built = { block: Paragraph | ListItem | Block; element: string; inline: () => Inline[] | undefined };

// Builds one rich text document from the copy lines of one field group, in file order.
export function buildDoc(lines: CopyLine[], resolve: LinkResolver, postSlugFor: (pageId: string) => string): Doc {
  const content: Block[] = [];
  const built: Built[] = [];
  const links: CopyLine[] = [];
  let list: { type: "bulletList"; content: ListItem[] } | undefined;
  let table: { header?: TableRow; rows: TableRow[] } | undefined;

  const attrsFor = (l: CopyLine): BlockAttrs | undefined => {
    const attrs: BlockAttrs = {};
    const post = postCondition(l);
    if (post) attrs.showWhen = { postSlug: postSlugFor(post) };
    return Object.keys(attrs).length ? attrs : undefined;
  };

  const flushTable = () => {
    if (!table) return;
    if (!table.header) throw new Error("results table without its column headings line");
    content.push({ type: "table", content: [table.header, ...table.rows] });
    table = undefined;
  };

  for (const l of lines) {
    if (l.tag === "a") {
      links.push(l);
      continue;
    }
    if (isFallbackLine(l) || isNoneConfirmedLine(l)) {
      const base = splitElement(l.element).base;
      const target = [...built].reverse().find((b) => splitElement(b.element).base === base);
      if (!target) throw new Error(`${l.file}:${l.line}: fallback has no line "${base}" before it`);
      const attrs = ((target.block as { attrs?: BlockAttrs }).attrs ??= {});
      if (isFallbackLine(l)) attrs.ifNotConfirmed = parseInline(l.text);
      else attrs.ifNoneConfirmed = parseInline(l.text);
      continue;
    }
    if (l.tag !== "li") list = undefined;
    if (l.tag !== "tr" && l.tag !== "th") flushTable();
    const inline = parseInline(l.text);
    const attrs = attrsFor(l);
    if (l.tag === "p") {
      const p: Paragraph = { type: "paragraph", content: inline };
      if (attrs) p.attrs = attrs;
      content.push(p);
      built.push({ block: p, element: l.element, inline: () => p.content });
    } else if (/^h[2-4]$/.test(l.tag)) {
      const level = Number(l.tag[1]) as 2 | 3 | 4;
      const h: Block = { type: "heading", attrs: { level, ...attrs }, content: inline };
      content.push(h);
      built.push({ block: h, element: l.element, inline: () => h.content });
    } else if (l.tag === "li") {
      if (!list) {
        list = { type: "bulletList", content: [] };
        content.push(list);
      }
      const para: Paragraph = { type: "paragraph", content: inline };
      const item: ListItem = { type: "listItem", content: [para] };
      if (attrs) item.attrs = attrs;
      list.content.push(item);
      built.push({ block: item, element: l.element, inline: () => para.content });
    } else if (l.tag === "blockquote") {
      const para: Paragraph = { type: "paragraph", content: inline };
      const q: Block = { type: "blockquote", content: [para], ...(attrs ? { attrs } : {}) };
      content.push(q);
      built.push({ block: q, element: l.element, inline: () => para.content });
    } else if (l.tag === "tr" || l.tag === "th") {
      table ??= { rows: [] };
      const cells = l.tag === "th" ? l.text.split(", ") : tableCells(l.text);
      const row: TableRow = {
        type: "tableRow",
        content: cells.map((c, i) => ({
          type: l.tag === "th" ? "tableHeader" : i === 0 ? "tableHeader" : "tableCell",
          content: [{ type: "paragraph", content: c ? parseInline(c) : [] }],
        })),
      };
      if (l.tag === "th") table.header = row;
      else table.rows.push(row);
    } else {
      throw new Error(`${l.file}:${l.line}: tag "${l.tag}" has no rich text mapping`);
    }
  }
  flushTable();

  for (const l of links) {
    const n = /^Link in paragraph (\d+)/i.exec(l.element)?.[1];
    if (!n) throw new Error(`${l.file}:${l.line}: link line does not name its paragraph`);
    const target = [...built]
      .reverse()
      .find((b) => new RegExp(`paragraph ${n}$`, "i").test(splitElement(b.element).base));
    if (!target) throw new Error(`${l.file}:${l.line}: paragraph ${n} not found for the link`);
    const href = resolve(linkTarget(l.element) ?? "");
    const node = target.block as { content?: Inline[] | Paragraph[]; attrs?: BlockAttrs };
    const para = target.block.type === "paragraph" ? (target.block as Paragraph) : ((node.content as Paragraph[])[0] as Paragraph);
    para.content = applyLink(para.content ?? [], l.text, href);
    const fb = node.attrs?.ifNotConfirmed;
    if (fb && JSON.stringify(fb).includes(JSON.stringify(l.text).slice(1, -1))) {
      node.attrs!.ifNotConfirmed = applyLink(fb, l.text, href);
    }
  }
  return { type: "doc", content };
}

// "[CONFIRM: 147] website purchases, [CONFIRM: +49%]" -> metric, result, change (column order of the headings line).
export function tableCells(text: string): string[] {
  const m = /^(\[CONFIRM: [^\]]+\]) (.+?)(?:, (\[CONFIRM: [^\]]+\]))?$/.exec(text);
  if (!m) throw new Error(`results row does not read "value metric[, change]": ${text}`);
  return [m[2] ?? "", m[1] ?? "", m[3] ?? ""];
}
