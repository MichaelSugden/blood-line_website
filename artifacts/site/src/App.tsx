import { useEffect, useState } from "react";
import { trackClicks } from "./analytics";
import { ClosingCta, Footer, Header } from "./components/chrome";
import { CookieBanner } from "./components/consent";
import { Copy } from "./components/text";
import { About } from "./pages/About";
import { BlogIndex, Post } from "./pages/Blog";
import { CaseStudy, CaseStudyIndex } from "./pages/CaseStudies";
import { Contact } from "./pages/Contact";
import { Home } from "./pages/Home";
import { ServicePage, ServicesOverview } from "./pages/Services";
import { Legal, NotFound, ThankYou } from "./pages/Simple";
import { Team } from "./pages/Team";
import { LocaleContext } from "./locale";
import type { PageData } from "./routes";

function Body({ page }: { page: PageData }) {
  const g = page.global;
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
      return <Contact g={g} crumbs={crumbs} d={page.data} form={page.form} />;
    case "thankYou":
      return <ThankYou g={g} d={page.data} />;
    case "legal":
      return <Legal g={g} crumbs={crumbs} d={page.data} which={page.which} updated={page.updated} />;
    case "notFound":
      return <NotFound g={g} d={page.data} />;
  }
}

// Draft preview bar: in the page flow, above everything, for signed-in admin users only. Admin interface text (English).
function PreviewBar({ exit }: { exit: string }) {
  return (
    <div className="v2-preview" role="region" aria-label="Preview">
      <p>
        <strong>Preview.</strong> Drafts and unpublished languages are shown. This page is not cached or indexed.
      </p>
      <p className="v2-preview-links">
        <a href={exit}>Leave preview</a>
        <a href="/admin/">Open the admin</a>
      </p>
    </div>
  );
}

export function App({ page }: { page: PageData }) {
  const g = page.global;
  const [banner, setBanner] = useState(page.consent === null);
  // Click events go to the data layer only where GTM is enabled; consent is read at each click.
  useEffect(() => (page.gtmId ? trackClicks() : undefined), [page.gtmId]);
  return (
    <LocaleContext.Provider value={page.locale}>
      <div className="v2">
        <a className="skip" href="#content">
          <Copy c={g.copy["1.skip-link"]} />
        </a>
        {page.preview ? <PreviewBar exit={page.preview.exit} /> : null}
        <CookieBanner g={g} locale={page.locale} gtmId={page.gtmId} open={banner} initial={page.consent} onClose={() => setBanner(false)} />
        <Header g={g} locale={page.locale} nav={page.nav} alternate={page.alternate} />
        <main id="content" tabIndex={-1}>
          <Body page={page} />
          {page.closing ? <ClosingCta g={g} href={page.closing.href} locale={page.locale} /> : null}
        </main>
        <Footer g={g} locale={page.locale} year={page.year} onCookieSettings={() => setBanner(true)} />
      </div>
    </LocaleContext.Provider>
  );
}
