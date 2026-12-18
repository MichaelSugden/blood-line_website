import { encodedWords, formatMailbox, type Mailbox } from "./address";

export type MailMessage = {
  from: Mailbox;
  to: string[];
  replyTo?: Mailbox;
  subject: string;
  text: string;
  messageId: string;
  date: Date;
};

const flat = (s: string) =>
  s
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// Subject as one header value: plain printable ASCII as is, anything else as encoded words.
export function encodeSubject(subject: string, sep = " "): string {
  const s = flat(subject);
  return /^[\x20-\x7e]*$/.test(s) && !s.includes("=?") ? s : encodedWords(s).join(sep);
}

// Header values shared by every provider, so the log output and the API payload carry the same encoding.
export function headerValues(msg: MailMessage, sep = " ") {
  return {
    from: formatMailbox(msg.from, sep),
    to: msg.to.map((a) => formatMailbox({ address: a })),
    replyTo: msg.replyTo ? formatMailbox(msg.replyTo, sep) : null,
    subject: encodeSubject(msg.subject, sep),
  };
}

const wrap = (s: string, n: number) => s.match(new RegExp(`.{1,${n}}`, "g")) ?? [];

// The whole message as RFC 5322 text with CRLF line ends; the body is UTF-8 in base64.
export function toRaw(msg: MailMessage): string {
  const FOLD = "\r\n ";
  const h = headerValues(msg, FOLD);
  const lines = [
    `From: ${h.from}`,
    `To: ${h.to.join(`,${FOLD}`)}`,
    ...(h.replyTo ? [`Reply-To: ${h.replyTo}`] : []),
    `Subject: ${h.subject}`,
    `Date: ${msg.date.toUTCString().replace("GMT", "+0000")}`,
    `Message-ID: ${msg.messageId}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: base64",
  ];
  const body = wrap(Buffer.from(msg.text.replace(/\r\n?/g, "\n").replace(/\n/g, "\r\n"), "utf8").toString("base64"), 76);
  return `${lines.join("\r\n")}\r\n\r\n${body.join("\r\n")}\r\n`;
}
