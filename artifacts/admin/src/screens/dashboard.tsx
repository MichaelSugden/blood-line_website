import type { ContentTypeName, Dashboard as DashboardData } from "@workspace/api-zod";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Screen } from "../components/layout";
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle, Spinner, Table, Td, Th } from "../components/ui";
import { api } from "../lib/api";
import { failureMessage } from "../lib/messages";
import { formatDateTime } from "../lib/utils";
import { LOCALE_NAMES, TYPE_LABELS } from "./content-config";

const ISSUE_KIND: Record<string, string> = {
  confirm: "Value still to confirm",
  "cover-missing": "Cover image missing",
  "alt-missing": "Alt text missing",
};

export function Dashboard() {
  const q = useQuery({ queryKey: ["dashboard"], queryFn: () => api<DashboardData>("GET", "/admin/dashboard") });
  return (
    <Screen title="Dashboard">
      {q.isPending ? <Spinner /> : null}
      {q.isError ? <Alert variant="destructive">{failureMessage(q.error)}</Alert> : null}
      {q.data ? (
        <>
          <section aria-labelledby="counts-title" className="space-y-3">
            <h2 id="counts-title" className="text-lg font-semibold">
              Content
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {(Object.keys(TYPE_LABELS) as ContentTypeName[]).map((t) => {
                const c = q.data.counts[t];
                return (
                  <li key={t}>
                    <Card>
                      <CardHeader className="pb-2">
                        <CardTitle as="h3" className="text-base">
                          <Link href={`/content/${t}`}>{TYPE_LABELS[t].plural}</Link>
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="text-sm text-muted-foreground">
                        {c.published} published, {c.draft} draft, {c.archived} archived
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
              <li>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle as="h3" className="text-base">
                      <Link href="/media">Media library</Link>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-muted-foreground">
                    {q.data.media.total} files, {q.data.media.missingAlt} without alt text in both languages
                  </CardContent>
                </Card>
              </li>
            </ul>
          </section>

          {q.data.submissions ? (
            <section aria-labelledby="subs-title" className="space-y-3">
              <h2 id="subs-title" className="text-lg font-semibold">
                Contact form
              </h2>
              <p className="text-sm">
                <Link href="/submissions">{q.data.submissions.new} new submissions</Link>.{" "}
                {q.data.submissions.failed ? (
                  <Badge variant="destructive">{q.data.submissions.failed} notification emails failed</Badge>
                ) : (
                  "No failed notification emails."
                )}
              </p>
              {q.data.submissions.recentFailed.length ? (
                <Table caption="Failed notification emails">
                  <thead>
                    <tr>
                      <Th>Received</Th>
                      <Th>From</Th>
                      <Th>Attempts</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {q.data.submissions.recentFailed.map((s) => (
                      <tr key={s.id}>
                        <Td>
                          <Link href={`/submissions/${s.id}`}>{formatDateTime(s.createdAt)}</Link>
                        </Td>
                        <Td>{s.name}</Td>
                        <Td>{s.emailAttempts}</Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : null}
            </section>
          ) : null}

          <section aria-labelledby="launch-title" className="space-y-3">
            <h2 id="launch-title" className="text-lg font-semibold">
              Launch issues
            </h2>
            <p className="text-sm text-muted-foreground">Published content that still needs attention before launch.</p>
            {q.data.launchIssues.length ? (
              <Table caption="Launch issues">
                <thead>
                  <tr>
                    <Th>Issue</Th>
                    <Th>Where</Th>
                    <Th>Language</Th>
                    <Th>Detail</Th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.launchIssues.map((i, n) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: issues have no id
                    <tr key={n}>
                      <Td>{ISSUE_KIND[i.kind] ?? i.kind}</Td>
                      <Td>{i.where}</Td>
                      <Td>{LOCALE_NAMES[i.locale]}</Td>
                      <Td className="break-all">{i.detail}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <p className="text-sm">No launch issues.</p>
            )}
          </section>
        </>
      ) : null}
    </Screen>
  );
}
