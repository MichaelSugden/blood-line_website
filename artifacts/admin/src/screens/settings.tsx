import type { SettingsView } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useEffect, useState } from "react";
import { FieldControl } from "../components/fields";
import { ErrorSummary, Field, type FieldErrors, FormSection } from "../components/form";
import { Screen } from "../components/layout";
import { Alert, Button, Input, Spinner, Textarea } from "../components/ui";
import { ApiFailure, api } from "../lib/api";
import { failureMessage, mapFieldErrors } from "../lib/messages";
import { formatDateTime } from "../lib/utils";

type Form = {
  organizationName: string;
  legalName: string;
  publicEmail: string;
  openingEn: string;
  openingNl: string;
  sameAs: string;
  defaultOgMediaId: string | null;
  contactRecipients: string;
  submissionRetentionMonths: string;
};

const lines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);

export function Settings() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: () => api<SettingsView>("GET", "/admin/settings") });
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    const s = q.data;
    if (!s) return;
    setForm({
      organizationName: s.organizationName,
      legalName: s.legalName ?? "",
      publicEmail: s.publicEmail,
      openingEn: s.openingHours.en ?? "",
      openingNl: s.openingHours.nl ?? "",
      sameAs: s.sameAs.join("\n"),
      defaultOgMediaId: s.defaultOgMediaId,
      contactRecipients: (s.contactRecipients ?? []).join("\n"),
      submissionRetentionMonths: String(s.submissionRetentionMonths),
    });
  }, [q.data]);
  const save = useMutation({
    mutationFn: () =>
      api<SettingsView>("PUT", "/admin/settings", {
        body: {
          version: q.data!.version,
          organizationName: form!.organizationName,
          legalName: form!.legalName.trim() || null,
          publicEmail: form!.publicEmail,
          openingHours: { en: form!.openingEn, nl: form!.openingNl },
          sameAs: lines(form!.sameAs),
          defaultOgMediaId: form!.defaultOgMediaId,
          contactRecipients: lines(form!.contactRecipients),
          submissionRetentionMonths: Number(form!.submissionRetentionMonths),
        },
      }),
    onSuccess: (s) => {
      qc.setQueryData(["settings"], s);
      setErrors({});
      setMessage(null);
      setNotice("Settings saved.");
    },
    onError: (e) => {
      // List errors arrive per line ("sameAs.1"); show them on the field.
      const f = e instanceof ApiFailure ? mapFieldErrors(e.fields) : {};
      const merged: FieldErrors = {};
      for (const [k, v] of Object.entries(f)) {
        const base = k.split(".")[0]!;
        const n = k.split(".")[1];
        merged[base] = n !== undefined ? `Line ${Number(n) + 1}: ${v}` : v;
      }
      setErrors(merged);
      setMessage(failureMessage(e));
      setNotice(null);
    },
  });
  if (q.isPending || !form) return q.isError ? <Alert variant="destructive">{failureMessage(q.error)}</Alert> : <Spinner />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: FieldErrors = {};
    if (!form.organizationName.trim()) errs.organizationName = "Enter the organisation name.";
    if (!form.publicEmail.trim()) errs.publicEmail = "Enter the public email address.";
    if (!lines(form.contactRecipients).length) errs.contactRecipients = "Enter at least one address.";
    const months = Number(form.submissionRetentionMonths);
    if (!Number.isInteger(months) || months < 1 || months > 120) errs.submissionRetentionMonths = "Enter a whole number from 1 to 120.";
    setErrors(errs);
    setMessage(null);
    setNotice(null);
    if (!Object.keys(errs).length) save.mutate();
  };
  const labels: Record<string, string> = {
    organizationName: "Organisation name",
    legalName: "Legal name",
    publicEmail: "Public email address",
    openingHours: "Opening hours",
    sameAs: "Social profiles",
    defaultOgMediaId: "Default sharing image",
    contactRecipients: "Contact form recipients",
    submissionRetentionMonths: "Keep submissions for",
  };
  const set = (k: keyof Form) => (v: string) => setForm({ ...form, [k]: v });
  return (
    <Screen title="Settings" description={q.data ? `Last change ${formatDateTime(q.data.updatedAt)}.` : undefined}>
      <ErrorSummary errors={errors} message={message} labels={(k) => labels[k] ?? k} />
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}
      <form onSubmit={submit} noValidate className="space-y-6">
        <FormSection title="Organisation">
          <Field id="f-organizationName" label="Organisation name" error={errors.organizationName}>
            {(a) => <Input {...a} value={form.organizationName} maxLength={160} onChange={(e) => set("organizationName")(e.target.value)} />}
          </Field>
          <Field id="f-legalName" label="Legal name" hint="Optional. Used in structured data." error={errors.legalName}>
            {(a) => <Input {...a} value={form.legalName} maxLength={200} onChange={(e) => set("legalName")(e.target.value)} />}
          </Field>
          <Field id="f-publicEmail" label="Public email address" hint="Shown on the contact page." error={errors.publicEmail}>
            {(a) => <Input {...a} type="email" value={form.publicEmail} maxLength={254} onChange={(e) => set("publicEmail")(e.target.value)} />}
          </Field>
          <Field id="f-openingHours" label="Opening hours, English" error={errors.openingHours}>
            {(a) => <Input {...a} value={form.openingEn} maxLength={200} onChange={(e) => set("openingEn")(e.target.value)} />}
          </Field>
          <Field id="f-openingNl" label="Opening hours, Dutch">
            {(a) => <Input {...a} lang="nl" value={form.openingNl} maxLength={200} onChange={(e) => set("openingNl")(e.target.value)} />}
          </Field>
          <Field id="f-sameAs" label="Social profiles" hint="One https:// address per line." error={errors.sameAs}>
            {(a) => <Textarea {...a} value={form.sameAs} rows={4} onChange={(e) => set("sameAs")(e.target.value)} />}
          </Field>
          <FieldControl def={{ name: "defaultOgMediaId", label: "Default sharing image", kind: "media", nullable: true, hint: "Used when a page has no sharing image of its own." }} keyPath="defaultOgMediaId" value={form.defaultOgMediaId} onChange={(v) => setForm({ ...form, defaultOgMediaId: v as string | null })} error={errors.defaultOgMediaId} />
        </FormSection>
        <FormSection title="Contact form">
          <Field id="f-contactRecipients" label="Contact form recipients" hint="Who gets an email for each new submission. One address per line, up to 10." error={errors.contactRecipients}>
            {(a) => <Textarea {...a} value={form.contactRecipients} rows={3} onChange={(e) => set("contactRecipients")(e.target.value)} />}
          </Field>
          <Field id="f-submissionRetentionMonths" label="Keep submissions for (months)" hint="Older submissions are deleted automatically." error={errors.submissionRetentionMonths}>
            {(a) => <Input {...a} type="number" inputMode="numeric" min={1} max={120} className="w-32" value={form.submissionRetentionMonths} onChange={(e) => set("submissionRetentionMonths")(e.target.value)} />}
          </Field>
        </FormSection>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving..." : "Save settings"}
        </Button>
      </form>
    </Screen>
  );
}
