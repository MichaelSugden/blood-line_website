import { t } from "@workspace/i18n";
import { Home } from "./pages/Home";
import { NotFound } from "./pages/NotFound";
import type { PageData } from "./routes";

export function App({ page }: { page: PageData }) {
  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only">
        {t(page.locale, "skipLink")}
      </a>
      {page.routeId === "home" ? <Home locale={page.locale} /> : <NotFound locale={page.locale} />}
    </>
  );
}
