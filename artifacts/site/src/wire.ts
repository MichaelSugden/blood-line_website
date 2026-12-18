// Page data sent to the browser carries placeholders as private-use delimiters, never as "[CONFIRM: x]" (ruling R6).
const CONFIRM = /\[CONFIRM: ([^\[\]]+)\]/g;
const WIRE = /\uE000([^\uE000\uE001]*)\uE001/g;

export function toWire<T>(value: T): T {
  if (typeof value === "string") return value.replace(CONFIRM, "\uE000$1\uE001") as T;
  if (Array.isArray(value)) return value.map(toWire) as T;
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toWire(v)])) as T;
  return value;
}

// Back to the stored form, so the shared confirm helpers can read it.
export const fromWire = (s: string) => s.replace(WIRE, "[CONFIRM: $1]");
