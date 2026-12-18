import { type ReactNode, useEffect, useRef } from "react";
import { cn } from "../lib/utils";
import { Alert, Label } from "./ui";

// Field ids are derived from the field key, so error summary links and server error keys meet ("en.slug" -> "f-en-slug").
export const fieldId = (key: string) => `f-${key.replace(/[^a-zA-Z0-9_-]/g, "-")}`;

export type FieldErrors = Record<string, string>;

// Labelled field: hint and error are tied to the control with aria-describedby.
export function Field({
  id,
  label,
  hint,
  error,
  required,
  children,
  className,
  after,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  required?: boolean;
  children: (a11y: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => ReactNode;
  className?: string;
  after?: ReactNode;
}) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="ml-1 font-normal text-muted-foreground">(required)</span> : null}
      </Label>
      {hint ? (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errId} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
      {children({ id, "aria-describedby": describedBy, ...(error ? { "aria-invalid": true } : {}) })}
      {after}
    </div>
  );
}

// Focus a field by key, or the nearest wrapper that names it ("en.keyServices.0.title" falls back to "en.keyServices").
export function focusField(key: string) {
  const parts = key.split(".");
  for (let n = parts.length; n > 0; n--) {
    const el = document.getElementById(fieldId(parts.slice(0, n).join(".")));
    if (el) {
      el.focus();
      el.scrollIntoView({ block: "center" });
      return;
    }
  }
}

// "There is a problem" summary: focused when it appears, one link per field error.
export function ErrorSummary({ errors, labels, message, reveal }: { errors: FieldErrors; labels?: (key: string) => string; message?: string | null; reveal?: (key: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const keys = Object.keys(errors);
  const show = keys.length > 0 || Boolean(message);
  const signature = `${message ?? ""}|${keys.join(",")}|${Object.values(errors).join(",")}`;
  useEffect(() => {
    if (show) ref.current?.focus();
  }, [show, signature]);
  if (!show) return null;
  return (
    <Alert ref={ref} variant="destructive" tabIndex={-1} role="alert" aria-labelledby="error-summary-title" className="mb-6">
      <h2 id="error-summary-title" className="font-semibold">
        There is a problem
      </h2>
      {message ? <p className="mt-1">{message}</p> : null}
      {keys.length ? (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {keys.map((k) => (
            <li key={k}>
              <a
                className="text-destructive underline"
                href={`#${fieldId(k)}`}
                onClick={(e) => {
                  // Fields on another tab are shown first, then focused.
                  e.preventDefault();
                  reveal?.(k);
                  requestAnimationFrame(() => focusField(k));
                }}
              >
                {labels ? `${labels(k)}: ` : ""}
                {errors[k]}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </Alert>
  );
}

// Live character count; over the limit it turns red and says by how much.
export function CharCount({ id, count, max, note }: { id?: string; count: number; max: number; note?: string }) {
  const over = count > max;
  return (
    <p id={id} className={cn("text-sm tabular-nums", over ? "font-medium text-destructive" : "text-muted-foreground")} aria-live="polite">
      {count} of {max} characters{note ? ` ${note}` : ""}
      {over ? `, ${count - max} too many` : ""}
    </p>
  );
}

export function FormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border p-5">
      <div className="space-y-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}
