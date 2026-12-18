import type { AdminLocale, FixedPageView, PageTranslationView } from "@workspace/api-zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import { FieldControl, TITLE_PAGE_MAX } from "../components/fields";
import { ErrorSummary, type FieldErrors, FormSection } from "../components/form";
import { Screen } from "../components/layout";
import { Alert, Badge, Button, Spinner, Table, Tabs, Td, Th } from "../components/ui";
import { ApiFailure, api } from "../lib/api";
import { isAdmin, useMe } from "../lib/auth";
import { failureMessage, mapFieldErrors } from "../lib/messages";
import { graphemes, plain } from "../lib/utils";
import { LOCALE_NAMES } from "./content-config";

export const PAGE_NAMES: Record<string, string> = {
  home: "Home",
  services: "Services overview",
  about: "About us",
  team: "Meet the team",
  case_studies: "Case studies overview",
  blog: "Blog overview",
  contact: "Contact",
  thank_you: "Thank you",
  privacy: "Privacy policy",
  terms: "Terms of service",
  not_found: "Page not found",
  blog_empty: "Blog with no posts",
};
const LEGAL = new Set(["privacy", "terms"]);
const LOCALES: AdminLocale[] = ["en", "nl"];
type Tr = Omit<PageTranslationView, "updatedAt">;

export function PagesList() {
  const q = useQuery({ queryKey: ["pages"], queryFn: () => api<{ items: FixedPageView[] }>("GET", "/admin/pages") });
  return (
    <Screen title="Pages and SEO" description="SEO titles and descriptions of the fixed pages. Service, case study and blog post SEO is on each item.">
      {q.isPending ? <Spinner /> : null}
      {q.isError ? <Alert variant="destructive">{failureMessage(q.error)}</Alert> : null}
      {q.data ? (
        <Table caption="Fixed pages">
          <thead>
            <tr>
              <Th>Page</Th>
              {LOCALES.map((l) => (
                <Th key={l}>SEO title, {LOCALE_NAMES[l]}</Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {q.data.items.map((p) => (
              <tr key={p.pageKey}>
                <Td>
                  <Link href={`/pages/${p.pageKey}`} className="font-medium">
                    {PAGE_NAMES[p.pageKey] ?? p.pageKey}
                  </Link>
                </Td>
                {LOCALES.map((l) => {
                  const t = p.translations[l];
                  const n = t ? graphemes(plain(t.metaTitle)) : 0;
                  return (
                    <Td key={l}>
                      {t?.metaTitle ? t.metaTitle : <Badge variant="destructive">Missing</Badge>}{" "}
                      {n > TITLE_PAGE_MAX ? <Badge variant="destructive">Too long</Badge> : null}
                    </Td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}
    </Screen>
  );
}

export function PageEdit({ pageKey }: { pageKey: string }) {
  const me = useMe();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pages"], queryFn: () => api<{ items: FixedPageView[] }>("GET", "/admin/pages") });
  const page = q.data?.items.find((p) => p.pageKey === pageKey);
  const [draft, setDraft] = useState<Record<AdminLocale, Tr> | null>(null);
  const [tab, setTab] = useState<AdminLocale>("en");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const legal = LEGAL.has(pageKey);
  const canEditBody = legal && isAdmin(me);
  useEffect(() => {
    if (!page) return;
    const pick = (l: AdminLocale): Tr => {
      const t = page.translations[l];
      return { metaTitle: t?.metaTitle ?? "", metaDescription: t?.metaDescription ?? "", ogMediaId: t?.ogMediaId ?? null, noindex: t?.noindex ?? false, ...(legal ? { body: t?.body ?? { type: "doc", content: [] } } : {}) };
    };
    setDraft({ en: pick("en"), nl: pick("nl") });
  }, [page, legal]);
  const save = useMutation({
    mutationFn: () => api<FixedPageView>("PUT", `/admin/pages/${pageKey}`, { body: { version: page!.version, translations: draft } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pages"] });
      setErrors({});
      setMessage(null);
      setNotice("Saved.");
    },
    onError: (e) => {
      setErrors(e instanceof ApiFailure ? mapFieldErrors(e.fields) : {});
      setMessage(failureMessage(e));
      setNotice(null);
    },
  });
  if (q.isPending) return <Spinner />;
  if (q.isError) return <Alert variant="destructive">{failureMessage(q.error)}</Alert>;
  if (!page || !draft) return <Alert variant="destructive">This page does not exist.</Alert>;
  const setTr = (l: AdminLocale, k: keyof Tr, v: unknown) => setDraft({ ...draft, [l]: { ...draft[l], [k]: v } });
  const name = PAGE_NAMES[pageKey] ?? pageKey;
  const label = (k: string) => {
    const [l, f] = k.split(".");
    const fl = f === "metaTitle" ? "SEO title" : f === "metaDescription" ? "SEO description" : f === "body" ? "Text" : f ?? "";
    return `${LOCALE_NAMES[l as AdminLocale] ?? l}, ${fl}`;
  };
  return (
    <Screen title={name} back={{ href: "/pages", label: "Back to pages" }} description={legal && !canEditBody ? "Only an Admin can change the text of this page." : undefined}>
      <ErrorSummary errors={errors} message={message} labels={label} reveal={(k) => setTab(k.slice(0, 2) as AdminLocale)} />
      {notice ? (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      ) : null}
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          setNotice(null);
          save.mutate();
        }}
      >
        <Tabs label="Language" active={tab} onChange={setTab} tabs={LOCALES.map((l) => ({ key: l, label: LOCALE_NAMES[l] }))}>
          <FormSection title={`${LOCALE_NAMES[tab]} SEO`}>
            <FieldControl def={{ name: "metaTitle", label: "SEO title", kind: "metaTitle", hint: 'The page part only; the site adds " | Bloodline".' }} keyPath={`${tab}.metaTitle`} value={draft[tab].metaTitle} lang={tab} onChange={(v) => setTr(tab, "metaTitle", v)} error={errors[`${tab}.metaTitle`]} />
            <FieldControl def={{ name: "metaDescription", label: "SEO description", kind: "metaDescription" }} keyPath={`${tab}.metaDescription`} value={draft[tab].metaDescription} lang={tab} onChange={(v) => setTr(tab, "metaDescription", v)} error={errors[`${tab}.metaDescription`]} />
            <FieldControl def={{ name: "ogMediaId", label: "Social sharing image", kind: "media", nullable: true }} keyPath={`${tab}.ogMediaId`} value={draft[tab].ogMediaId} onChange={(v) => setTr(tab, "ogMediaId", v)} error={errors[`${tab}.ogMediaId`]} />
            <FieldControl def={{ name: "noindex", label: "Hide from search engines (noindex)", kind: "boolean" }} keyPath={`${tab}.noindex`} value={draft[tab].noindex} onChange={(v) => setTr(tab, "noindex", v)} error={errors[`${tab}.noindex`]} />
          </FormSection>
          {legal ? (
            <FormSection title={`${LOCALE_NAMES[tab]} text`} description={canEditBody ? undefined : "Read only. Only an Admin can change it."}>
              <FieldControl key={`body-${tab}`} def={{ name: "body", label: "Text", kind: "rich" }} keyPath={`${tab}.body`} value={draft[tab].body} disabled={!canEditBody} onChange={(v) => setTr(tab, "body", v)} error={errors[`${tab}.body`]} />
            </FormSection>
          ) : null}
        </Tabs>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Saving..." : "Save"}
        </Button>
      </form>
    </Screen>
  );
}
