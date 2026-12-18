import { HTML_LANG } from "@workspace/i18n";
import { renderToString } from "react-dom/server";
import { Router } from "wouter";
import { App } from "./App";
import { type PageData, requestUrl } from "./routes";
import { buildHead, robotsValue } from "./server/head";
import { loadPage, type RenderContext } from "./server/load";
import { toWire } from "./wire";

export type { RenderContext, SiteEnv } from "./server/load";

export type RenderResult = {
  status: number;
  lang: string;
  head: string;
  html: string;
  data: PageData;
  // Marks placeholder values on review hosts (ruling R6).
  review: boolean;
  robots: string;
};

export async function render(url: string, rc: RenderContext): Promise<RenderResult> {
  const { pathname, search } = requestUrl(url);
  const { status, data, head } = await loadPage(url, rc);
  // Visitor input is sent back as typed, never wire encoded.
  const wire = data.template === "contact" ? { ...toWire(data), form: data.form } : toWire(data);
  const html = renderToString(
    <Router ssrPath={pathname} ssrSearch={search.slice(1)}>
      <App page={wire} />
    </Router>,
  );
  return {
    status,
    lang: HTML_LANG[data.locale],
    head: buildHead(rc.env, data, head, status, rc.lead),
    html,
    data: wire,
    review: !rc.env.indexable,
    robots: robotsValue(rc.env, head, status),
  };
}
