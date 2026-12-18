import type { JSONContent } from "@tiptap/core";

// Render conditions carried over from the copy are kept on the blocks but not edited in the admin.
export const BLOCK_ATTRS = ["ifNotConfirmed", "ifNoneConfirmed", "showWhen"] as const;

export type Doc = { type: "doc"; content: unknown[] };

// Editor JSON to the stored shape: only the attributes the schema allows, no empty attrs, no null values.
export function toStored(json: JSONContent): Doc {
  const clean = (n: JSONContent): Record<string, unknown> => {
    const out: Record<string, unknown> = { type: n.type };
    if (n.type === "text") {
      out.text = n.text;
      const marks = (n.marks ?? [])
        .filter((m) => m.type === "bold" || m.type === "italic" || m.type === "link")
        .map((m) => (m.type === "link" ? { type: "link", attrs: { href: String(m.attrs?.href ?? "") } } : { type: m.type }));
      if (marks.length) out.marks = marks;
      return out;
    }
    const attrs: Record<string, unknown> = {};
    if (n.type === "heading") attrs.level = n.attrs?.level;
    if (n.type === "image") attrs.mediaId = n.attrs?.mediaId;
    for (const a of BLOCK_ATTRS) if (n.attrs?.[a] !== null && n.attrs?.[a] !== undefined) attrs[a] = n.attrs[a];
    if (Object.keys(attrs).length) out.attrs = attrs;
    if (n.content?.length) out.content = n.content.map(clean);
    return out;
  };
  const doc = clean(json) as Doc;
  // An editor with nothing typed holds one empty paragraph; store an empty document instead.
  const only = doc.content?.[0] as { type?: string; content?: unknown[] } | undefined;
  if (doc.content?.length === 1 && only?.type === "paragraph" && !only.content) return { type: "doc", content: [] };
  return { type: "doc", content: doc.content ?? [] };
}
