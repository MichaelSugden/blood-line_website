import type { Inline, Mark, TextNode } from "./types";

// Turns copy text with **bold** markers into inline nodes. The raw [CONFIRM: ...] form is kept in the text.
export function parseInline(text: string): Inline[] {
  const parts = text.split("**");
  if (parts.length % 2 === 0) throw new Error(`unbalanced ** in: ${text}`);
  const out: Inline[] = [];
  parts.forEach((part, i) => {
    if (part === "") return;
    out.push(i % 2 === 1 ? { type: "text", text: part, marks: [{ type: "bold" }] } : { type: "text", text: part });
  });
  return out;
}

export function inlineText(nodes: Inline[] | undefined): string {
  return (nodes ?? []).map((n) => (n.type === "text" ? n.text : "\n")).join("");
}

const sameMarks = (a: Mark[] = [], b: Mark[] = []) => JSON.stringify(a) === JSON.stringify(b);

// Adds a link mark to the one place where `linkText` occurs; throws when it is missing or ambiguous.
export function applyLink(nodes: Inline[], linkText: string, href: string): Inline[] {
  const full = inlineText(nodes);
  const at = full.indexOf(linkText);
  if (at < 0) throw new Error(`link text "${linkText}" not found in: ${full}`);
  if (full.indexOf(linkText, at + 1) >= 0) throw new Error(`link text "${linkText}" occurs more than once in: ${full}`);
  const end = at + linkText.length;
  const out: Inline[] = [];
  let pos = 0;
  for (const node of nodes) {
    if (node.type !== "text") {
      out.push(node);
      pos += 1;
      continue;
    }
    const start = pos;
    const stop = pos + node.text.length;
    pos = stop;
    if (stop <= at || start >= end) {
      out.push(node);
      continue;
    }
    const cuts = [start, Math.max(start, at), Math.min(stop, end), stop];
    for (let i = 0; i < 3; i++) {
      const a = cuts[i] ?? 0;
      const b = cuts[i + 1] ?? 0;
      if (b <= a) continue;
      const piece: TextNode = { type: "text", text: node.text.slice(a - start, b - start) };
      const marks = [...(node.marks ?? [])];
      if (i === 1) marks.push({ type: "link", attrs: { href } });
      if (marks.length) piece.marks = marks;
      out.push(piece);
    }
  }
  // Merge neighbours that ended up with the same marks.
  const merged: Inline[] = [];
  for (const node of out) {
    const last = merged[merged.length - 1];
    if (last?.type === "text" && node.type === "text" && sameMarks(last.marks, node.marks)) {
      last.text += node.text;
    } else {
      merged.push(node.type === "text" ? { ...node } : node);
    }
  }
  return merged;
}
