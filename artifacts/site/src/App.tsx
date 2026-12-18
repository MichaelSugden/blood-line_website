import { t } from "@workspace/i18n";
import { useState } from "react";
import { ClosingCta, Footer, Header } from "./components/chrome";
import { CookieBanner } from "./components/consent";
import { Copy } from "./components/text";
import { About } from "./pages/About";
import { BlogIndex, Post } from "./pages/Blog";
import { CaseStudy, CaseStudyIndex } from "./pages/CaseStudies";
import { Contact } from "./pages/Contact";
import { Home } from "./pages/Home";
import { ServicePage, ServicesOverview } from "./pages/Services";
import { DutchPlaceholder, Legal, NotFound, ThankYou } from "./pages/Simple";
import { Team } from "./pages/Team";
import type { PageData } from "./routes";

function Body({ page }: { page: PageData }) {
  const g = page.global;
  if (!g) return <DutchPlaceholder locale={page.locale} notFound={page.template === "notFound"} />;
  const crumbs = page.crumbs;
  switch (page.template) {
    case "home":
      return <Home d={page.data} regionText={page.regionText} />;
    case "services":
      return <ServicesOverview g={g} crumbs={crumbs} d={page.data} cases={page.cases} />;
    case "service":
      return <ServicePage g={g} crumbs={crumbs} d={page.data} />;
    case "about":
      return <About g={g} crumbs={crumbs} d={page.data} />;
    case "team":
      return <Team g={g} crumbs={crumbs} d={page.data} />;
    case "caseStudies":
      return <CaseStudyIndex g={g} crumbs={crumbs} d={page.data} />;
    case "caseStudy":
      return <CaseStudy g={g} crumbs={crumbs} d={page.data} />;
    case "blog":
      return <BlogIndex g={g} crumbs={crumbs} d={page.data} dates={page.dates} page={page.page} pages={page.pages} />;
    case "post":
      return <Post g={g} crumbs={crumbs} d={page.data} dates={page.dates} />;
    case "contact":
      return <Contact g={g} crumbs={crumbs} d={page.data} selected={page.selected} />;
    case "thankYou":
      return <ThankYou g={g} d={page.data} />;
    case "legal":
      return <Legal g={g} crumbs={crumbs} d={page.data} which={page.which} updated={page.updated} />;
    case "notFound":
      return page.data ? <NotFound g={g} d={page.data} /> : <DutchPlaceholder locale={page.locale} notFound />;
    case "nlPlaceholder":
      return <DutchPlaceholder locale={page.locale} notFound={false} />;
  }
}

export function App({ page }: { page: PageData }) {
  const g = page.global;
  const [banner, setBanner] = useState(page.consent === null);
  return (
    <div className="v2">
      {g ? (
        <a className="skip" href="#content">
          <Copy c={g.copy["1.skip-link"]} />
        </a>
      ) : (
        <a className="skip" href="#content">
          {t(page.locale, "skipLink")}
        </a>
      )}
      {g ? <CookieBanner g={g} locale={page.locale} gtmId={page.gtmId} open={banner} initial={page.consent} onClose={() => setBanner(false)} /> : null}
      {g ? <Header g={g} locale={page.locale} nav={page.nav} /> : null}
      <main id="content" tabIndex={-1}>
        <Body page={page} />
        {g && page.closing ? <ClosingCta g={g} href={page.closing.href} locale={page.locale} /> : null}
      </main>
      {g ? <Footer g={g} locale={page.locale} year={page.year} onCookieSettings={() => setBanner(true)} /> : null}
    </div>
  );
}
