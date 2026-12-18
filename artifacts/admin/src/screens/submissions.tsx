import type { Paged, SubmissionItem, SubmissionStatus } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Link, useLocation } from "wouter";
import { FormSection } from "../components/form";
import { Screen } from "../components/layout";
import { Alert, Badge, Button, buttonVariants, Dialog, Input, Label, Select, Spinner, Table, Td, Th } from "../components/ui";
import { api, qs } from "../lib/api";
import { failureMessage } from "../lib/messages";
import { formatDateTime } from "../lib/utils";
import { LOCALE_NAMES } from "./content-config";

const STATUS: Record<SubmissionStatus, string> = { new: "New", read: "Read", archived: "Archived" };

function EmailBadge({ s }: { s: Pick<SubmissionItem, "emailStatus"> }) {
  if (s.emailStatus === "sent") return <Badge variant="success">Email sent</Badge>;
  if (s.emailStatus === "failed") return <Badge variant="destructive">Email failed</Badge>;
  return <Badge variant="warning">Email pending</Badge>;
}

export function Submissions() {
  const ids = { q: useId(), status: useId(), email: useId(), from: useId(), to: useId() };
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [emailStatus, setEmailStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ["submissions", q, status, emailStatus, from, to, page],
    queryFn: () => api<Paged<SubmissionItem>>("GET", `/admin/submissions${qs({ q, status, emailStatus, from, to, page, pageSize: 50 })}`),
  });
  const exportHref = `/api/admin/submissions/export.csv${qs({ status, from, to })}`;
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  const reset = (fn: (v: string) => void) => (v: string) => {
    fn(v);
    setPage(1);
  };
  return (
    <Screen
      title="Submissions"
      description="Messages sent with the contact form."
      actions={
        <a href={exportHref} className={buttonVariants({ variant: "outline" })} download>
          Export CSV
        </a>
      }
    >
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={ids.q}>Search</Label>
          <Input id={ids.q} type="search" value={q} className="w-60" onChange={(e) => reset(setQ)(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.status}>Status</Label>
          <Select id={ids.status} value={status} className="w-36" onChange={(e) => reset(setStatus)(e.target.value)}>
            <option value="">All</option>
            <option value="new">New</option>
            <option value="read">Read</option>
            <option value="archived">Archived</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.email}>Notification email</Label>
          <Select id={ids.email} value={emailStatus} className="w-36" onChange={(e) => reset(setEmailStatus)(e.target.value)}>
            <option value="">All</option>
            <option value="sent">Sent</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.from}>From date</Label>
          <Input id={ids.from} type="date" value={from} className="w-44" onChange={(e) => reset(setFrom)(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.to}>To date</Label>
          <Input id={ids.to} type="date" value={to} className="w-44" onChange={(e) => reset(setTo)(e.target.value)} />
        </div>
      </div>
      <p className="text-sm text-muted-foreground">The export uses the status and date filters.</p>
      {list.isPending ? <Spinner /> : null}
      {list.isError ? <Alert variant="destructive">{failureMessage(list.error)}</Alert> : null}
      {list.data ? (
        <>
          <Table caption="Submissions">
            <thead>
              <tr>
                <Th>Received</Th>
                <Th>Name</Th>
                <Th>Topic</Th>
                <Th>Status</Th>
                <Th>Notification</Th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.map((s) => (
                <tr key={s.id}>
                  <Td className="whitespace-nowrap">
                    <Link href={`/submissions/${s.id}`}>{formatDateTime(s.createdAt)}</Link>
                  </Td>
                  <Td>
                    {s.name}
                    {s.company ? <span className="text-muted-foreground">, {s.company}</span> : null}
                  </Td>
                  <Td>{s.topic}</Td>
                  <Td>{s.status === "new" ? <Badge>New</Badge> : STATUS[s.status]}</Td>
                  <Td>
                    <EmailBadge s={s} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
          {!list.data.items.length ? <p className="text-sm">No submissions found.</p> : null}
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
    </Screen>
  );
}

export function SubmissionDetail({ id }: { id: string }) {
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const q = useQuery({ queryKey: ["submission", id], queryFn: () => api<SubmissionItem>("GET", `/admin/submissions/${id}`) });
  const done = (s: SubmissionItem | null, text: string) => {
    if (s) qc.setQueryData(["submission", id], s);
    qc.invalidateQueries({ queryKey: ["submissions"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    setNotice(text);
  };
  const patch = useMutation({
    mutationFn: (status: SubmissionStatus) => api<SubmissionItem>("PATCH", `/admin/submissions/${id}`, { body: { status } }),
    onSuccess: (s) => done(s, `Marked as ${STATUS[s.status].toLowerCase()}.`),
  });
  const resend = useMutation({
    mutationFn: () => api<{ outcome: string; submission: SubmissionItem | null }>("POST", `/admin/submissions/${id}/resend`),
    onSuccess: (r) => done(r.submission, r.submission?.emailStatus === "sent" ? "The notification email is sent again." : "The email could not be sent. It will be tried again."),
  });
  const remove = useMutation({
    mutationFn: () => api("DELETE", `/admin/submissions/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["submissions"] });
      navigate("/submissions");
    },
  });
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Alert variant="destructive">{failureMessage(q.error)}</Alert>;
  const s = q.data;
  const error = patch.error ?? resend.error ?? remove.error;
  return (
    <Screen title={`Submission from ${s.name}`} back={{ href: "/submissions", label: "Back to submissions" }} description={`Received ${formatDateTime(s.createdAt)}`}>
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}
      {error ? <Alert variant="destructive">{failureMessage(error)}</Alert> : null}
      <FormSection title="Message">
        <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Name</dt>
          <dd>{s.name}</dd>
          <dt className="text-muted-foreground">Email</dt>
          <dd>
            <a href={`mailto:${s.email}`}>{s.email}</a>
          </dd>
          <dt className="text-muted-foreground">Company</dt>
          <dd>{s.company ?? "Not given"}</dd>
          <dt className="text-muted-foreground">Topic</dt>
          <dd>{s.topic}</dd>
          <dt className="text-muted-foreground">Message</dt>
          <dd className="whitespace-pre-wrap">{s.message ?? "No message"}</dd>
          <dt className="text-muted-foreground">Language</dt>
          <dd>{LOCALE_NAMES[s.locale]}</dd>
          <dt className="text-muted-foreground">Sent from</dt>
          <dd className="break-all">{s.sourcePath}</dd>
          <dt className="text-muted-foreground">Privacy notice</dt>
          <dd>Version {s.privacyNoticeVersion}</dd>
          <dt className="text-muted-foreground">Status</dt>
          <dd>{STATUS[s.status]}</dd>
          <dt className="text-muted-foreground">Notification</dt>
          <dd className="space-y-1">
            <EmailBadge s={s} /> <span className="text-muted-foreground">{s.emailAttempts} attempts{s.emailedAt ? `, sent ${formatDateTime(s.emailedAt)}` : ""}</span>
            {s.emailLastError ? <p className="text-destructive">Last error: {s.emailLastError}</p> : null}
          </dd>
        </dl>
      </FormSection>
      <div className="flex flex-wrap gap-2">
        {(["new", "read", "archived"] as const)
          .filter((x) => x !== s.status)
          .map((x) => (
            <Button key={x} variant="outline" disabled={patch.isPending} onClick={() => patch.mutate(x)}>
              Mark as {STATUS[x].toLowerCase()}
            </Button>
          ))}
        <Button variant="secondary" disabled={resend.isPending || s.emailStatus === "pending"} onClick={() => resend.mutate()}>
          {resend.isPending ? "Sending..." : "Send the notification again"}
        </Button>
        <Button variant="destructive" onClick={() => setConfirm(true)}>
          Delete
        </Button>
      </div>
      <Dialog open={confirm} onClose={() => setConfirm(false)} title="Delete this submission?" description="This cannot be undone.">
        <div className="flex gap-2">
          <Button variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate()}>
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
