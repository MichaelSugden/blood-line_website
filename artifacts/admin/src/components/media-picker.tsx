import type { MediaItem, Paged } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { ApiFailure, api, qs } from "../lib/api";
import { failureMessage, mapFieldErrors } from "../lib/messages";
import { cn } from "../lib/utils";
import { ErrorSummary, Field, type FieldErrors } from "./form";
import { Alert, Badge, Button, Checkbox, Dialog, Input, Label, Spinner } from "./ui";

export const altStatus = (m: Pick<MediaItem, "isDecorative" | "altEn" | "altNl">) =>
  m.isDecorative ? "decorative" : m.altEn?.trim() && m.altNl?.trim() ? "complete" : "missing";

export function AltBadge({ m }: { m: Pick<MediaItem, "isDecorative" | "altEn" | "altNl"> }) {
  const s = altStatus(m);
  if (s === "decorative") return <Badge variant="secondary">Decorative</Badge>;
  if (s === "complete") return <Badge variant="success">Alt text in both languages</Badge>;
  return <Badge variant="warning">Alt text missing</Badge>;
}

// Upload with alt text per language, or the decorative flag (api-design.md 5.2).
export function UploadForm({ onDone }: { onDone: (m: MediaItem, existing: boolean) => void }) {
  const id = useId();
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [altEn, setAltEn] = useState("");
  const [altNl, setAltNl] = useState("");
  const [decorative, setDecorative] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: async () => {
      const form = new FormData();
      form.set("altEn", altEn);
      form.set("altNl", altNl);
      form.set("isDecorative", decorative ? "true" : "false");
      form.set("file", file!);
      const res = await fetch("/api/admin/media", { method: "POST", body: form, headers: { "X-Requested-With": "bloodline-admin", Accept: "application/json" } });
      const json = (await res.json().catch(() => null)) as (MediaItem & { error?: { code: string; message: string; fields?: Record<string, string> } }) | null;
      if (!res.ok) throw new ApiFailure(res.status, (json?.error?.code ?? "internal") as never, json?.error?.message ?? "", json?.error?.fields ?? {});
      return { media: json as MediaItem, existing: res.status === 200 };
    },
    onSuccess: ({ media, existing }) => {
      qc.invalidateQueries({ queryKey: ["media"] });
      setFile(null);
      setAltEn("");
      setAltNl("");
      setDecorative(false);
      onDone(media, existing);
    },
    onError: (e) => {
      setErrors(e instanceof ApiFailure ? mapFieldErrors(e.fields) : {});
      setMessage(failureMessage(e));
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (!file) errs.file = "Choose a file.";
    if (!decorative && !altEn.trim()) errs.altEn = "Describe the image in English, or mark it as decorative.";
    if (!decorative && !altNl.trim()) errs.altNl = "Describe the image in Dutch, or mark it as decorative.";
    setErrors(errs);
    setMessage(null);
    if (Object.keys(errs).length) return;
    upload.mutate();
  };
  const labels: Record<string, string> = { file: "File", altEn: "Alt text, English", altNl: "Alt text, Dutch" };
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
      <Field id="f-file" label="File" hint="JPEG, PNG, WebP, AVIF or SVG, up to 20 MB." error={errors.file} required>
        {(a) => <Input {...a} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}
      </Field>
      <div className="flex items-center gap-2">
        <Checkbox id={`${id}-dec`} checked={decorative} onChange={(e) => setDecorative(e.target.checked)} />
        <Label htmlFor={`${id}-dec`}>Decorative image (no alt text; screen readers skip it)</Label>
      </div>
      {!decorative ? (
        <>
          <Field id="f-altEn" label="Alt text, English" hint="What the image shows, for people who cannot see it." error={errors.altEn} required>
            {(a) => <Input {...a} value={altEn} maxLength={250} onChange={(e) => setAltEn(e.target.value)} />}
          </Field>
          <Field id="f-altNl" label="Alt text, Dutch" error={errors.altNl} required>
            {(a) => <Input {...a} lang="nl" value={altNl} maxLength={250} onChange={(e) => setAltNl(e.target.value)} />}
          </Field>
        </>
      ) : null}
      <Button type="submit" disabled={upload.isPending}>
        {upload.isPending ? "Uploading..." : "Upload"}
      </Button>
    </form>
  );
}

// Choose an image from the library, or upload one.
export function MediaPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (m: MediaItem) => void }) {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"library" | "upload">("library");
  const searchId = useId();
  const list = useQuery({
    queryKey: ["media", "picker", q],
    queryFn: () => api<Paged<MediaItem>>("GET", `/admin/media${qs({ q, pageSize: 100 })}`),
    enabled: open,
  });
  return (
    <Dialog open={open} onClose={onClose} title="Choose an image" wide>
      <div className="mb-4 flex gap-2">
        <Button variant={tab === "library" ? "secondary" : "outline"} size="sm" aria-pressed={tab === "library"} onClick={() => setTab("library")}>
          From the library
        </Button>
        <Button variant={tab === "upload" ? "secondary" : "outline"} size="sm" aria-pressed={tab === "upload"} onClick={() => setTab("upload")}>
          Upload a new image
        </Button>
      </div>
      {tab === "upload" ? (
        <UploadForm onDone={(m) => onPick(m)} />
      ) : (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={searchId}>Search by file name or alt text</Label>
            <Input id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {list.isPending ? <Spinner /> : null}
          {list.isError ? <Alert variant="destructive">{failureMessage(list.error)}</Alert> : null}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {list.data?.items.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  onClick={() => onPick(m)}
                  className={cn("flex w-full cursor-pointer flex-col gap-2 rounded-lg border p-2 text-left text-sm hover:bg-accent")}
                >
                  <img src={m.thumbnailUrl} alt="" className="h-24 w-full rounded object-contain bg-muted" />
                  <span className="break-all">{m.originalFilename}</span>
                  <span className="text-muted-foreground">{m.altEn || (m.isDecorative ? "Decorative" : "No alt text")}</span>
                </button>
              </li>
            ))}
          </ul>
          {list.data && !list.data.items.length ? <p className="text-sm text-muted-foreground">No images match.</p> : null}
        </div>
      )}
    </Dialog>
  );
}

// A media field: the chosen image with its alt text state, and buttons to choose, change or remove it.
export function MediaField({ id, value, onChange, nullable, describedBy, invalid, disabled }: { id: string; value: string | null; onChange: (v: string | null) => void; nullable: boolean; describedBy?: string; invalid?: boolean; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["media", value], queryFn: () => api<MediaItem>("GET", `/admin/media/${value}`), enabled: Boolean(value) });
  return (
    <div className={cn("flex flex-wrap items-center gap-3 rounded-md border border-input p-2", invalid && "border-destructive")}>
      {value && q.data ? (
        <>
          <img src={q.data.thumbnailUrl} alt="" className="h-14 w-20 rounded bg-muted object-contain" />
          <div className="min-w-0 flex-1 space-y-1 text-sm">
            <p className="break-all">{q.data.originalFilename}</p>
            <AltBadge m={q.data} />
          </div>
        </>
      ) : (
        <p className="flex-1 text-sm text-muted-foreground">{value ? "Loading image..." : "No image chosen."}</p>
      )}
      <div className="flex gap-2">
        <Button id={id} variant="outline" size="sm" onClick={() => setOpen(true)} aria-describedby={describedBy} disabled={disabled}>
          {value ? "Change image" : "Choose image"}
        </Button>
        {value && nullable ? (
          <Button variant="ghost" size="sm" onClick={() => onChange(null)} disabled={disabled}>
            Remove
          </Button>
        ) : null}
      </div>
      <MediaPicker
        open={open}
        onClose={() => setOpen(false)}
        onPick={(m) => {
          setOpen(false);
          onChange(m.id);
        }}
      />
    </div>
  );
}
