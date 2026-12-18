import { z } from "zod/v4";
import { CONTACT_FIELDS, CONTACT_LIMITS as L, type ContactFieldCode, type ContactFieldErrors, type ContactValues } from "./limits";

// Shape of the posted form: only these keys, each a single string (a repeated key arrives as an array and fails).
const field = z.string().max(20_000).optional();
export const contactPostShape = z
  .object({ name: field, email: field, company: field, topic: field, message: field, website: field, token: field })
  .strict();
export type ContactPost = z.infer<typeof contactPostShape>;

// Single line fields: control and line separator characters become spaces, runs of white space collapse.
export const oneLine = (s: string) =>
  s
    .replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
// The message keeps its line breaks (as \n) and tabs; other control characters are removed.
export const multiLine = (s: string) =>
  s
    .replace(/\r\n?/g, "\n")
    .replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029]/g, "")
    .trim();

export function contactValues(post: ContactPost): ContactValues {
  return {
    name: oneLine(post.name ?? ""),
    email: oneLine(post.email ?? ""),
    company: oneLine(post.company ?? ""),
    topic: oneLine(post.topic ?? ""),
    message: multiLine(post.message ?? ""),
  };
}

// Address rule: no quotes, brackets, commas or spaces, so it is safe in a mail header.
export const EMAIL_PATTERN =
  /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.[A-Za-z]{2,63}$/;

const err = (code: ContactFieldCode) => ({ error: code });

// Field rules over normalised values; `topics` are the service keys shown on the page plus the fixed options.
export function contactFieldSchema(topics: readonly string[]) {
  return z.object({
    name: z.string().min(1, err("missing")).max(L.name, err("too_long")),
    email: z
      .string()
      .min(1, err("missing"))
      .check(z.minLength(L.emailMin, err("invalid")), z.maxLength(L.email, err("invalid")), z.regex(EMAIL_PATTERN, err("invalid"))),
    company: z.string().max(L.company, err("too_long")),
    topic: z
      .string()
      .min(1, err("missing"))
      .refine((v) => topics.includes(v), err("invalid")),
    message: z.string().max(L.message, err("too_long")),
  });
}

export type ContactValidation = { ok: true; values: ContactValues } | { ok: false; values: ContactValues; errors: ContactFieldErrors };

// First error per field, in field order.
export function validateContact(values: ContactValues, topics: readonly string[]): ContactValidation {
  const parsed = contactFieldSchema(topics).safeParse(values);
  if (parsed.success) return { ok: true, values };
  const errors: ContactFieldErrors = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    const f = CONTACT_FIELDS.find((x) => x === key);
    if (f && !errors[f]) errors[f] = (issue.message as ContactFieldCode) ?? "invalid";
  }
  return { ok: false, values, errors };
}
