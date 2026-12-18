// [CONFIRM: x] placeholders (ruling R6): stored raw, rendered as <span data-confirm>x</span>, never with brackets.

const CONFIRM = /\[CONFIRM: ([^\[\]]+)\]/g;

export function hasConfirm(text: string | null | undefined): boolean {
  return typeof text === "string" && /\[CONFIRM: [^\[\]]+\]/.test(text);
}

export function countConfirm(text: string): number {
  return (text.match(CONFIRM) ?? []).length;
}

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

// Escaped HTML for a text value, with each placeholder value wrapped for highlighting.
export function confirmHtml(text: string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(CONFIRM)) {
    out += escapeHtml(text.slice(last, m.index));
    out += `<span data-confirm>${escapeHtml(m[1] ?? "")}</span>`;
    last = (m.index ?? 0) + m[0].length;
  }
  return out + escapeHtml(text.slice(last));
}

// Plain text with the brackets removed, for attributes, titles and JSON-LD.
export function confirmPlain(text: string): string {
  return text.replace(CONFIRM, "$1");
}

// Text pieces for a React renderer: strings and placeholder values in order.
export type ConfirmPart = { text: string; confirm: boolean };
export function confirmParts(text: string): ConfirmPart[] {
  const parts: ConfirmPart[] = [];
  let last = 0;
  for (const m of text.matchAll(CONFIRM)) {
    if ((m.index ?? 0) > last) parts.push({ text: text.slice(last, m.index), confirm: false });
    parts.push({ text: m[1] ?? "", confirm: true });
    last = (m.index ?? 0) + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), confirm: false });
  return parts;
}
