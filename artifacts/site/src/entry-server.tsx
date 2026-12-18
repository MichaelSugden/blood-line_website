import { HTML_LANG } from "@workspace/i18n";
import { renderToString } from "react-dom/server";
import { Router } from "wouter";
import { App } from "./App";
import { buildHead } from "./head";
import { resolvePage, type PageData } from "./routes";

export type RenderResult = {
  status: number;
  lang: string;
  head: string;
  html: string;
  data: PageData;
};

export async function render(url: string): Promise<RenderResult> {
  const { pathname, search } = new URL(url, "http://localhost");
  const page = resolvePage(pathname);
  const html = renderToString(
    <Router ssrPath={pathname} ssrSearch={search.slice(1)}>
      <App page={page} />
    </Router>,
  );
  return { status: page.status, lang: HTML_LANG[page.locale], head: buildHead(page), html, data: page };
}
