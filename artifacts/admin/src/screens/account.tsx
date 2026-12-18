import type { Me, SessionItem } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ErrorSummary, Field, type FieldErrors, FormSection } from "../components/form";
import { Screen } from "../components/layout";
import { Alert, Badge, Button, Input, Spinner, Table, Td, Th } from "../components/ui";
import { ApiFailure, api } from "../lib/api";
import { useMe } from "../lib/auth";
import { failureMessage, fieldMessage } from "../lib/messages";
import { formatDateTime } from "../lib/utils";
import { PASSWORD_HINT } from "./auth";

// Own account: name, password, and signed-in sessions.
export function Account() {
  const me = useMe();
  const qc = useQueryClient();
  const [name, setName] = useState(me.name);
  const [nameDone, setNameDone] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pwDone, setPwDone] = useState(false);
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => api<{ items: SessionItem[] } | SessionItem[]>("GET", "/auth/sessions") });
  const profile = useMutation({
    mutationFn: () => api<Me>("PUT", "/admin/profile", { body: { name } }),
    onSuccess: (m) => {
      qc.setQueryData(["me"], (old: Me | null) => (old ? { ...old, name: m?.name ?? name } : old));
      setNameDone(true);
    },
  });
  const change = useMutation({
    meta: { quiet401: true },
    mutationFn: () => api("POST", "/auth/change-password", { body: { currentPassword: current, newPassword: next } }),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setRepeat("");
      setErrors({});
      setMessage(null);
      setPwDone(true);
      qc.invalidateQueries({ queryKey: ["sessions"] });
    },
    onError: (e) => {
      setPwDone(false);
      if (e instanceof ApiFailure && e.status === 401) {
        setErrors({ currentPassword: "The current password is wrong." });
        setMessage(null);
        return;
      }
      const f = e instanceof ApiFailure ? e.fields : {};
      setErrors(f.password ? { newPassword: fieldMessage(f.password) } : {});
      setMessage(failureMessage(e));
    },
  });
  const end = useMutation({
    mutationFn: (id: string) => api("DELETE", `/auth/sessions/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });
  const submitPassword = (e: FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (!current) errs.currentPassword = "Enter your current password.";
    if (next.length < 12) errs.newPassword = "Use at least 12 characters.";
    else if (next !== repeat) errs.repeat = "The new passwords do not match.";
    setErrors(errs);
    setMessage(null);
    setPwDone(false);
    if (!Object.keys(errs).length) change.mutate();
  };
  const list = sessions.data ? (Array.isArray(sessions.data) ? sessions.data : sessions.data.items) : [];
  const labels: Record<string, string> = { currentPassword: "Current password", newPassword: "New password", repeat: "Repeat the new password" };
  return (
    <Screen title="Account" description={`${me.email}, ${me.role === "admin" ? "Admin" : "Editor"}`}>
      <FormSection title="Your name">
        <form
          noValidate
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setNameDone(false);
            if (name.trim()) profile.mutate();
          }}
        >
          <Field id="f-name" label="Name" error={!name.trim() ? "Enter your name." : profile.isError ? failureMessage(profile.error) : undefined} className="min-w-64 flex-1">
            {(a) => <Input {...a} value={name} maxLength={120} autoComplete="name" onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Button type="submit" disabled={profile.isPending}>
            Save name
          </Button>
        </form>
        {nameDone ? (
          <Alert variant="success" role="status">
            Your name is saved.
          </Alert>
        ) : null}
      </FormSection>

      <FormSection title="Change password" description="Changing your password signs out your other sessions.">
        <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
        {pwDone ? (
          <Alert variant="success" role="status">
            Your password is changed. Other sessions are signed out.
          </Alert>
        ) : null}
        <form onSubmit={submitPassword} noValidate className="max-w-md space-y-4">
          <input type="email" autoComplete="username" value={me.email} readOnly hidden />
          <Field id="f-currentPassword" label="Current password" error={errors.currentPassword}>
            {(a) => <Input {...a} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
          </Field>
          <Field id="f-newPassword" label="New password" hint={PASSWORD_HINT} error={errors.newPassword}>
            {(a) => <Input {...a} type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
          </Field>
          <Field id="f-repeat" label="Repeat the new password" error={errors.repeat}>
            {(a) => <Input {...a} type="password" autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} />}
          </Field>
          <Button type="submit" disabled={change.isPending}>
            Change password
          </Button>
        </form>
      </FormSection>

      <FormSection title="Your sessions" description="Places where you are signed in. End any you do not recognise.">
        {sessions.isPending ? <Spinner /> : null}
        {sessions.isError ? <Alert variant="destructive">{failureMessage(sessions.error)}</Alert> : null}
        {end.isError ? <Alert variant="destructive">{failureMessage(end.error)}</Alert> : null}
        {list.length ? (
          <Table caption="Your sessions">
            <thead>
              <tr>
                <Th>Browser</Th>
                <Th>Signed in</Th>
                <Th>Last active</Th>
                <Th>
                  <span className="sr-only">Action</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => (
                <tr key={s.id}>
                  <Td className="max-w-80 break-words">{s.userAgent ?? "Unknown"}</Td>
                  <Td className="whitespace-nowrap">{formatDateTime(s.createdAt)}</Td>
                  <Td className="whitespace-nowrap">{formatDateTime(s.lastSeenAt)}</Td>
                  <Td>
                    {s.current ? (
                      <Badge variant="secondary">This session</Badge>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => end.mutate(s.id)} disabled={end.isPending}>
                        End session
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : null}
      </FormSection>
    </Screen>
  );
}
