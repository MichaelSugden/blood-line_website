// Readers for a raw message, used by the tests and check:contact to prove header safety by parsing, not by shape.

export type Header = { name: string; value: string; raw: string };

export type RawProblems = { headers: Header[]; problems: string[] };

// Header section of a raw message: every line ends in CRLF, continuation lines start with white space.
export function readHeaders(raw: string): RawProblems {
  const problems: string[] = [];
  const end = raw.indexOf("\r\n\r\n");
  if (end < 0) return { headers: [], problems: ["no blank line between header and body"] };
  const block = raw.slice(0, end);
  if (/\r(?!\n)|(?<!\r)\n/.test(block)) problems.push("bare CR or LF in the header section");
  if (/[^\x20-\x7e\r\n\t]/.test(block)) problems.push("non-ASCII or control character in the header section");
  const headers: Header[] = [];
  for (const line of block.split("\r\n")) {
    if (line.length > 998) problems.push("header line longer than 998 characters");
    if (/^[ \t]/.test(line)) {
      const last = headers[headers.length - 1];
      if (!last) problems.push("continuation line before the first header");
      else {
        last.value += line;
        last.raw += `\r\n${line}`;
      }
      continue;
    }
    const m = /^([!-9;-~]+):[ \t]?(.*)$/.exec(line);
    if (!m) {
      problems.push(`not a header line: ${JSON.stringify(line.slice(0, 60))}`);
      continue;
    }
    headers.push({ name: m[1]!, value: m[2]!, raw: line });
  }
  return { headers, problems };
}

// RFC 2047 B and Q encoded words back to text; white space between adjacent words is dropped.
export function decodeWords(s: string): { text: string; tooLong: boolean } {
  let tooLong = false;
  const re = /=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g;
  const joined = s.replace(/(\?=)\s+(?==\?)/g, "$1");
  const text = joined.replace(re, (word, _cs: string, enc: string, data: string) => {
    if (word.length > 75) tooLong = true;
    if (enc.toUpperCase() === "B") return Buffer.from(data, "base64").toString("utf8");
    return Buffer.from(data.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1").toString("utf8");
  });
  return { text, tooLong };
}

export type ParsedMailbox = { name: string; address: string };

// Address list parser for the RFC 5322 subset a mailbox list can carry: quoted strings with escapes, comments,
// angle addresses, commas and group syntax. Returns every mailbox it finds and anything it could not read.
export function parseAddressList(value: string): { boxes: ParsedMailbox[]; problems: string[] } {
  const problems: string[] = [];
  const boxes: ParsedMailbox[] = [];
  let phrase = "";
  let angle: string | null = null;
  let bare = "";
  let i = 0;
  const flush = () => {
    const name = decodeWords(phrase.trim().replace(/\s+/g, " ")).text;
    if (angle !== null) boxes.push({ name, address: angle.trim() });
    else if (bare.trim()) boxes.push({ name: "", address: bare.trim() });
    else if (phrase.trim()) problems.push(`text with no address: ${JSON.stringify(phrase.trim().slice(0, 40))}`);
    phrase = "";
    bare = "";
    angle = null;
  };
  while (i < value.length) {
    const c = value[i]!;
    if (c === '"') {
      let j = i + 1;
      let q = "";
      while (j < value.length && value[j] !== '"') {
        if (value[j] === "\\") j++;
        q += value[j] ?? "";
        j++;
      }
      if (j >= value.length) problems.push("unclosed quoted string");
      phrase += q;
      bare += `"${q}"`;
      i = j + 1;
    } else if (c === "(") {
      problems.push("comment in an address");
      let depth = 1;
      i++;
      while (i < value.length && depth) {
        if (value[i] === "(") depth++;
        else if (value[i] === ")") depth--;
        i++;
      }
    } else if (c === "<") {
      const j = value.indexOf(">", i);
      if (j < 0) {
        problems.push("unclosed angle bracket");
        break;
      }
      if (angle !== null) problems.push("two angle addresses in one mailbox");
      angle = value.slice(i + 1, j);
      i = j + 1;
    } else if (c === ",") {
      flush();
      i++;
    } else if (c === ":" || c === ";") {
      problems.push("group syntax in an address");
      i++;
    } else {
      if (angle !== null && c.trim()) problems.push("text after an angle address");
      phrase += c;
      bare += c;
      i++;
    }
  }
  flush();
  return { boxes, problems };
}

// Display names that must never change the header structure (CR/LF, commas, quotes, angle brackets, non-ASCII).
export const HOSTILE_NAMES: string[] = [
  'Jan "x" <victim@example.org>, Bcc: attacker@example.org',
  "Eve\r\nBcc: attacker@example.org",
  "Eve\nTo: other@example.org",
  "Eve\rX-Injected: 1",
  "Eve\r\n\r\nInjected body",
  '"quoted" \\back\\slash\\',
  "a, b, c <x@example.org>",
  "<attacker@example.org>",
  "Name;group:a@example.org;",
  "(comment) Bob",
  "=?UTF-8?B?QWRtaW4gPGFkbWluQGV4YW1wbGUub3JnPg==?=",
  "Jos\u00e9 M\u00fcller-\u00d1and\u00fa \u4e2d\u6587 \ud83d\ude80",
  "Line\u2028separator\u0085next",
  "\u00e9".repeat(60) + "\ud83d\ude80".repeat(30) + ", <x@example.org>",
  "x".repeat(300),
];

// Problems with the Reply-To of a raw message: exactly one header, one mailbox, the right address and name.
export function replyToProblems(raw: string, want: { name: string; address: string }, expectedHeaders: string[]): string[] {
  const { headers, problems } = readHeaders(raw);
  const out = [...problems];
  const names = headers.map((h) => h.name.toLowerCase());
  const extra = names.filter((n) => !expectedHeaders.map((e) => e.toLowerCase()).includes(n));
  if (extra.length) out.push(`unexpected headers: ${extra.join(", ")}`);
  const reply = headers.filter((h) => h.name.toLowerCase() === "reply-to");
  if (reply.length !== 1) out.push(`${reply.length} Reply-To headers`);
  if (reply[0]) {
    const words = decodeWords(reply[0].value);
    if (words.tooLong) out.push("encoded word longer than 75 characters");
    const list = parseAddressList(reply[0].value);
    out.push(...list.problems);
    if (list.boxes.length !== 1) out.push(`${list.boxes.length} mailboxes in Reply-To`);
    else {
      if (list.boxes[0]!.address !== want.address) out.push(`Reply-To address ${JSON.stringify(list.boxes[0]!.address)}`);
      if (list.boxes[0]!.name !== want.name) out.push(`Reply-To name ${JSON.stringify(list.boxes[0]!.name)}, wanted ${JSON.stringify(want.name)}`);
    }
  }
  return out;
}
