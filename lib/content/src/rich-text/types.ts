// Rich text document (TipTap/ProseMirror shape), data-model.md section 1, plus the B2 extensions listed in worklog-b2.md.

export type Mark = { type: "bold" } | { type: "italic" } | { type: "link"; attrs: { href: string } };
export type TextNode = { type: "text"; text: string; marks?: Mark[] };
export type HardBreak = { type: "hardBreak" };
export type Inline = TextNode | HardBreak;

// Render conditions carried from the copy: a fallback for unconfirmed figures, and lines tied to a published post.
export type BlockAttrs = {
  ifNotConfirmed?: Inline[];
  // Replaces the block in fallback mode when the list just before it renders no item (all its figures unconfirmed).
  ifNoneConfirmed?: Inline[];
  showWhen?: { postSlug: string };
};

export type Paragraph = { type: "paragraph"; attrs?: BlockAttrs; content?: Inline[] };
export type Heading = { type: "heading"; attrs: BlockAttrs & { level: 2 | 3 | 4 }; content?: Inline[] };
export type ListItem = { type: "listItem"; attrs?: BlockAttrs; content: Paragraph[] };
export type BulletList = { type: "bulletList"; content: ListItem[] };
export type OrderedList = { type: "orderedList"; content: ListItem[] };
export type Blockquote = { type: "blockquote"; attrs?: BlockAttrs; content: Paragraph[] };
export type TableCell = { type: "tableCell" | "tableHeader"; content: Paragraph[] };
export type TableRow = { type: "tableRow"; attrs?: BlockAttrs; content: TableCell[] };
export type Table = { type: "table"; content: TableRow[] };
export type ImageNode = { type: "image"; attrs: { mediaId: string } };

export type Block = Paragraph | Heading | BulletList | OrderedList | Blockquote | Table | ImageNode;
export type Doc = { type: "doc"; content: Block[] };

export const EMPTY_DOC: Doc = { type: "doc", content: [] };
