import type { AdminLocale, ContentRecord, ContentTypeName } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { FieldControl } from "../components/fields";
import { ErrorSummary, type FieldErrors, FormSection } from "../components/form";
import { Screen } from "../components/layout";
import { Alert, Badge, Button, Dialog, Spinner, Tabs } from "../components/ui";
import { ApiFailure, api } from "../lib/api";
import { isAdmin, useMe } from "../lib/auth";
import { failureMessage, mapFieldErrors } from "../lib/messages";
import { formatDateTime } from "../lib/utils";
import { emptyRecord, emptyTranslation, FIELDS, hasTranslations, LOCALE_NAMES, missingFields, perLocale, publicPath, TYPE_LABELS } from "./content-config";
import { StatusBadge } from "./content-list";

type Draft = Record<string, unknown> & { translations?: Partial<Record<AdminLocale, Record<string, unknown>>> };
const LOCALES: AdminLocale[] = ["en", "nl"];
const SERVER_FIELDS = ["id", "status", "sortOrder", "createdAt", "updatedAt", "createdBy", "updatedBy", "version", "createdRedirects"];

// The editable part of a record, for comparing with the saved one.
function editable(rec: ContentRecord | Draft): Draft {
  const out: Draft = {};
  for (const [k, v] of Object.entries(rec)) if (!SERVER_FIELDS.includes(k)) out[k] = v;
  if (rec.translations) {
    out.translations = {};
    for (const [l, tr] of Object.entries(rec.translations)) {
      if (!tr) continue;
      const { isPublished: _p, ...rest } = tr as Record<string, unknown>;
      out.translations[l as AdminLocale] = rest;
    }
  }
  return out;
}

// Heading for a saved record: its name, or its English title.
function recordTitle(type: ContentTypeName, rec: Draft): string {
  const en = rec.translations?.en ?? rec.translations?.nl ?? {};
  const pick = (...v: unknown[]) => v.find((x) => typeof x === "string" && x.trim()) as string | undefined;
  if (type === "team-members") return [rec.firstName, rec.lastName].filter(Boolean).join(" ") || "Untitled";
  return pick(rec.name, en.title, en.name, en.city, rec.clientName) ?? "Untitled";
}

function errorLabel(type: ContentTypeName, key: string): string {
  const parts = key.split(".");
  if (parts[0] === "translations" && parts[1]) return LOCALE_NAMES[parts[1] as AdminLocale] ?? key;
  if (parts[0] === "en" || parts[0] === "nl") {
    const locale = LOCALE_NAMES[parts[0]];
    if (parts.length === 1) return locale;
    const f = FIELDS[type].tr.find((x) => x.name === parts[1]);
    return `${locale}, ${f?.label ?? parts[1]}`;
  }
  return FIELDS[type].parent.find((x) => x.name === parts[0])?.label ?? key;
}

export function ContentEdit({ type, id }: { type: ContentTypeName; id: string | null }) {
  const me = useMe();
  const admin = isAdmin(me);
  const labels = TYPE_LABELS[type];
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const recordKey = ["content", type, "record", id];
  const rec = useQuery({ queryKey: recordKey, queryFn: () => api<ContentRecord>("GET", `/admin/${type}/${id}`), enabled: Boolean(id) });
  const [draft, setDraft] = useState<Draft | null>(id ? null : emptyRecord(type));
  const [tab, setTab] = useState<AdminLocale>("en");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [conflict, setConflict] = useState<ContentRecord | null>(null);
  const [confirm, setConfirm] = useState<"archive" | "delete" | null>(null);

  useEffect(() => {
    if (rec.data) setDraft(editable(rec.data));
  }, [rec.data]);

  const saved = useMemo(() => (rec.data ? JSON.stringify(editable(rec.data)) : JSON.stringify(emptyRecord(type))), [rec.data, type]);
  const dirty = draft !== null && JSON.stringify(draft) !== saved;

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const fail = (e: unknown) => {
    if (e instanceof ApiFailure && e.code === "version_conflict") {
      setConflict((e.body?.current as ContentRecord) ?? null);
      setErrors({});
      setMessage(failureMessage(e));
      return;
    }
    setErrors(e instanceof ApiFailure ? mapFieldErrors(e.fields) : {});
    setMessage(failureMessage(e));
    setNotice(null);
  };
  const done = (r: ContentRecord, text: string) => {
    qc.setQueryData(recordKey, r);
    qc.invalidateQueries({ queryKey: ["content", type, "list"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
    setErrors({});
    setMessage(null);
    setConflict(null);
    const redirects = r.createdRedirects?.map((x) => `${x.fromPath} now redirects to ${x.toPath}.`).join(" ");
    setNotice(redirects ? `${text} ${redirects}` : text);
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!id) return api<ContentRecord>("POST", `/admin/${type}`, { body: draft });
      return api<ContentRecord>("PUT", `/admin/${type}/${id}`, { body: { ...draft, version: rec.data!.version } });
    },
    onSuccess: (r) => {
      if (!id) {
        qc.setQueryData(["content", type, "record", r.id], r);
        qc.invalidateQueries({ queryKey: ["content", type, "list"] });
        navigate(`/content/${type}/${r.id}`, { replace: true });
        return;
      }
      done(r, "Saved.");
    },
    onError: fail,
  });
  const action = useMutation({
    mutationFn: ({ verb, locales }: { verb: "publish" | "unpublish" | "archive"; locales?: AdminLocale[] }) =>
      api<ContentRecord>("POST", `/admin/${type}/${id}/${verb}`, { body: { version: rec.data!.version, ...(locales ? { locales } : {}) } }),
    onSuccess: (r, { verb }) => done(r, verb === "publish" ? "Published." : verb === "unpublish" ? "Unpublished. It is a draft now." : "Archived."),
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api("DELETE", `/admin/${type}/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["content", type] });
      navigate(`/content/${type}`);
    },
    onError: (e) => {
      setConfirm(null);
      fail(e);
    },
  });

  if (id && rec.isPending) return <Spinner />;
  if (id && rec.isError) return <Alert variant="destructive">{failureMessage(rec.error)}</Alert>;
  if (!draft) return <Spinner />;

  const record = rec.data;
  const translations = draft.translations ?? {};
  const set = (key: string, v: unknown) => setDraft((d) => ({ ...d!, [key]: v }));
  const setTr = (l: AdminLocale, key: string, v: unknown) => setDraft((d) => ({ ...d!, translations: { ...d!.translations, [l]: { ...d!.translations?.[l], [key]: v } } }));
  const busy = save.isPending || action.isPending || remove.isPending;
  const title = record ? recordTitle(type, editable(record)) : `New ${labels.singular.toLowerCase()}`;
  const missing = Object.fromEntries(LOCALES.map((l) => [l, translations[l] ? missingFields(type, translations[l]) : null])) as Record<AdminLocale, string[] | null>;
  const published = (l: AdminLocale) => Boolean(record?.translations?.[l]?.isPublished);

  const trSection = (l: AdminLocale) => {
    const tr = translations[l];
    if (!tr) {
      return (
        <div className="space-y-3 rounded-xl border p-5">
          <p className="text-sm">There is no {LOCALE_NAMES[l]} version yet.</p>
          <Button variant="outline" onClick={() => setDraft((d) => ({ ...d!, translations: { ...d!.translations, [l]: emptyTranslation(type) } }))}>
            Add {LOCALE_NAMES[l]}
          </Button>
        </div>
      );
    }
    return (
      <FormSection title={`${LOCALE_NAMES[l]} text`} description={missing[l]?.length ? `Still needed to publish: ${missing[l]!.map((k) => FIELDS[type].tr.find((f) => f.name === k)?.label ?? k).join(", ")}.` : "Everything needed to publish is filled in."}>
        {FIELDS[type].tr.map((f) => (
          <FieldControl key={`${l}-${f.name}`} def={f} keyPath={`${l}.${f.name}`} value={tr[f.name]} lang={l} onChange={(v) => setTr(l, f.name, v)} error={errors[`${l}.${f.name}`]} />
        ))}
        {perLocale(type) && !published(l) ? (
          <Button
            variant="ghost"
            onClick={() =>
              setDraft((d) => {
                const { [l]: _gone, ...rest } = d!.translations ?? {};
                return { ...d!, translations: rest };
              })
            }
          >
            Remove the {LOCALE_NAMES[l]} version
          </Button>
        ) : null}
      </FormSection>
    );
  };

  const previewLinks = id
    ? LOCALES.map((l) => ({ l, path: record?.translations?.[l] || !hasTranslations(type) ? publicPath(type, l, record?.translations?.[l]) : null })).filter((x) => x.path)
    : [];

  return (
    <Screen
      title={title}
      back={{ href: `/content/${type}`, label: `Back to ${labels.plural.toLowerCase()}` }}
      description={
        record ? (
          <span className="flex flex-wrap items-center gap-2">
            {labels.singular}. <StatusBadge status={record.status} /> Last change {formatDateTime(record.updatedAt)}.
          </span>
        ) : (
          `${labels.singular}. Not saved yet.`
        )
      }
    >
      <ErrorSummary errors={errors} message={message} labels={(k) => errorLabel(type, k)} reveal={(k) => (k.startsWith("en") || k.startsWith("nl") ? setTab(k.slice(0, 2) as AdminLocale) : k.startsWith("translations.") ? setTab(k.slice(13, 15) as AdminLocale) : undefined)} />
      {conflict ? (
        <Alert variant="warning" className="space-y-2">
          <p>Your changes were not saved. Loading the latest version replaces your changes on this screen.</p>
          <Button
            variant="outline"
            onClick={() => {
              qc.setQueryData(recordKey, conflict);
              setConflict(null);
              setMessage(null);
            }}
          >
            Load the latest version
          </Button>
        </Alert>
      ) : null}
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/40 p-3">
        <Button onClick={() => save.mutate()} disabled={busy || (Boolean(id) && !dirty)}>
          {save.isPending ? "Saving..." : id ? "Save changes" : "Create draft"}
        </Button>
        {record ? (
          <>
            {perLocale(type) ? (
              LOCALES.filter((l) => record.translations?.[l]).map((l) =>
                published(l) ? (
                  <Button key={l} variant="outline" disabled={busy || dirty} onClick={() => action.mutate({ verb: "unpublish", locales: [l] })}>
                    Unpublish {LOCALE_NAMES[l]}
                  </Button>
                ) : (
                  <Button key={l} variant="secondary" disabled={busy || dirty} onClick={() => action.mutate({ verb: "publish", locales: [l] })}>
                    Publish {LOCALE_NAMES[l]}
                  </Button>
                ),
              )
            ) : (
              <>
                {record.status !== "published" ? (
                  <Button variant="secondary" disabled={busy || dirty} onClick={() => action.mutate({ verb: "publish" })}>
                    Publish
                  </Button>
                ) : (
                  <Button variant="outline" disabled={busy || dirty} onClick={() => action.mutate({ verb: "unpublish" })}>
                    Unpublish
                  </Button>
                )}
              </>
            )}
            {record.status !== "archived" ? (
              <Button variant="outline" disabled={busy || dirty} onClick={() => setConfirm("archive")}>
                Archive
              </Button>
            ) : null}
            {admin ? (
              <Button variant="destructive" disabled={busy} onClick={() => setConfirm("delete")}>
                Delete
              </Button>
            ) : null}
          </>
        ) : null}
        {dirty ? (
          <Badge variant="warning" className="ml-auto">
            Unsaved changes
          </Badge>
        ) : null}
      </div>
      {dirty && record ? <p className="text-sm text-muted-foreground">Save your changes before you publish, unpublish or archive.</p> : null}
      {previewLinks.length ? (
        <p className="flex flex-wrap gap-4 text-sm">
          {previewLinks.map(({ l, path }) => (
            <a key={l} href={`${path}?preview=1`} target="_blank" rel="noopener">
              Preview {LOCALE_NAMES[l]} (opens in a new tab)
            </a>
          ))}
        </p>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
        noValidate
        className="space-y-6"
      >
        <FormSection title="Shared fields" description="These apply to both languages.">
          {FIELDS[type].parent.map((f) => (
            <FieldControl key={f.name} def={f} keyPath={f.name} value={draft[f.name]} onChange={(v) => set(f.name, v)} error={errors[f.name]} disabled={f.adminOnly && !admin} />
          ))}
        </FormSection>
        {hasTranslations(type) ? (
          <Tabs
            label="Language"
            active={tab}
            onChange={setTab}
            tabs={LOCALES.map((l) => ({
              key: l,
              label: (
                <>
                  {LOCALE_NAMES[l]}
                  {missing[l] === null ? (
                    <Badge variant="destructive">Missing</Badge>
                  ) : missing[l]!.length ? (
                    <Badge variant="warning">{missing[l]!.length} to fill in</Badge>
                  ) : published(l) ? (
                    <Badge variant="success">Live</Badge>
                  ) : null}
                </>
              ),
            }))}
          >
            {trSection(tab)}
          </Tabs>
        ) : null}
        <button type="submit" hidden tabIndex={-1} aria-hidden="true" />
      </form>

      <Dialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm === "delete" ? `Delete this ${labels.singular.toLowerCase()}?` : `Archive this ${labels.singular.toLowerCase()}?`}
        description={confirm === "delete" ? "This cannot be undone. Items that still use it block the delete." : "It goes offline in every language. You can publish it again later."}
      >
        <div className="flex gap-2">
          <Button
            variant={confirm === "delete" ? "destructive" : "default"}
            disabled={busy}
            onClick={() => {
              if (confirm === "delete") remove.mutate();
              else {
                action.mutate({ verb: "archive" });
                setConfirm(null);
              }
            }}
          >
            {confirm === "delete" ? "Delete" : "Archive"}
          </Button>
          <Button variant="outline" onClick={() => setConfirm(null)}>
            Cancel
          </Button>
        </div>
      </Dialog>
      <p className="text-sm">
        <Link href={`/content/${type}`}>Back to {labels.plural.toLowerCase()}</Link>
      </p>
    </Screen>
  );
}
