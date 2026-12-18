// Mailbox formatting for headers. Visitor input never reaches a header unencoded.

// Same rule as the form: no quotes, brackets, commas, spaces or line breaks.
const ADDRESS =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,63}$/;

export function isSafeAddress(address: string): boolean {
  return address.length >= 3 && address.length <= 254 && ADDRESS.test(address);
}

export class UnsafeAddressError extends Error {
  constructor() {
    super("mail address refused by the header rule");
  }
}

export type Mailbox = { name?: string; address: string };

// Names made only of these characters go out as a quoted string; anything else as RFC 2047 encoded words.
const PLAIN_NAME = /^[A-Za-z0-9 .'-]+$/;
const MAX_NAME = 120;
// 45 bytes of UTF-8 give 60 base64 characters: "=?UTF-8?B?" + 60 + "?=" is 72, under the 75 limit.
const WORD_BYTES = 45;

// Control and line separator characters removed, white space collapsed, length capped.
export function cleanDisplayName(name: string): string {
  const flat = name
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...flat].slice(0, MAX_NAME).join("");
}

// UTF-8 encoded words, split on character boundaries.
export function encodedWords(text: string): string[] {
  const words: string[] = [];
  let chunk: Buffer[] = [];
  let size = 0;
  for (const ch of text) {
    const bytes = Buffer.from(ch, "utf8");
    if (size + bytes.length > WORD_BYTES && chunk.length) {
      words.push(Buffer.concat(chunk).toString("base64"));
      chunk = [];
      size = 0;
    }
    chunk.push(bytes);
    size += bytes.length;
  }
  if (chunk.length) words.push(Buffer.concat(chunk).toString("base64"));
  return words.map((b) => `=?UTF-8?B?${b}?=`);
}

// The display name as a header phrase: a quoted string or encoded words joined by `sep`.
export function encodeDisplayName(name: string, sep = " "): string {
  const clean = cleanDisplayName(name);
  if (!clean) return "";
  if (PLAIN_NAME.test(clean)) return `"${clean}"`;
  return encodedWords(clean).join(sep);
}

// `"Name" <address>` or `=?UTF-8?B?...?= <address>`; a bare address when the name is empty. Throws on an unsafe address.
export function formatMailbox(box: Mailbox, sep = " "): string {
  if (!isSafeAddress(box.address)) throw new UnsafeAddressError();
  const phrase = box.name ? encodeDisplayName(box.name, sep) : "";
  return phrase ? `${phrase}${sep}<${box.address}>` : box.address;
}
