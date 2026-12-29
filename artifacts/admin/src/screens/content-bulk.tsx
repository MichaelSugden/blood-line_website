import type { BulkAnswer, ContentListItem, ContentTypeName } from "@workspace/api-zod";
import { BULK_DATE_FIELDS, BULK_HOME_TYPES } from "@workspace/api-zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "wouter";
import { withDate } from "../components/fields";
import { Field } from "../components/form";
import { Alert, Button, Dialog, Input } from "../components/ui";
import { api } from "../lib/api";
import { isAdmin, useMe } from "../lib/auth";
import { failureMessage, fieldMessage } from "../lib/messages";
import { type BulkVerb, bulkReason, bulkSummary } from "./bulk-text";
import { countOf, itemTitle, TYPE_LABELS } from "./content-config";

type Run = { verb: BulkVerb; items: ContentListItem[]; date?: string };
type Failed = { id: string; title: string; reason: string };
type Result = { summary: string; failed: Failed[] } | { error: string };

const PATHS: Record<BulkVerb, string> = {
  publish: "publish",
  unpublish: "unpublish",
  archive: "archive",
  delete: "delete",
  homeOn: "show-on-home",
  homeOff: "show-on-home",
  date: "confirmed-date",
};

// Today in the site's time zone, as a date field value.
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

function DateForm({ type, items, onSubmit, onCancel }: { type: ContentTypeName; items: ContentListItem[]; onSubmit: (date: string) => void; onCancel: () => void }) {
  const [day, setDay] = useState(today);
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!day) setError(fieldMessage("missing"));
        else if (day > today()) setError("Choose today or an earlier date.");
        else onSubmit(withDate(null, day)!);
      }}
    >
      <Field id="f-bulk-date" label={type === "team-members" ? "Consent recorded on" : "Permission confirmed on"} error={error}>
        {(a) => <Input {...a} type="date" value={day} max={today()} className="w-48" onChange={(e) => setDay(e.target.value)} />}
      </Field>
      <TitleList items={items} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit">Record for {countOf(type, items.length)}</Button>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function TitleList({ items }: { items: ContentListItem[] }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a long list scrolls, so it must take keyboard focus
    <ul tabIndex={0} aria-label="Selected items" className="max-h-60 list-disc space-y-1 overflow-y-auto rounded-md border py-2 pl-8 pr-3 text-sm">
      {items.map((i) => (
        <li key={i.id} className="break-words">
          {itemTitle(i)}
        </li>
      ))}
    </ul>
  );
}

// Actions for the rows chosen in a content list. The server applies the rules of the single actions to each item and
// answers per item; items it refused stay selected.
export function BulkActions({ type, selected, busy, onSelect }: { type: ContentTypeName; selected: ContentListItem[]; busy: boolean; onSelect: (ids: string[]) => void }) {
  const admin = isAdmin(useMe());
  const qc = useQueryClient();
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [dialog, setDialog] = useState<{ kind: "archive" | "delete" | "date"; items: ContentListItem[] } | null>(null);

  // Focus goes to the result, since the button that was pressed can be gone.
  useEffect(() => {
    if (result) box.current?.focus();
  }, [result]);

  const reload = () => Promise.all([qc.invalidateQueries({ queryKey: ["content", type] }), qc.invalidateQueries({ queryKey: ["dashboard"] })]);
  const run = useMutation({
    mutationFn: ({ verb, items, date }: Run) =>
      api<BulkAnswer>("POST", `/admin/${type}/bulk/${PATHS[verb]}`, {
        body: {
          items: items.map(({ id, version }) => ({ id, version })),
          ...(verb === "homeOn" || verb === "homeOff" ? { showOnHome: verb === "homeOn" } : {}),
          ...(date ? { date } : {}),
        },
      }),
    onSuccess: ({ results }, { verb, items }) => {
      const failed = results.flatMap((r) => (r.ok ? [] : [{ id: r.id, title: itemTitle(items.find((i) => i.id === r.id) ?? { translations: {} }), reason: bulkReason(type, r.error) }]));
      setResult({ summary: bulkSummary(type, verb, results.length - failed.length, failed.length), failed });
      onSelect(failed.map((f) => f.id));
      // Pending until the list is fresh, so the next action sends the current versions.
      return reload();
    },
    onError: (e) => {
      setResult({ error: `${failureMessage(e)} Check the list first: some items can be changed already.` });
      return reload();
    },
  });
  const start = (r: Run) => {
    setDialog(null);
    setResult(null);
    run.mutate(r);
  };

  const n = selected.length;
  const off = busy || run.isPending;
  const many = (dialog?.items.length ?? 0) > 1;
  const count = dialog ? countOf(type, dialog.items.length) : "";
  const TEXT = {
    archive: { title: `Archive ${count}?`, text: `${many ? "They go" : "It goes"} offline in every language. You can publish ${many ? "them" : "it"} again later.` },
    delete: { title: `Delete ${count}?`, text: "This cannot be undone. An item that other items still use is not deleted." },
    date:
      type === "team-members"
        ? { title: `Record consent for ${count}?`, text: `This records, with the date below, that ${many ? "each person listed" : "the person listed"} has agreed to be shown on the site. It covers ${count} and replaces a date that is already set. It does not publish anything.` }
        : { title: `Record permission for ${count}?`, text: `This records, with the date below, that ${many ? "each client listed" : "the client listed"} has agreed that the logo is shown on the site. It covers ${count} and replaces a date that is already set. It does not publish anything.` },
  };
  const text = dialog ? TEXT[dialog.kind] : null;

  return (
    <>
      <div role="group" aria-label="Actions for the selected items" className="z-10 space-y-2 rounded-xl border bg-background p-3 md:sticky md:top-2">
        <div className="flex min-h-8 flex-wrap items-center gap-2">
          <p role="status" className={n || run.isPending ? "mr-2 text-sm font-medium tabular-nums" : "text-sm text-muted-foreground"}>
            {run.isPending ? `Working on ${countOf(type, run.variables.items.length)}...` : n ? `${n} selected` : `Select ${TYPE_LABELS[type].plural.toLowerCase()} to change several at once.`}
          </p>
          {n ? (
            <>
              <Button size="sm" disabled={off} onClick={() => start({ verb: "publish", items: selected })}>
                Publish
              </Button>
              <Button size="sm" variant="outline" disabled={off} onClick={() => start({ verb: "unpublish", items: selected })}>
                Move to draft
              </Button>
              <Button size="sm" variant="outline" disabled={off} onClick={() => setDialog({ kind: "archive", items: selected })}>
                Archive
              </Button>
              {BULK_HOME_TYPES.includes(type) ? (
                <>
                  <Button size="sm" variant="outline" disabled={off} onClick={() => start({ verb: "homeOn", items: selected })}>
                    Show on home page
                  </Button>
                  <Button size="sm" variant="outline" disabled={off} onClick={() => start({ verb: "homeOff", items: selected })}>
                    Do not show on home page
                  </Button>
                </>
              ) : null}
              {admin && BULK_DATE_FIELDS[type] ? (
                <Button size="sm" variant="outline" disabled={off} onClick={() => setDialog({ kind: "date", items: selected })}>
                  {type === "team-members" ? "Set consent date" : "Set permission date"}
                </Button>
              ) : null}
              {admin ? (
                <Button size="sm" variant="destructive" disabled={off} onClick={() => setDialog({ kind: "delete", items: selected })}>
                  Delete
                </Button>
              ) : null}
              <Button size="sm" variant="ghost" disabled={off} onClick={() => onSelect([])}>
                Clear selection
              </Button>
            </>
          ) : null}
        </div>
        {n && type === "posts" ? <p className="text-sm text-muted-foreground">Publish makes every language a post has live. To publish one language, open the post.</p> : null}
      </div>

      <p role="status" className="sr-only">
        {result ? ("error" in result ? result.error : result.summary) : ""}
      </p>
      {result ? (
        <Alert id="bulk-result" ref={box} tabIndex={-1} className="md:scroll-mt-32" role="group" aria-labelledby={titleId} variant={"error" in result ? "destructive" : result.failed.length ? "warning" : "success"}>
          <p id={titleId} className="font-semibold">
            {"error" in result ? result.error : result.summary}
          </p>
          {"failed" in result && result.failed.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {result.failed.map((f) => (
                <li key={f.id}>
                  <Link href={`/content/${type}/${f.id}`} className="font-medium text-warning underline">
                    {f.title}
                  </Link>
                  : {f.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      <Dialog open={dialog !== null} onClose={() => setDialog(null)} title={text?.title ?? ""} description={text?.text}>
        {dialog?.kind === "date" ? (
          <DateForm type={type} items={dialog.items} onSubmit={(date) => start({ verb: "date", items: dialog.items, date })} onCancel={() => setDialog(null)} />
        ) : dialog ? (
          <div className="space-y-4">
            <TitleList items={dialog.items} />
            <div className="flex gap-2">
              <Button variant={dialog.kind === "delete" ? "destructive" : "default"} onClick={() => start({ verb: dialog.kind === "delete" ? "delete" : "archive", items: dialog.items })}>
                {dialog.kind === "delete" ? "Delete" : "Archive"}
              </Button>
              <Button variant="outline" onClick={() => setDialog(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </>
  );
}
