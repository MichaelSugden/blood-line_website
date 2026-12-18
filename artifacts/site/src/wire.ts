// Page data sent to the browser carries placeholders as private-use delimiters, never as "[CONFIRM: x]" (ruling R6),
// and copy template slots such as "{label name}" as opaque tokens, never as their names (QA-m7).
const CONFIRM = /\[CONFIRM: ([^\[\]]+)\]/g;
const WIRE = /\uE000([^\uE000\uE001]*)\uE001/g;
const SLOT = /\{([^{}]+)\}/g;

// Opaque token for a slot name (FNV-1a, 32 bit): the same on the server and in the browser.
export function slotToken(name: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `\uE002${h.toString(16).padStart(8, "0")}\uE003`;
}

// A fixed copy line ({ text, html, href? }); only these carry template slots. Database text is never slot-encoded.
const isCopyView = (v: Record<string, unknown>) =>
  typeof v.text === "string" && typeof v.html === "string" && Object.keys(v).every((k) => k === "text" || k === "html" || k === "href");

const encodeSlots = (s: string) => s.replace(SLOT, (_m, name: string) => slotToken(name));

export function toWire<T>(value: T): T {
  if (typeof value === "string") return value.replace(CONFIRM, "\uE000$1\uE001") as T;
  if (Array.isArray(value)) return value.map(toWire) as T;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const out = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, toWire(v)]));
    if (isCopyView(obj)) {
      out.text = encodeSlots(out.text as string);
      out.html = encodeSlots(out.html as string);
    }
    return out as T;
  }
  return value;
}

// Back to the stored form, so the shared confirm helpers can read it.
export const fromWire = (s: string) => s.replace(WIRE, "[CONFIRM: $1]");
