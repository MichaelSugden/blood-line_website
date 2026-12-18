import type { Paged, RedirectImportAnswer, RedirectItem, RedirectTestAnswer } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { ErrorSummary, Field, type FieldErrors, FormSection } from "../components/form";
import { Screen } from "../components/layout";
import { Alert, Badge, Button, Dialog, Input, Label, Select, Spinner, Table, Td, Textarea, Th } from "../components/ui";
import { ApiFailure, api, qs } from "../lib/api";
import { isAdmin, useMe } from "../lib/auth";
import { failureMessage, fieldMessage, mapFieldErrors } from "../lib/messages";
import { formatDateTime } from "../lib/utils";

const SOURCE: Record<string, string> = { migration: "Old site", slug_change: "Address change", manual: "Added by hand" };
const RULE: Record<string, string> = {
  table: "a redirect in this list",
  code: "a fixed rule in the site code",
  upload: "the rule for old uploaded files",
  canonical: "the address clean-up rule (case or trailing slash)",
  unsafe: "the rule for addresses that could lead off the site",
  none: "no rule",
};
type Form = { id: string | null; fromPath: string; toPath: string; statusCode: "301" | "302" | "410"; note: string };
const EMPTY: Form = { id: null, fromPath: "", toPath: "", statusCode: "301", note: "" };

function TestTool() {
  const id = useId();
  const [path, setPath] = useState("");
  const [error, setError] = useState<string | undefined>();
  const test = useMutation({ mutationFn: () => api<RedirectTestAnswer>("POST", "/admin/redirects/test", { body: { path } }) });
  return (
    <FormSection title="Test an address" description="See what the site answers for an address, without changing anything.">
      <form
        noValidate
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!path.startsWith("/")) return setError("Enter a path that starts with /, for example /old-page/.");
          setError(undefined);
          test.mutate();
        }}
      >
        <Field id={`${id}-path`} label="Path" error={error} className="min-w-64 flex-1">
          {(a) => <Input {...a} value={path} placeholder="/old-page/" onChange={(e) => setPath(e.target.value)} />}
        </Field>
        <Button type="submit" variant="outline" disabled={test.isPending}>
          Test
        </Button>
      </form>
      <div role="status" aria-live="polite">
        {test.isError ? <Alert variant="destructive">{failureMessage(test.error)}</Alert> : null}
        {test.data ? (
          <Alert>
            {test.data.status === null
              ? "No redirect. The site shows the page at this address, or its 404 page."
              : test.data.rule === "unsafe"
                ? "404 Not found, never a redirect: an address that starts with two slashes or a backslash could lead off the site."
                : test.data.status === 410
                ? `410 Gone, by ${RULE[test.data.rule]}.`
                : `${test.data.status} redirect to ${test.data.location}, by ${RULE[test.data.rule]}.`}
          </Alert>
        ) : null}
      </div>
    </FormSection>
  );
}

function ImportTool() {
  const id = useId();
  const qc = useQueryClient();
  const [csv, setCsv] = useState("");
  const run = useMutation({
    mutationFn: (apply: boolean) => api<RedirectImportAnswer>("POST", `/admin/redirects/import${qs({ apply: apply ? "true" : undefined })}`, { body: { csv } }),
    onSuccess: (r) => {
      if (r.applied) qc.invalidateQueries({ queryKey: ["redirects"] });
    },
  });
  const r = run.data;
  return (
    <FormSection title="Import from CSV" description="One redirect per line: from,to,status. The status is 301, 302 or 410. Check first, then apply.">
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-csv`}>CSV lines</Label>
        <Textarea id={`${id}-csv`} value={csv} rows={6} className="font-mono" maxLength={90000} onChange={(e) => setCsv(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <Button variant="outline" disabled={!csv.trim() || run.isPending} onClick={() => run.mutate(false)}>
          Check
        </Button>
        <Button disabled={!csv.trim() || run.isPending || !r || r.applied || r.created.length + r.updated.length === 0} onClick={() => run.mutate(true)}>
          Apply
        </Button>
      </div>
      <div role="status" aria-live="polite">
        {run.isError ? <Alert variant="destructive">{failureMessage(run.error)}</Alert> : null}
        {r ? (
          <Alert variant={r.rejected.length ? "warning" : "success"} className="space-y-1">
            <p>
              {r.applied ? "Applied" : "Check result"}: {r.created.length} new, {r.updated.length} changed, {r.rejected.length} refused.
            </p>
            {r.rejected.length ? (
              <ul className="list-disc pl-5">
                {r.rejected.map((x) => (
                  <li key={`${x.line}-${x.fromPath}`}>
                    Line {x.line} ({x.fromPath || "empty"}): {Object.values(x.fields).map(fieldMessage).join(" ")}
                  </li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}
      </div>
    </FormSection>
  );
}

export function Redirects() {
  const me = useMe();
  const admin = isAdmin(me);
  const qc = useQueryClient();
  const searchId = useId();
  const sourceId = useId();
  const [q, setQ] = useState("");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [remove, setRemove] = useState<RedirectItem | null>(null);
  const list = useQuery({ queryKey: ["redirects", q, source, page], queryFn: () => api<Paged<RedirectItem>>("GET", `/admin/redirects${qs({ q, source, page, pageSize: 50 })}`) });
  const save = useMutation({
    mutationFn: (f: Form) => {
      const body = { fromPath: f.fromPath.trim(), toPath: f.statusCode === "410" ? "" : f.toPath.trim(), statusCode: Number(f.statusCode), note: f.note.trim() || null };
      return f.id ? api<RedirectItem & { resolvedFrom?: string }>("PUT", `/admin/redirects/${f.id}`, { body }) : api<RedirectItem & { resolvedFrom?: string }>("POST", "/admin/redirects", { body });
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["redirects"] });
      setForm(null);
      setNotice(`Saved: ${r.fromPath} ${r.statusCode === 410 ? "is gone (410)" : `redirects to ${r.toPath}`}.${r.resolvedFrom ? ` The target ${r.resolvedFrom} itself redirects, so the final address is used.` : ""}`);
    },
    onError: (e) => {
      setErrors(e instanceof ApiFailure ? mapFieldErrors(e.fields) : {});
      setMessage(failureMessage(e));
    },
  });
  const del = useMutation({
    mutationFn: (id: string) => api("DELETE", `/admin/redirects/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["redirects"] });
      setRemove(null);
      setNotice("Redirect deleted.");
    },
  });
  const open = (f: Form) => {
    setErrors({});
    setMessage(null);
    setNotice(null);
    setForm(f);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const errs: FieldErrors = {};
    if (!form.fromPath.trim().startsWith("/")) errs.fromPath = "Enter a path that starts with /.";
    if (form.statusCode !== "410" && !form.toPath.trim()) errs.toPath = "Enter where the address should go.";
    setErrors(errs);
    setMessage(null);
    if (!Object.keys(errs).length) save.mutate(form);
  };
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  const labels: Record<string, string> = { fromPath: "From", toPath: "To", statusCode: "Type", note: "Note" };
  return (
    <Screen
      title="Redirects"
      description={admin ? undefined : "You can view and test redirects. Only an Admin can change them."}
      actions={admin ? <Button onClick={() => open(EMPTY)}>New redirect</Button> : undefined}
    >
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}
      <TestTool />
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={searchId}>Search</Label>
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
          <Label htmlFor={sourceId}>Source</Label>
          <Select
            id={sourceId}
            value={source}
            className="w-48"
            onChange={(e) => {
              setSource(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="migration">Old site</option>
            <option value="slug_change">Address change</option>
            <option value="manual">Added by hand</option>
          </Select>
        </div>
      </div>
      {list.isPending ? <Spinner /> : null}
      {list.isError ? <Alert variant="destructive">{failureMessage(list.error)}</Alert> : null}
      {list.data ? (
        <>
          <Table caption="Redirects">
            <thead>
              <tr>
                <Th>From</Th>
                <Th>To</Th>
                <Th>Type</Th>
                <Th>Source</Th>
                <Th>Used</Th>
                {admin ? (
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((r) => (
                <tr key={r.id}>
                  <Td className="break-all font-mono text-xs">{r.fromPath}</Td>
                  <Td className="break-all font-mono text-xs">{r.statusCode === 410 ? "" : r.toPath}</Td>
                  <Td>
                    <Badge variant={r.statusCode === 410 ? "secondary" : "outline"}>{r.statusCode === 410 ? "410 Gone" : r.statusCode}</Badge>
                  </Td>
                  <Td>{SOURCE[r.source]}</Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {r.hits} times{r.lastHitAt ? `, last ${formatDateTime(r.lastHitAt)}` : ""}
                  </Td>
                  {admin ? (
                    <Td>
                      <div className="flex gap-1">
                        <Button variant="outline" size="sm" aria-label={`Edit the redirect from ${r.fromPath}`} onClick={() => open({ id: r.id, fromPath: r.fromPath, toPath: r.toPath, statusCode: String(r.statusCode) as Form["statusCode"], note: r.note ?? "" })}>
                          Edit
                        </Button>
                        <Button variant="ghost" size="sm" aria-label={`Delete the redirect from ${r.fromPath}`} onClick={() => setRemove(r)}>
                          Delete
                        </Button>
                      </div>
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </Table>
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
      {admin ? <ImportTool /> : null}

      <Dialog open={form !== null} onClose={() => setForm(null)} title={form?.id ? "Edit redirect" : "New redirect"}>
        {form ? (
          <form onSubmit={submit} noValidate className="space-y-4">
            <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
            <Field id="f-fromPath" label="From" hint="The old address, a path that starts with /." error={errors.fromPath}>
              {(a) => <Input {...a} value={form.fromPath} maxLength={500} placeholder="/old-page/" onChange={(e) => setForm({ ...form, fromPath: e.target.value })} />}
            </Field>
            <Field id="f-statusCode" label="Type" error={errors.statusCode}>
              {(a) => (
                <Select {...a} value={form.statusCode} onChange={(e) => setForm({ ...form, statusCode: e.target.value as Form["statusCode"] })}>
                  <option value="301">301, moved for good</option>
                  <option value="302">302, moved for now</option>
                  <option value="410">410, gone</option>
                </Select>
              )}
            </Field>
            {form.statusCode !== "410" ? (
              <Field id="f-toPath" label="To" hint="A path on this site, or a full https:// address." error={errors.toPath}>
                {(a) => <Input {...a} value={form.toPath} maxLength={1000} placeholder="/new-page/" onChange={(e) => setForm({ ...form, toPath: e.target.value })} />}
              </Field>
            ) : null}
            <Field id="f-note" label="Note" hint="Optional. Only shown here." error={errors.note}>
              {(a) => <Input {...a} value={form.note} maxLength={500} onChange={(e) => setForm({ ...form, note: e.target.value })} />}
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={save.isPending}>
                Save
              </Button>
              <Button variant="outline" onClick={() => setForm(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
      </Dialog>
      <Dialog open={remove !== null} onClose={() => setRemove(null)} title="Delete this redirect?" description={remove ? `${remove.fromPath} will show the 404 page again. This cannot be undone.` : undefined}>
        {del.isError ? <Alert variant="destructive" className="mb-3">{failureMessage(del.error)}</Alert> : null}
        <div className="flex gap-2">
          <Button variant="destructive" disabled={del.isPending} onClick={() => remove && del.mutate(remove.id)}>
            Delete
          </Button>
          <Button variant="outline" onClick={() => setRemove(null)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </Screen>
  );
}
