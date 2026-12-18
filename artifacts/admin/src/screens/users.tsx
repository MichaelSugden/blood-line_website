import type { AuditItem, InviteAnswer, Paged, Role, UserItem, UserStatus } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { ErrorSummary, Field, type FieldErrors } from "../components/form";
import { Screen } from "../components/layout";
import { Alert, Badge, Button, Dialog, Input, Label, Select, Spinner, Table, Td, Th } from "../components/ui";
import { ApiFailure, api, qs } from "../lib/api";
import { useMe } from "../lib/auth";
import { failureMessage, mapFieldErrors } from "../lib/messages";
import { formatDateTime } from "../lib/utils";

const ROLE: Record<Role, string> = { admin: "Admin", editor: "Editor" };
const STATUS: Record<UserStatus, string> = { invited: "Invited", active: "Active", disabled: "Disabled" };

// A link to hand over by hand while email sending is not set up.
function LinkBox({ title, link, note }: { title: string; link: string; note: string }) {
  const id = useId();
  return (
    <Alert variant="success" role="status" className="space-y-2">
      <p className="font-medium">{title}</p>
      <p>{note}</p>
      <Label htmlFor={id}>Link</Label>
      <Input id={id} readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
    </Alert>
  );
}

export function Users() {
  const me = useMe();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["users"], queryFn: () => api<{ items: UserItem[] }>("GET", "/admin/users") });
  const [invite, setInvite] = useState(false);
  const [edit, setEdit] = useState<UserItem | null>(null);
  const [remove, setRemove] = useState<UserItem | null>(null);
  const [link, setLink] = useState<{ title: string; link: string; note: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [form, setForm] = useState({ email: "", name: "", role: "editor" as Role, status: "active" as UserStatus });
  const fail = (e: unknown) => {
    setErrors(e instanceof ApiFailure ? mapFieldErrors(e.fields) : {});
    setMessage(failureMessage(e));
  };
  const create = useMutation({
    mutationFn: () => api<InviteAnswer>("POST", "/admin/users", { body: { email: form.email, name: form.name, role: form.role } }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      setInvite(false);
      setNotice(null);
      setLink({ title: `${r.user.name} is invited.`, link: r.inviteLink, note: "The invitation is sent by email when email sending is set up. You can also pass on this link. It works for 72 hours and only once." });
    },
    onError: fail,
  });
  const update = useMutation({
    mutationFn: () => api<UserItem>("PUT", `/admin/users/${edit!.id}`, { body: { name: form.name, role: form.role, status: form.status } }),
    onSuccess: (u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      setEdit(null);
      setLink(null);
      setNotice(`${u.name} is saved.`);
    },
    onError: fail,
  });
  const resetLink = useMutation({
    mutationFn: (u: UserItem) => api<{ resetLink: string }>("POST", `/admin/users/${u.id}/reset-link`),
    onSuccess: (r, u) => {
      setNotice(null);
      setLink({ title: `Reset link for ${u.name}`, link: r.resetLink, note: "Sent by email when email sending is set up. It works for one hour and only once." });
    },
  });
  const del = useMutation({
    mutationFn: (u: UserItem) => api("DELETE", `/admin/users/${u.id}`),
    onSuccess: (_r, u) => {
      qc.invalidateQueries({ queryKey: ["users"] });
      setRemove(null);
      setNotice(`${u.name} is deleted.`);
    },
  });
  const openInvite = () => {
    setForm({ email: "", name: "", role: "editor", status: "invited" });
    setErrors({});
    setMessage(null);
    setInvite(true);
  };
  const openEdit = (u: UserItem) => {
    setForm({ email: u.email, name: u.name, role: u.role, status: u.status });
    setErrors({});
    setMessage(null);
    setEdit(u);
  };
  const submitInvite = (e: FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (!form.email.trim()) errs.email = "Enter an email address.";
    if (!form.name.trim()) errs.name = "Enter a name.";
    setErrors(errs);
    setMessage(null);
    if (!Object.keys(errs).length) create.mutate();
  };
  const submitEdit = (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return setErrors({ name: "Enter a name." });
    setErrors({});
    setMessage(null);
    update.mutate();
  };
  const labels: Record<string, string> = { email: "Email address", name: "Name", role: "Role", status: "Status" };
  const rowError = resetLink.error ?? del.error;
  return (
    <Screen title="Users" actions={<Button onClick={openInvite}>Invite a user</Button>}>
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}
      {link ? <LinkBox {...link} /> : null}
      {rowError ? <Alert variant="destructive">{failureMessage(rowError)}</Alert> : null}
      {list.isPending ? <Spinner /> : null}
      {list.isError ? <Alert variant="destructive">{failureMessage(list.error)}</Alert> : null}
      {list.data ? (
        <Table caption="Users">
          <thead>
            <tr>
              <Th>Name</Th>
              <Th>Email</Th>
              <Th>Role</Th>
              <Th>Status</Th>
              <Th>Last sign-in</Th>
              <Th>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {list.data.items.map((u) => (
              <tr key={u.id}>
                <Td className="font-medium">
                  {u.name}
                  {u.id === me.id ? <span className="text-muted-foreground"> (you)</span> : null}
                </Td>
                <Td className="break-all">{u.email}</Td>
                <Td>{ROLE[u.role]}</Td>
                <Td>
                  <Badge variant={u.status === "active" ? "success" : u.status === "invited" ? "warning" : "secondary"}>{STATUS[u.status]}</Badge>
                </Td>
                <Td className="whitespace-nowrap">{u.lastLoginAt ? formatDateTime(u.lastLoginAt) : "Never"}</Td>
                <Td>
                  <div className="flex flex-wrap gap-1">
                    <Button variant="outline" size="sm" aria-label={`Edit ${u.name}`} onClick={() => openEdit(u)}>
                      Edit
                    </Button>
                    {u.status === "active" ? (
                      <Button variant="outline" size="sm" aria-label={`Reset link for ${u.name}`} disabled={resetLink.isPending} onClick={() => resetLink.mutate(u)}>
                        Reset link
                      </Button>
                    ) : (
                      <Button variant="ghost" size="sm" aria-label={`Delete ${u.name}`} onClick={() => setRemove(u)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}

      <Dialog open={invite} onClose={() => setInvite(false)} title="Invite a user" description="The person sets their own password with the invitation link.">
        <form onSubmit={submitInvite} noValidate className="space-y-4">
          <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
          <Field id="f-email" label="Email address" error={errors.email}>
            {(a) => <Input {...a} type="email" value={form.email} maxLength={254} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
          </Field>
          <Field id="f-name" label="Name" error={errors.name}>
            {(a) => <Input {...a} value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
          </Field>
          <Field id="f-role" label="Role" hint="Editors manage content. Admins also manage users, settings, redirects and submissions." error={errors.role}>
            {(a) => (
              <Select {...a} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                <option value="editor">Editor</option>
                <option value="admin">Admin</option>
              </Select>
            )}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={create.isPending}>
              Send invitation
            </Button>
            <Button variant="outline" onClick={() => setInvite(false)}>
              Cancel
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={edit !== null} onClose={() => setEdit(null)} title={edit ? `Edit ${edit.name}` : "Edit user"} description={edit?.email}>
        <form onSubmit={submitEdit} noValidate className="space-y-4">
          <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
          <Field id="f-name" label="Name" error={errors.name}>
            {(a) => <Input {...a} value={form.name} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
          </Field>
          <Field id="f-role" label="Role" error={errors.role}>
            {(a) => (
              <Select {...a} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
                <option value="editor">Editor</option>
                <option value="admin">Admin</option>
              </Select>
            )}
          </Field>
          <Field id="f-status" label="Status" hint="A disabled user is signed out and cannot sign in." error={errors.status}>
            {(a) => (
              <Select {...a} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as UserStatus })}>
                {edit?.status === "invited" ? <option value="invited">Invited</option> : <option value="active">Active</option>}
                <option value="disabled">Disabled</option>
              </Select>
            )}
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={update.isPending}>
              Save
            </Button>
            <Button variant="outline" onClick={() => setEdit(null)}>
              Cancel
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={remove !== null} onClose={() => setRemove(null)} title={remove ? `Delete ${remove.name}?` : "Delete user?"} description="This cannot be undone. Their changes stay in the audit log.">
        <div className="flex gap-2">
          <Button variant="destructive" disabled={del.isPending} onClick={() => remove && del.mutate(remove)}>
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

const ACTION: Record<string, string> = {
  create: "Created",
  update: "Changed",
  delete: "Deleted",
  publish: "Published",
  unpublish: "Unpublished",
  archive: "Archived",
  login: "Signed in",
  login_failed: "Failed sign-in",
  logout: "Signed out",
  invite: "Invited",
  role_change: "Changed role",
  password_reset: "Password reset",
  export: "Exported",
};

export function AuditLog() {
  const ids = { entity: useId(), from: useId(), to: useId() };
  const [entityType, setEntityType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const q = useQuery({
    queryKey: ["audit", entityType, from, to, page],
    queryFn: () => api<Paged<AuditItem>>("GET", `/admin/audit${qs({ entityType, from, to, page, pageSize: 50 })}`),
  });
  const pages = q.data ? Math.max(1, Math.ceil(q.data.total / q.data.pageSize)) : 1;
  return (
    <Screen title="Audit log" description="Every change, sign-in and export, newest first.">
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={ids.entity}>Kind of item</Label>
          <Select
            id={ids.entity}
            value={entityType}
            className="w-52"
            onChange={(e) => {
              setEntityType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            {["case_study", "post", "service", "team_member", "label", "location", "client_logo", "media", "fixed_page", "site_settings", "redirect", "contact_submission", "user", "session"].map((t) => (
              <option key={t} value={t}>
                {t.replace(/_/g, " ")}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.from}>From date</Label>
          <Input id={ids.from} type="date" value={from} className="w-44" onChange={(e) => (setFrom(e.target.value), setPage(1))} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.to}>To date</Label>
          <Input id={ids.to} type="date" value={to} className="w-44" onChange={(e) => (setTo(e.target.value), setPage(1))} />
        </div>
      </div>
      {q.isPending ? <Spinner /> : null}
      {q.isError ? <Alert variant="destructive">{failureMessage(q.error)}</Alert> : null}
      {q.data ? (
        <>
          <Table caption="Audit log">
            <thead>
              <tr>
                <Th>When</Th>
                <Th>Who</Th>
                <Th>What</Th>
                <Th>Item</Th>
                <Th>Details</Th>
              </tr>
            </thead>
            <tbody>
              {q.data.items.map((a) => (
                <tr key={a.id}>
                  <Td className="whitespace-nowrap">{formatDateTime(a.at)}</Td>
                  <Td>{a.userName ?? (a.userId ? "Deleted user" : "System")}</Td>
                  <Td>{ACTION[a.action] ?? a.action}</Td>
                  <Td>
                    {a.entityType.replace(/_/g, " ")}
                    {a.entityId ? <span className="block font-mono text-xs text-muted-foreground">{a.entityId.slice(0, 8)}</span> : null}
                  </Td>
                  <Td className="max-w-96 break-words font-mono text-xs">{a.details ? JSON.stringify(a.details) : ""}</Td>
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
    </Screen>
  );
}
