import type { MediaItem, MediaUse, Paged } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useId, useState } from "react";
import { Link, useLocation } from "wouter";
import { ErrorSummary, Field, type FieldErrors, FormSection } from "../components/form";
import { Screen } from "../components/layout";
import { AltBadge, UploadForm } from "../components/media-picker";
import { Alert, Button, Checkbox, Dialog, Input, Label, Select, Spinner, Table, Td, Th } from "../components/ui";
import { ApiFailure, api, qs } from "../lib/api";
import { failureMessage, mapFieldErrors } from "../lib/messages";
import { formatBytes, formatDateTime } from "../lib/utils";

const USE_NAMES: Record<string, string> = {
  labels: "Label",
  label_translations: "Label",
  team_members: "Team member",
  client_logos: "Client logo",
  case_studies: "Case study",
  case_study_media: "Case study gallery",
  posts: "Blog post",
  post_translations: "Blog post",
  post_media: "Blog post body",
  service_translations: "Service",
  case_study_translations: "Case study",
  fixed_page_translations: "Page",
  site_settings: "Settings",
};
const useName = (u: MediaUse) => USE_NAMES[u.table] ?? u.table;

export function MediaLibrary() {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const [page, setPage] = useState(1);
  const [upload, setUpload] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const searchId = useId();
  const kindId = useId();
  const [, navigate] = useLocation();
  const list = useQuery({ queryKey: ["media", "list", q, kind, page], queryFn: () => api<Paged<MediaItem>>("GET", `/admin/media${qs({ q, kind, page, pageSize: 48 })}`) });
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  return (
    <Screen title="Media library" actions={<Button onClick={() => setUpload(true)}>Upload image</Button>}>
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={searchId}>Search by file name or alt text</Label>
          <Input
            id={searchId}
            type="search"
            value={q}
            className="w-72"
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={kindId}>Type</Label>
          <Select
            id={kindId}
            value={kind}
            className="w-40"
            onChange={(e) => {
              setKind(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="image">Photos</option>
            <option value="svg">SVG</option>
          </Select>
        </div>
      </div>
      {list.isPending ? <Spinner /> : null}
      {list.isError ? <Alert variant="destructive">{failureMessage(list.error)}</Alert> : null}
      {list.data ? (
        <>
          <p className="text-sm text-muted-foreground" role="status">
            {list.data.total} files
          </p>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
            {list.data.items.map((m) => (
              <li key={m.id} className="space-y-2 rounded-xl border p-3">
                <img src={m.thumbnailUrl} alt="" className="h-32 w-full rounded bg-muted object-contain" loading="lazy" />
                <Link href={`/media/${m.id}`} className="block break-all text-sm font-medium">
                  {m.originalFilename}
                </Link>
                <AltBadge m={m} />
                <p className="text-xs text-muted-foreground">Used {m.usageCount ?? 0} times</p>
              </li>
            ))}
          </ul>
          {pages > 1 ? (
            <nav aria-label="Pages" className="flex items-center gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous page
              </Button>
              <span className="text-sm">
                Page {page} of {pages}
              </span>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>
                Next page
              </Button>
            </nav>
          ) : null}
        </>
      ) : null}
      <Dialog open={upload} onClose={() => setUpload(false)} title="Upload image">
        <UploadForm
          onDone={(m, existing) => {
            setUpload(false);
            setNotice(existing ? `${m.originalFilename} was already in the library.` : `${m.originalFilename} is uploaded.`);
            navigate(`/media/${m.id}`);
          }}
        />
      </Dialog>
    </Screen>
  );
}

export function MediaDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const q = useQuery({ queryKey: ["media", id], queryFn: () => api<MediaItem>("GET", `/admin/media/${id}`) });
  const [form, setForm] = useState<{ altEn: string; altNl: string; captionEn: string; captionNl: string; isDecorative: boolean } | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [usedBy, setUsedBy] = useState<MediaUse[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const decId = useId();
  useEffect(() => {
    if (q.data) setForm({ altEn: q.data.altEn ?? "", altNl: q.data.altNl ?? "", captionEn: q.data.captionEn ?? "", captionNl: q.data.captionNl ?? "", isDecorative: q.data.isDecorative });
  }, [q.data]);
  const fail = (e: unknown) => {
    setErrors(e instanceof ApiFailure ? mapFieldErrors(e.fields) : {});
    setMessage(failureMessage(e));
    setNotice(null);
  };
  const ok = (m: MediaItem, text: string) => {
    // Save answers carry no usage list; keep the one already shown.
    qc.setQueryData(["media", id], (old: MediaItem | undefined) => ({ ...m, usedBy: old?.usedBy, usageCount: old?.usageCount }));
    qc.invalidateQueries({ queryKey: ["media", "list"] });
    setErrors({});
    setMessage(null);
    setNotice(text);
  };
  const save = useMutation({
    mutationFn: () =>
      api<MediaItem>("PUT", `/admin/media/${id}`, {
        body: {
          version: q.data!.version,
          altEn: form!.altEn || null,
          altNl: form!.altNl || null,
          captionEn: form!.captionEn || null,
          captionNl: form!.captionNl || null,
          isDecorative: form!.isDecorative,
          focalX: q.data!.focalX,
          focalY: q.data!.focalY,
        },
      }),
    onSuccess: (m) => ok(m, "Saved."),
    onError: fail,
  });
  const replace = useMutation({
    mutationFn: () => {
      const f = new FormData();
      f.set("version", String(q.data!.version));
      f.set("file", replaceFile!);
      return api<MediaItem>("POST", `/admin/media/${id}/replace`, { form: f });
    },
    onSuccess: (m) => {
      setReplaceFile(null);
      ok(m, "The file is replaced. Every page that uses it shows the new file.");
    },
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api("DELETE", `/admin/media/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["media"] });
      navigate("/media");
    },
    onError: (e) => {
      setConfirm(false);
      if (e instanceof ApiFailure && e.code === "still_referenced") setUsedBy(e.body?.usedBy ?? []);
      fail(e);
    },
  });
  if (q.isPending || !form) return q.isError ? <Alert variant="destructive">{failureMessage(q.error)}</Alert> : <Spinner />;
  const m = q.data!;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (!form.isDecorative && !form.altEn.trim()) errs.altEn = "Describe the image in English, or mark it as decorative.";
    if (!form.isDecorative && !form.altNl.trim()) errs.altNl = "Describe the image in Dutch, or mark it as decorative.";
    setErrors(errs);
    setMessage(null);
    if (!Object.keys(errs).length) save.mutate();
  };
  const uses = usedBy ?? m.usedBy ?? [];
  const labels: Record<string, string> = { altEn: "Alt text, English", altNl: "Alt text, Dutch", captionEn: "Caption, English", captionNl: "Caption, Dutch", file: "File" };
  return (
    <Screen title={m.originalFilename} back={{ href: "/media", label: "Back to the media library" }}>
      <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_1fr]">
        <div className="space-y-3">
          <img src={m.thumbnailUrl} alt="" className="w-full rounded-lg border bg-muted object-contain" />
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-muted-foreground">Type</dt>
            <dd>{m.mimeType}</dd>
            <dt className="text-muted-foreground">Size</dt>
            <dd>
              {m.width && m.height ? `${m.width} x ${m.height} pixels, ` : ""}
              {formatBytes(m.bytes)}
            </dd>
            <dt className="text-muted-foreground">Uploaded</dt>
            <dd>{formatDateTime(m.createdAt)}</dd>
            <dt className="text-muted-foreground">Address</dt>
            <dd className="break-all">
              <a href={m.url} target="_blank" rel="noopener">
                {m.url}
              </a>
            </dd>
          </dl>
        </div>
        <div className="space-y-6">
          <FormSection title="Alt text and captions">
            <form onSubmit={submit} noValidate className="space-y-4">
              <div className="flex items-center gap-2">
                <Checkbox id={decId} checked={form.isDecorative} onChange={(e) => setForm({ ...form, isDecorative: e.target.checked })} />
                <Label htmlFor={decId}>Decorative image (no alt text; screen readers skip it)</Label>
              </div>
              {!form.isDecorative ? (
                <>
                  <Field id="f-altEn" label="Alt text, English" hint="What the image shows, for people who cannot see it." error={errors.altEn}>
                    {(a) => <Input {...a} value={form.altEn} maxLength={250} onChange={(e) => setForm({ ...form, altEn: e.target.value })} />}
                  </Field>
                  <Field id="f-altNl" label="Alt text, Dutch" error={errors.altNl}>
                    {(a) => <Input {...a} lang="nl" value={form.altNl} maxLength={250} onChange={(e) => setForm({ ...form, altNl: e.target.value })} />}
                  </Field>
                </>
              ) : null}
              <Field id="f-captionEn" label="Caption, English" hint="Optional." error={errors.captionEn}>
                {(a) => <Input {...a} value={form.captionEn} maxLength={500} onChange={(e) => setForm({ ...form, captionEn: e.target.value })} />}
              </Field>
              <Field id="f-captionNl" label="Caption, Dutch" hint="Optional." error={errors.captionNl}>
                {(a) => <Input {...a} lang="nl" value={form.captionNl} maxLength={500} onChange={(e) => setForm({ ...form, captionNl: e.target.value })} />}
              </Field>
              <Button type="submit" disabled={save.isPending}>
                Save
              </Button>
            </form>
          </FormSection>
          <FormSection title="Replace the file" description="The new file keeps this item's alt text and is used everywhere this one is.">
            <form
              noValidate
              className="flex flex-wrap items-end gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (!replaceFile) return setErrors({ file: "Choose a file." });
                replace.mutate();
              }}
            >
              <Field id="f-file" label="New file" error={errors.file} className="min-w-64 flex-1">
                {(a) => <Input {...a} type="file" accept="image/jpeg,image/png,image/webp,image/avif,image/svg+xml" onChange={(e) => setReplaceFile(e.target.files?.[0] ?? null)} />}
              </Field>
              <Button type="submit" variant="outline" disabled={replace.isPending}>
                {replace.isPending ? "Replacing..." : "Replace file"}
              </Button>
            </form>
          </FormSection>
          <FormSection title="Where it is used">
            {uses.length ? (
              <Table caption="Where it is used">
                <thead>
                  <tr>
                    <Th>Used by</Th>
                    <Th>Field</Th>
                  </tr>
                </thead>
                <tbody>
                  {uses.map((u) => (
                    <tr key={`${u.table}-${u.column}-${u.rowId}`}>
                      <Td>{useName(u)}</Td>
                      <Td>{u.column.replace(/_media_ids?$|_id$/, "").replace(/_/g, " ")}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm">Not used anywhere. It can be deleted.</p>
            )}
            <Button variant="destructive" disabled={uses.length > 0 || remove.isPending} onClick={() => setConfirm(true)}>
              Delete file
            </Button>
            {uses.length ? <p className="text-sm text-muted-foreground">A file in use cannot be deleted. Remove it from the items above first.</p> : null}
          </FormSection>
        </div>
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Delete this file?" description="This cannot be undone.">
        <div className="flex gap-2">
          <Button variant="destructive" onClick={() => remove.mutate()} disabled={remove.isPending}>
            Delete
          </Button>
          <Button variant="outline" onClick={() => setConfirm(false)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </Screen>
  );
}
