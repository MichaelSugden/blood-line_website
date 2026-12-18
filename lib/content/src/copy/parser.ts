// Parser for the copy files in docs/copy/<locale>/ (file convention: docs/copy/en/voice-guide.md section 1).

export type CopyHeader = {
  pageId: string;
  template: string;
  url: string;
  primaryKeyword: string;
  secondaryKeywords: string;
  title?: string;
  titleCount?: number;
  metaDescription?: string;
  metaDescriptionCount?: number;
  status?: string;
  source?: string;
  // Section the header block sits in ("" for the block at the top of the file).
  section: string;
};

export type CopyLine = {
  file: string;
  page: string;
  line: number;
  section: string;
  sectionTitle: string;
  field: string;
  element: string;
  tag: string;
  text: string;
};

export type CopyFile = {
  file: string;
  page: string;
  headers: CopyHeader[];
  lines: CopyLine[];
};

export class CopyParseError extends Error {
  constructor(
    readonly file: string,
    readonly line: number,
    readonly reason: string,
    readonly source: string,
  ) {
    super(`${file}:${line}: ${reason}: ${source}`);
    this.name = "CopyParseError";
  }
}

// `- [field] Element (tag): text`; the tag is the last parenthesis group before the first "): ".
const SHIPPING = /^- \[([^\]]+)\] (.+?) \(([^()]+)\): (.*)$/;
// Anything that looks like it was meant to be a shipping line.
const SHIPPING_LIKE = /^\s*[-*+]\s*\[/;
const FIELD = /^(fixed|CT[1-8](\.[a-z_]+)?( count)?)(, CT[1-8]\.[a-z_]+)*$/;
const HEADER = /^- (Page ID|Template|URL|Primary keyword|Secondary keywords used|Title|Meta description|Status|Source): (.*)$/;
const SECTION = /^#{2,3} (\d+(?:\.\d+)?)\.? (.*)$/;
const COUNTED = /^`(.*)` \((\d+) characters\)$/;

const HEADER_ORDER = [
  "Page ID",
  "Template",
  "URL",
  "Primary keyword",
  "Secondary keywords used",
  "Title",
  "Meta description",
  "Status",
  "Source",
] as const;
type HeaderName = (typeof HEADER_ORDER)[number];

// Fields every page file's first header block carries, in this order (voice guide 1.5).
const FIRST_BLOCK_REQUIRED: HeaderName[] = HEADER_ORDER.slice(0, 8);

export const CONFIRM_PATTERN = /\[CONFIRM: ([^\[\]]+)\]/g;

// Grapheme count, as the copy worklog and the publish schema measure text.
export function graphemeLength(text: string): number {
  let n = 0;
  for (const _ of new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text)) n++;
  return n;
}

function checkConfirm(text: string): string | undefined {
  const stripped = text.replace(CONFIRM_PATTERN, "");
  if (stripped.includes("[CONFIRM")) return "unclosed or nested [CONFIRM: ...]";
  if (/\[CONFIRM: \s*\]/.test(text)) return "empty [CONFIRM: ...]";
  return undefined;
}

function checkMarkup(text: string): string | undefined {
  if ((text.match(/\*\*/g) ?? []).length % 2 !== 0) return "unbalanced ** bold markers";
  if (/\{[^}]*$/.test(text) || /^[^{]*\}/.test(text)) return "unbalanced { } placeholder";
  return undefined;
}

function parseCounted(file: string, line: number, raw: string, value: string): { text: string; count: number } {
  const m = COUNTED.exec(value);
  if (!m) throw new CopyParseError(file, line, "header value must be `text` (N characters)", raw);
  const text = m[1] ?? "";
  const count = Number(m[2]);
  const measured = graphemeLength(text);
  if (measured !== count) {
    throw new CopyParseError(file, line, `stated ${count} characters, measured ${measured}`, raw);
  }
  return { text, count };
}

export function parseCopyFile(file: string, source: string): CopyFile {
  const page = file.replace(/\.md$/, "");
  const lines: CopyLine[] = [];
  const headers: CopyHeader[] = [];
  let section = "";
  let sectionTitle = "";
  let block: Partial<Record<HeaderName, string>> & { _line?: number } = {};
  let blockOrder: HeaderName[] = [];
  let blockSection = "";

  const closeBlock = () => {
    if (blockOrder.length === 0) return;
    const first = headers.length === 0;
    const required = first ? FIRST_BLOCK_REQUIRED : (["Page ID"] as HeaderName[]);
    for (const name of required) {
      if (!(name in block)) throw new CopyParseError(file, block._line ?? 0, `header block lacks "${name}"`, "");
    }
    const expected = HEADER_ORDER.filter((n) => blockOrder.includes(n));
    if (expected.join("|") !== blockOrder.join("|")) {
      throw new CopyParseError(file, block._line ?? 0, "header fields out of order", blockOrder.join(", "));
    }
    const header: CopyHeader = {
      pageId: block["Page ID"] ?? "",
      template: block.Template ?? "",
      url: (block.URL ?? "").replace(/^`|`$/g, ""),
      primaryKeyword: block["Primary keyword"] ?? "",
      secondaryKeywords: block["Secondary keywords used"] ?? "",
      section: blockSection,
    };
    if (block.Status !== undefined) header.status = block.Status;
    if (block.Source !== undefined) header.source = block.Source;
    const lineNo = block._line ?? 0;
    if (block.Title !== undefined && block.Title !== "none") {
      const t = parseCounted(file, lineNo, `Title: ${block.Title}`, block.Title);
      header.title = t.text;
      header.titleCount = t.count;
    }
    if (block["Meta description"] !== undefined && block["Meta description"] !== "none") {
      const d = parseCounted(file, lineNo, `Meta description: ${block["Meta description"]}`, block["Meta description"]);
      header.metaDescription = d.text;
      header.metaDescriptionCount = d.count;
    }
    headers.push(header);
    block = {};
    blockOrder = [];
  };

  const rows = source.split(/\r?\n/);
  rows.forEach((raw, index) => {
    const lineNo = index + 1;
    const sec = SECTION.exec(raw);
    if (sec) {
      closeBlock();
      section = sec[1] ?? "";
      sectionTitle = (sec[2] ?? "").trim();
      return;
    }
    const head = HEADER.exec(raw);
    if (head) {
      const name = head[1] as HeaderName;
      if (name === "Page ID" && blockOrder.length > 0) closeBlock();
      if (name in block) throw new CopyParseError(file, lineNo, `duplicate header "${name}"`, raw);
      if (blockOrder.length === 0) {
        block._line = lineNo;
        blockSection = section;
      }
      block[name] = (head[2] ?? "").trim();
      blockOrder.push(name);
      return;
    }
    if (raw.trim() === "") return;
    if (!SHIPPING_LIKE.test(raw)) return;

    const m = SHIPPING.exec(raw);
    if (!m) throw new CopyParseError(file, lineNo, "malformed shipping line", raw);
    const [, field = "", element = "", tag = "", text = ""] = m;
    if (!FIELD.test(field)) throw new CopyParseError(file, lineNo, `unknown field "${field}"`, raw);
    if (text.trim() === "") throw new CopyParseError(file, lineNo, "empty text", raw);
    if (text !== text.trim()) throw new CopyParseError(file, lineNo, "text has leading or trailing spaces", raw);
    if (element !== element.trim() || tag !== tag.trim()) {
      throw new CopyParseError(file, lineNo, "element or tag has stray spaces", raw);
    }
    const problem = checkConfirm(text) ?? checkMarkup(text);
    if (problem) throw new CopyParseError(file, lineNo, problem, raw);
    if (section === "") throw new CopyParseError(file, lineNo, "shipping line before the first numbered section", raw);
    lines.push({ file, page, line: lineNo, section, sectionTitle, field, element, tag, text });
  });
  closeBlock();
  return { file, page, headers, lines };
}
