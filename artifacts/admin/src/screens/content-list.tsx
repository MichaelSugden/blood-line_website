import type { ContentListItem, ContentStatus, ContentTypeName, Paged } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { Link } from "wouter";
import { Screen } from "../components/layout";
import { Alert, Badge, Button, buttonVariants, Input, Label, Select, Spinner, Table, Td, Th } from "../components/ui";
import { api, qs } from "../lib/api";
import { failureMessage } from "../lib/messages";
import { formatDateTime } from "../lib/utils";
import { hasTranslations, LOCALE_NAMES, TYPE_LABELS } from "./content-config";

export function StatusBadge({ status }: { status: ContentStatus }) {
  if (status === "published") return <Badge variant="success">Published</Badge>;
  if (status === "archived") return <Badge variant="secondary">Archived</Badge>;
  return <Badge variant="warning">Draft</Badge>;
}

export const itemTitle = (i: Pick<ContentListItem, "title" | "translations">) => i.title || i.translations.en?.title || i.translations.nl?.title || "Untitled";

// Language state per row: published, added but not published, or missing.
function LanguageCell({ item }: { item: ContentListItem }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {(["en", "nl"] as const).map((l) => {
        const t = item.translations[l];
        const label = LOCALE_NAMES[l];
        if (!t) return <li key={l}><Badge variant="destructive">{label} missing</Badge></li>;
        if (t.isPublished) return <li key={l}><Badge variant="success">{label} live</Badge></li>;
        return <li key={l}><Badge variant="outline">{label} not live</Badge></li>;
      })}
    </ul>
  );
}

// List of one content type: search, status filter, and ordering with Move up and Move down buttons (no dragging).
export function ContentList({ type }: { type: ContentTypeName }) {
  const labels = TYPE_LABELS[type];
  const qc = useQueryClient();
  const searchId = useId();
  const statusId = useId();
  const labelFilterId = useId();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [labelId, setLabelId] = useState("");
  const [announce, setAnnounce] = useState("");
  const orderable = type !== "posts";
  const key = ["content", type, "list", { q, status, labelId }];
  const list = useQuery({
    queryKey: key,
    queryFn: () => api<Paged<ContentListItem>>("GET", `/admin/${type}${qs({ q, status, labelId: type === "team-members" ? labelId : undefined, pageSize: 100 })}`),
  });
  const labelList = useQuery({
    queryKey: ["content", "labels", "list", "all"],
    queryFn: () => api<Paged<ContentListItem>>("GET", `/admin/labels${qs({ pageSize: 100 })}`),
    enabled: type === "team-members",
  });
  // Ordering needs the whole set: no search, status or label filter.
  const canOrder = orderable && !q && !status && !labelId;
  const [order, setOrder] = useState<ContentListItem[]>([]);
  useEffect(() => setOrder(list.data?.items ?? []), [list.data]);
  const saveOrder = useMutation({
    // One order change at a time, in the order they were made.
    scope: { id: `order-${type}` },
    mutationFn: (ids: string[]) => api("PUT", `/admin/${type}/order`, { body: { ids } }),
    // The list on screen is already in the new order; records reload when opened (their versions moved).
    onSuccess: () => qc.invalidateQueries({ queryKey: ["content", type, "record"] }),
    onError: () => qc.invalidateQueries({ queryKey: ["content", type] }),
  });
  const move = (i: number, by: -1 | 1) => {
    const j = i + by;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setOrder(next);
    setAnnounce(`${itemTitle(next[j]!)} moved to position ${j + 1} of ${next.length}.`);
    saveOrder.mutate(next.map((x) => x.id));
    // Keep focus on the same control of the moved row (the other one when it reached the top or bottom).
    const id = next[j]!.id;
    const [same, other] = by < 0 ? ["up", "down"] : ["down", "up"];
    requestAnimationFrame(() => (document.getElementById(`move-${same}-${id}`) ?? document.getElementById(`move-${other}-${id}`))?.focus());
  };

  return (
    <Screen
      title={labels.plural}
      actions={
        <Link href={`/content/${type}/new`} className={buttonVariants()}>
          New {labels.singular.toLowerCase()}
        </Link>
      }
    >
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label htmlFor={searchId}>Search</Label>
          <Input id={searchId} type="search" value={q} onChange={(e) => setQ(e.target.value)} className="w-64" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={statusId}>Status</Label>
          <Select id={statusId} value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
            <option value="">All</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </Select>
        </div>
        {type === "team-members" ? (
          <div className="space-y-1.5">
            <Label htmlFor={labelFilterId}>Label</Label>
            <Select id={labelFilterId} value={labelId} onChange={(e) => setLabelId(e.target.value)} className="w-56">
              <option value="">All labels</option>
              {labelList.data?.items.map((l) => (
                <option key={l.id} value={l.id}>
                  {itemTitle(l)}
                </option>
              ))}
            </Select>
          </div>
        ) : null}
      </div>
      {orderable ? (
        <p className="text-sm text-muted-foreground">
          {canOrder ? "Order on the site: use Move up and Move down. The order is saved at once." : "Clear the search and filters to change the order."}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Blog posts are listed by publication date, newest first.</p>
      )}
      <p role="status" aria-live="polite" className="sr-only">
        {announce}
      </p>
      {saveOrder.isError ? <Alert variant="destructive">{failureMessage(saveOrder.error)} The order was reloaded.</Alert> : null}
      {list.isPending ? <Spinner /> : null}
      {list.isError ? <Alert variant="destructive">{failureMessage(list.error)}</Alert> : null}
      {list.data ? (
        <Table caption={labels.plural}>
          <thead>
            <tr>
              {canOrder ? <Th className="w-16">Position</Th> : null}
              <Th>Title</Th>
              <Th>Status</Th>
              {hasTranslations(type) ? <Th>Languages</Th> : null}
              <Th>Last change</Th>
              {canOrder ? <Th>Order</Th> : null}
            </tr>
          </thead>
          <tbody>
            {order.map((item, i) => (
              <tr key={item.id}>
                {canOrder ? <Td className="tabular-nums">{i + 1}</Td> : null}
                <Td>
                  <Link href={`/content/${type}/${item.id}`} className="font-medium">
                    {itemTitle(item)}
                  </Link>
                </Td>
                <Td>
                  <StatusBadge status={item.status} />
                </Td>
                {hasTranslations(type) ? (
                  <Td>
                    <LanguageCell item={item} />
                  </Td>
                ) : null}
                <Td className="whitespace-nowrap text-muted-foreground">
                  {formatDateTime(item.updatedAt)}
                  {item.updatedBy ? ` by ${item.updatedBy.name}` : ""}
                </Td>
                {canOrder ? (
                  <Td>
                    <div className="flex gap-1">
                      {i > 0 ? (
                        <Button id={`move-up-${item.id}`} variant="outline" size="sm" onClick={() => move(i, -1)} aria-label={`Move up: ${itemTitle(item)}`}>
                          Move up
                        </Button>
                      ) : null}
                      {i < order.length - 1 ? (
                        <Button id={`move-down-${item.id}`} variant="outline" size="sm" onClick={() => move(i, 1)} aria-label={`Move down: ${itemTitle(item)}`}>
                          Move down
                        </Button>
                      ) : null}
                    </div>
                  </Td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}
      {list.data && !list.data.items.length ? <p className="text-sm text-muted-foreground">Nothing found.</p> : null}
    </Screen>
  );
}
