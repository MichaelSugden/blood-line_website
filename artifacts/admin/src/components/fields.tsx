import { type ContentListItem, type ContentTypeName, type Paged, SEO_LIMITS, seoTextProblem } from "@workspace/api-zod";
import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense, useId } from "react";
import { api, qs } from "../lib/api";
import { graphemes, plain } from "../lib/utils";
import { itemTitle } from "../screens/content-list";
import type { FieldDef } from "../screens/content-config";
import { CharCount, Field, fieldId } from "./form";
import { MediaField } from "./media-picker";
import { Button, Checkbox, Input, Label, Select, Textarea } from "./ui";

// The editor (TipTap) loads on first use, which keeps it out of the first download.
const RichTextEditor = lazy(() => import("./rich-text").then((m) => ({ default: m.RichTextEditor })));

export const TITLE_PAGE_MAX = SEO_LIMITS.titleMax - SEO_LIMITS.suffix.length;

export function useRefList(type: ContentTypeName, enabled = true) {
  return useQuery({
    queryKey: ["content", type, "list", "all"],
    queryFn: () => api<Paged<ContentListItem>>("GET", `/admin/${type}${qs({ pageSize: 100 })}`),
    enabled,
    staleTime: 30_000,
  });
}

const dateOnly = (iso: unknown) => (typeof iso === "string" && iso ? iso.slice(0, 10) : "");
// Keeps the stored time of day when only the date changes.
const withDate = (prev: unknown, day: string) => {
  if (!day) return null;
  const time = typeof prev === "string" && prev.length > 10 ? prev.slice(10) : "T09:00:00.000Z";
  return `${day}${time}`;
};

type Props = { def: FieldDef; keyPath: string; value: unknown; onChange: (v: unknown) => void; error?: string; disabled?: boolean; lang?: string };

// One form control for a field definition; ids come from the key path so error links reach them.
export function FieldControl({ def, keyPath, value, onChange, error, disabled, lang }: Props) {
  const id = fieldId(keyPath);
  const labelId = `${id}-label`;
  const hint = def.adminOnly && disabled ? `${def.hint ?? ""} Only an Admin can change this.`.trim() : def.hint;
  switch (def.kind) {
    case "text":
    case "slug":
    case "key":
    case "url": {
      const multiline = def.kind === "text" && def.multiline;
      const max = def.kind === "text" || def.kind === "key" ? def.max : def.kind === "slug" ? 120 : 500;
      const v = (value as string | null) ?? "";
      const nullable = def.kind === "url" || (def.kind === "text" && def.nullable);
      const set = (s: string) => onChange(nullable && s === "" ? null : s);
      return (
        <Field id={id} label={def.label} hint={hint} error={error}>
          {(a) =>
            multiline ? (
              <Textarea {...a} lang={lang} value={v} maxLength={max} disabled={disabled} onChange={(e) => set(e.target.value)} />
            ) : (
              <Input {...a} lang={def.kind === "text" ? lang : undefined} type={def.kind === "url" ? "url" : "text"} value={v} maxLength={max} disabled={disabled} onChange={(e) => set(e.target.value)} spellCheck={def.kind === "text"} />
            )
          }
        </Field>
      );
    }
    case "metaTitle":
    case "metaDescription": {
      const v = (value as string) ?? "";
      const title = def.kind === "metaTitle";
      const count = graphemes(plain(v));
      const max = title ? TITLE_PAGE_MAX : SEO_LIMITS.descriptionMax;
      const bad = seoTextProblem(v, title ? "title" : "description");
      return (
        <Field
          id={id}
          label={def.label}
          hint={hint}
          error={error ?? (bad ? (title ? "Remove dashes used as punctuation, curly quotes and the | character." : "Remove dashes used as punctuation and curly quotes.") : undefined)}
          after={<CharCount id={`${id}-count`} count={count} max={max} note={title ? `(the site adds "${SEO_LIMITS.suffix.trim()}")` : undefined} />}
        >
          {(a) => {
            const describedBy = [a["aria-describedby"], `${id}-count`].filter(Boolean).join(" ");
            return title ? (
              <Input {...a} aria-describedby={describedBy} lang={lang} value={v} maxLength={200} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
            ) : (
              <Textarea {...a} aria-describedby={describedBy} lang={lang} value={v} maxLength={400} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
            );
          }}
        </Field>
      );
    }
    case "boolean":
      return (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <Checkbox id={id} checked={Boolean(value)} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-describedby={error ? `${id}-error` : undefined} />
            <Label htmlFor={id}>{def.label}</Label>
          </div>
          {error ? (
            <p id={`${id}-error`} className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      );
    case "date":
      return (
        <Field id={id} label={def.label} hint={hint} error={error}>
          {(a) => (
            <div className="flex items-center gap-2">
              <Input {...a} type="date" value={dateOnly(value)} disabled={disabled} className="w-48" onChange={(e) => onChange(e.target.value ? withDate(value, e.target.value) : def.nullable ? null : value)} />
              {def.nullable && value && !disabled ? (
                <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
                  Clear
                </Button>
              ) : null}
            </div>
          )}
        </Field>
      );
    case "enum":
      return (
        <Field id={id} label={def.label} hint={hint} error={error}>
          {(a) => (
            <Select {...a} value={String(value ?? "")} disabled={disabled} className="w-64" onChange={(e) => onChange(e.target.value)}>
              {def.options.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
      );
    case "ref":
      return <RefSelect def={def} id={id} value={value as string | null} onChange={onChange} error={error} disabled={disabled} hint={hint} />;
    case "refs":
      return <RefChecks def={def} id={id} value={(value as string[]) ?? []} onChange={onChange} error={error} disabled={disabled} hint={hint} />;
    case "media":
      return (
        <Field id={id} label={def.label} hint={hint} error={error}>
          {(a) => <MediaField id={id} value={(value as string | null) ?? null} onChange={onChange} nullable={def.nullable} describedBy={a["aria-describedby"]} invalid={Boolean(error)} disabled={disabled} />}
        </Field>
      );
    case "mediaList":
      return <MediaList def={def} id={id} value={(value as string[]) ?? []} onChange={onChange} error={error} />;
    case "rich":
      return (
        <div className="space-y-1.5">
          <p id={labelId} className="text-sm font-medium">
            {def.label}
          </p>
          {error ? (
            <p id={`${id}-error`} className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
          <Suspense fallback={<p className="text-sm text-muted-foreground">Loading the editor...</p>}>
            <RichTextEditor id={id} labelledBy={labelId} value={value} onChange={onChange} images={def.images} readOnly={disabled} invalid={Boolean(error)} describedBy={error ? `${id}-error` : undefined} />
          </Suspense>
        </div>
      );
    case "titled":
    case "strings":
    case "metrics":
      return <ListField def={def} id={id} value={value} onChange={onChange} error={error} lang={lang} />;
  }
}

function RefSelect({ def, id, value, onChange, error, disabled, hint }: { def: FieldDef & { kind: "ref" }; id: string; value: string | null; onChange: (v: unknown) => void; error?: string; disabled?: boolean; hint?: string }) {
  const list = useRefList(def.ref);
  return (
    <Field id={id} label={def.label} hint={hint} error={error}>
      {(a) => (
        <Select {...a} value={value ?? ""} disabled={disabled || list.isPending} className="max-w-md" onChange={(e) => onChange(e.target.value || null)}>
          <option value="">{def.nullable ? "None" : "Choose..."}</option>
          {list.data?.items.map((i) => (
            <option key={i.id} value={i.id}>
              {itemTitle(i)}
              {i.status !== "published" ? ` (${i.status})` : ""}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function RefChecks({ def, id, value, onChange, error, disabled, hint }: { def: FieldDef & { kind: "refs" }; id: string; value: string[]; onChange: (v: unknown) => void; error?: string; disabled?: boolean; hint?: string }) {
  const list = useRefList(def.ref);
  const gid = useId();
  return (
    <fieldset id={id} tabIndex={-1} className="space-y-2" aria-describedby={[hint ? `${gid}-hint` : "", error ? `${gid}-error` : ""].filter(Boolean).join(" ") || undefined}>
      <legend className="text-sm font-medium">{def.label}</legend>
      {hint ? (
        <p id={`${gid}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${gid}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <ul className="grid gap-2 sm:grid-cols-2">
        {list.data?.items.map((i) => (
          <li key={i.id} className="flex items-center gap-2">
            <Checkbox
              id={`${gid}-${i.id}`}
              checked={value.includes(i.id)}
              disabled={disabled}
              onChange={(e) => onChange(e.target.checked ? [...value, i.id] : value.filter((x) => x !== i.id))}
            />
            <Label htmlFor={`${gid}-${i.id}`} className="font-normal">
              {itemTitle(i)}
              {i.status !== "published" ? ` (${i.status})` : ""}
            </Label>
          </li>
        ))}
      </ul>
    </fieldset>
  );
}

function MediaList({ def, id, value, onChange, error }: { def: FieldDef & { kind: "mediaList" }; id: string; value: string[]; onChange: (v: unknown) => void; error?: string }) {
  const move = (i: number, by: -1 | 1) => {
    const next = [...value];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };
  return (
    <fieldset id={id} tabIndex={-1} className="space-y-2">
      <legend className="text-sm font-medium">{def.label}</legend>
      {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}
      <ol className="space-y-2">
        {value.map((m, i) => (
          <li key={`${m}-${i}`} className="space-y-1">
            <p className="text-sm text-muted-foreground">Image {i + 1}</p>
            <MediaField id={`${id}-${i}`} value={m} nullable={false} onChange={(v) => onChange(value.map((x, j) => (j === i ? (v as string) : x)))} />
            <div className="flex gap-1">
              {i > 0 ? (
                <Button variant="outline" size="sm" onClick={() => move(i, -1)} aria-label={`Move up: image ${i + 1}`}>
                  Move up
                </Button>
              ) : null}
              {i < value.length - 1 ? (
                <Button variant="outline" size="sm" onClick={() => move(i, 1)} aria-label={`Move down: image ${i + 1}`}>
                  Move down
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove: image ${i + 1}`}>
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ol>
      {value.length < def.max ? <AddMedia onAdd={(mid) => onChange([...value, mid])} /> : null}
    </fieldset>
  );
}

function AddMedia({ onAdd }: { onAdd: (id: string) => void }) {
  const id = useId();
  return <MediaField id={id} value={null} nullable={false} onChange={(v) => v && onAdd(v)} />;
}

type Row = Record<string, string>;

// Lists of short items: key services and process steps (title and text), result figures (value and label), plain lines.
function ListField({ def, id, value, onChange, error, lang }: { def: FieldDef & { kind: "titled" | "strings" | "metrics" }; id: string; value: unknown; onChange: (v: unknown) => void; error?: string; lang?: string }) {
  const max = def.kind === "metrics" ? 4 : def.max;
  const plainList = def.kind === "strings";
  const items = ((value as unknown[] | null) ?? []) as (Row | string)[];
  const set = (next: (Row | string)[]) => onChange(plainList && def.nullable && !next.length ? null : next);
  const parts: [string, string, number, boolean][] =
    def.kind === "titled" ? [["title", "Title", 200, false], ["text", "Text", 2000, true]] : def.kind === "metrics" ? [["value", "Figure", 40, false], ["label", "Label", 160, false]] : [];
  const blank: Row | string = def.kind === "titled" ? { title: "", text: "" } : def.kind === "metrics" ? { value: "", label: "" } : "";
  const noun = def.kind === "metrics" ? "figure" : def.kind === "titled" ? "item" : "line";
  const move = (i: number, by: -1 | 1) => {
    const next = [...items];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    set(next);
  };
  return (
    <fieldset id={id} tabIndex={-1} className="space-y-3">
      <legend className="text-sm font-medium">{def.label}</legend>
      {error ? <p className="text-sm font-medium text-destructive">{error}</p> : null}
      <ol className="space-y-3">
        {items.map((it, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: list items have no id
          <li key={i} className="space-y-2 rounded-md border p-3">
            <p className="text-sm font-medium">
              {def.label}, {noun} {i + 1}
            </p>
            {plainList ? (
              <div className="space-y-1.5">
                <Label htmlFor={`${id}-${i}`} className="sr-only">
                  {def.label}, line {i + 1}
                </Label>
                <Input id={`${id}-${i}`} lang={lang} value={it as string} maxLength={300} onChange={(e) => set(items.map((x, j) => (j === i ? e.target.value : x)))} />
              </div>
            ) : (
              parts.map(([k, label, mx, multi]) => (
                <div key={k} className="space-y-1.5">
                  <Label htmlFor={`${id}-${i}-${k}`}>{label}</Label>
                  {multi ? (
                    <Textarea id={`${id}-${i}-${k}`} lang={lang} value={(it as Row)[k] ?? ""} maxLength={mx} onChange={(e) => set(items.map((x, j) => (j === i ? { ...(x as Row), [k]: e.target.value } : x)))} />
                  ) : (
                    <Input id={`${id}-${i}-${k}`} lang={lang} value={(it as Row)[k] ?? ""} maxLength={mx} onChange={(e) => set(items.map((x, j) => (j === i ? { ...(x as Row), [k]: e.target.value } : x)))} />
                  )}
                </div>
              ))
            )}
            <div className="flex gap-1">
              {i > 0 ? (
                <Button variant="outline" size="sm" onClick={() => move(i, -1)} aria-label={`Move up: ${noun} ${i + 1}`}>
                  Move up
                </Button>
              ) : null}
              {i < items.length - 1 ? (
                <Button variant="outline" size="sm" onClick={() => move(i, 1)} aria-label={`Move down: ${noun} ${i + 1}`}>
                  Move down
                </Button>
              ) : null}
              <Button variant="ghost" size="sm" onClick={() => set(items.filter((_, j) => j !== i))} aria-label={`Remove: ${noun} ${i + 1}`}>
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ol>
      {items.length < max ? (
        <Button variant="outline" size="sm" onClick={() => set([...items, typeof blank === "string" ? blank : { ...blank }])}>
          Add {noun}
        </Button>
      ) : null}
    </fieldset>
  );
}
