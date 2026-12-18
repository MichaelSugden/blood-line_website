import { isAllowedHref } from "@workspace/api-zod";
import type { MediaItem } from "@workspace/api-zod";
import { mergeAttributes, Node } from "@tiptap/core";
import Blockquote from "@tiptap/extension-blockquote";
import { ListItem } from "@tiptap/extension-list";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { EditorContent, type JSONContent, NodeViewWrapper, ReactNodeViewRenderer, useEditor, type NodeViewProps } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { api } from "../lib/api";
import { cn } from "../lib/utils";
import { BLOCK_ATTRS, type Doc, toStored } from "../lib/rich-json";
import { MediaPicker } from "./media-picker";
import { Button, Dialog, Input, Label } from "./ui";

// Rich text limited to the node types the public renderer allows (lib/api-zod richText): paragraphs, headings 2 to 4,
// bold, italic, links, lists, quotes, tables of paragraphs, hard breaks, and images by media id in blog bodies.


const CarriedAttrs = Node.create({ name: "carriedAttrs" }).extend({
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading", "listItem", "blockquote", "tableRow"],
        attributes: Object.fromEntries(BLOCK_ATTRS.map((a) => [a, { default: null, rendered: false, keepOnSplit: false }])),
      },
    ];
  },
});

function ImageView({ node, selected }: NodeViewProps) {
  const id = node.attrs.mediaId as string;
  const q = useQuery({ queryKey: ["media", id], queryFn: () => api<MediaItem>("GET", `/admin/media/${id}`) });
  return (
    <NodeViewWrapper as="figure" className={cn("rt-image", selected && "ProseMirror-selectednode")} data-media-id={id}>
      {q.data ? <img src={q.data.thumbnailUrl} alt={q.data.altEn ?? ""} /> : <span className="text-sm">Image {id.slice(0, 8)}</span>}
    </NodeViewWrapper>
  );
}

const MediaImage = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: false,
  addAttributes() {
    return { mediaId: { default: null } };
  },
  parseHTML() {
    return [{ tag: "figure[data-media-id]", getAttrs: (el) => ({ mediaId: (el as HTMLElement).dataset.mediaId }) }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["figure", mergeAttributes({ "data-media-id": HTMLAttributes.mediaId })];
  },
  addNodeView() {
    return ReactNodeViewRenderer(ImageView);
  },
});

// TipTap's table writes inline width styles; this keeps the markup plain (the CSP refuses style attributes).
const PlainTable = Table.extend({
  renderHTML({ HTMLAttributes }) {
    return ["table", mergeAttributes(this.options.HTMLAttributes, HTMLAttributes), ["tbody", 0]];
  },
});
// List items and quotes hold paragraphs only, as the renderer expects.
const FlatListItem = ListItem.extend({ content: "paragraph+" });
const FlatQuote = Blockquote.extend({ content: "paragraph+" });
const PlainCell = TableCell.extend({ content: "paragraph+" });
const PlainHeader = TableHeader.extend({ content: "paragraph+" });

function ToolbarButton({ label, active, onClick, disabled }: { label: string; active?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <Button variant={active ? "secondary" : "ghost"} size="sm" aria-pressed={active ?? undefined} onClick={onClick} disabled={disabled} className="h-7 px-2">
      {label}
    </Button>
  );
}

export function RichTextEditor({
  id,
  value,
  onChange,
  images,
  readOnly,
  describedBy,
  invalid,
  labelledBy,
}: {
  id: string;
  value: unknown;
  onChange: (doc: Doc) => void;
  images?: boolean;
  readOnly?: boolean;
  describedBy?: string;
  invalid?: boolean;
  labelledBy: string;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("");
  const [hrefError, setHrefError] = useState("");
  const [pickOpen, setPickOpen] = useState(false);
  const hrefId = useId();
  const editor = useEditor({
    injectCSS: false,
    editable: !readOnly,
    immediatelyRender: true,
    extensions: [
      StarterKit.configure({
        code: false,
        codeBlock: false,
        horizontalRule: false,
        strike: false,
        underline: false,
        heading: { levels: [2, 3, 4] },
        link: { openOnClick: false, autolink: false, linkOnPaste: false, HTMLAttributes: { rel: null, target: null } },
        listItem: false,
        blockquote: false,
      }),
      FlatListItem,
      FlatQuote,
      CarriedAttrs,
      PlainTable.configure({ resizable: false }),
      TableRow,
      PlainHeader,
      PlainCell,
      ...(images ? [MediaImage] : []),
    ],
    content: (value as JSONContent) ?? { type: "doc", content: [] },
    editorProps: {
      attributes: {
        id,
        class: "rt-content",
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": labelledBy,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        ...(invalid ? { "aria-invalid": "true" } : {}),
      },
    },
    onUpdate: ({ editor: e }) => onChange(toStored(e.getJSON())),
  });

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  if (!editor) return null;
  const inTable = editor.isActive("table");
  const level = [2, 3, 4].find((l) => editor.isActive("heading", { level: l }));

  const openLink = () => {
    setHref(String(editor.getAttributes("link").href ?? ""));
    setHrefError("");
    setLinkOpen(true);
  };
  const saveLink = () => {
    const v = href.trim();
    if (!v) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      setLinkOpen(false);
      return;
    }
    if (!isAllowedHref(v)) {
      setHrefError("A link must be a web address, an email address (mailto:) or a page path that starts with /.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: v }).run();
    setLinkOpen(false);
  };

  return (
    <div className={cn("rounded-md border border-input bg-background shadow-sm", invalid && "border-destructive")}>
      {!readOnly ? (
        <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-1 border-b p-1">
          <label className="sr-only" htmlFor={`${id}-block`}>
            Text style
          </label>
          <select
            id={`${id}-block`}
            className="h-7 rounded-md border border-input bg-background px-2 text-xs"
            value={level ? `h${level}` : "p"}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "p") editor.chain().focus().setParagraph().run();
              else editor.chain().focus().setHeading({ level: Number(v.slice(1)) as 2 | 3 | 4 }).run();
            }}
          >
            <option value="p">Paragraph</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
            <option value="h4">Heading 4</option>
          </select>
          <ToolbarButton label="Bold" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} />
          <ToolbarButton label="Italic" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()} />
          <ToolbarButton label="Link" active={editor.isActive("link")} onClick={openLink} />
          <ToolbarButton label="Bullets" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()} />
          <ToolbarButton label="Numbers" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()} />
          <ToolbarButton label="Quote" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()} />
          {!inTable ? (
            <ToolbarButton label="Table" onClick={() => editor.chain().focus().insertTable({ rows: 2, cols: 2, withHeaderRow: true }).run()} />
          ) : (
            <>
              <ToolbarButton label="Add row" onClick={() => editor.chain().focus().addRowAfter().run()} />
              <ToolbarButton label="Add column" onClick={() => editor.chain().focus().addColumnAfter().run()} />
              <ToolbarButton label="Delete row" onClick={() => editor.chain().focus().deleteRow().run()} />
              <ToolbarButton label="Delete column" onClick={() => editor.chain().focus().deleteColumn().run()} />
              <ToolbarButton label="Delete table" onClick={() => editor.chain().focus().deleteTable().run()} />
            </>
          )}
          {images ? <ToolbarButton label="Image" onClick={() => setPickOpen(true)} /> : null}
          <ToolbarButton label="Undo" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()} />
          <ToolbarButton label="Redo" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()} />
        </div>
      ) : null}
      <EditorContent editor={editor} />
      <Dialog open={linkOpen} onClose={() => setLinkOpen(false)} title="Link" description="Leave the address empty to remove the link.">
        <div className="space-y-3">
          <Label htmlFor={hrefId}>Address</Label>
          {hrefError ? (
            <p id={`${hrefId}-error`} className="text-sm font-medium text-destructive">
              {hrefError}
            </p>
          ) : null}
          <Input
            id={hrefId}
            value={href}
            onChange={(e) => setHref(e.target.value)}
            placeholder="https://example.com or /contact/"
            aria-invalid={hrefError ? true : undefined}
            aria-describedby={hrefError ? `${hrefId}-error` : undefined}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                saveLink();
              }
            }}
          />
          <div className="flex gap-2">
            <Button onClick={saveLink}>Apply</Button>
            <Button variant="outline" onClick={() => setLinkOpen(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </Dialog>
      {images ? (
        <MediaPicker
          open={pickOpen}
          onClose={() => setPickOpen(false)}
          onPick={(m) => {
            setPickOpen(false);
            editor.chain().focus().insertContent({ type: "image", attrs: { mediaId: m.id } }).run();
          }}
        />
      ) : null}
    </div>
  );
}
