import { buildFixedCatalog, type FixedCatalog, isItemFile } from "./catalog";
import type { CopySet } from "./load";
import {
  type CaseStudyCopy,
  Coverage,
  caseStudyFromCopy,
  type FixedSeo,
  fixedSeoFromCopy,
  type LabelCopy,
  labelsFromCopy,
  type PostCopy,
  postFromCopy,
  type ServiceCopy,
  serviceFromCopy,
} from "./mappers";

export type CopyContent = {
  locale: string;
  services: ServiceCopy[];
  caseStudies: CaseStudyCopy[];
  posts: PostCopy[];
  labels: LabelCopy[];
  fixedSeo: FixedSeo[];
  catalog: FixedCatalog;
  coverage: Coverage;
};

// Item route prefixes per locale (lib/i18n ITEM_PREFIXES, without importing the route helpers).
const PREFIX: Record<string, { service: string; caseStudy: string; post: string }> = {
  en: { service: "/services/", caseStudy: "/case-study/", post: "/blog/" },
  nl: { service: "/nl/diensten/", caseStudy: "/nl/cases/", post: "/nl/blog/" },
};

// Runs every mapper over one locale's copy; throws on the first line that does not fit.
export function copyContent(set: CopySet): CopyContent {
  const cov = new Coverage();
  const prefix = PREFIX[set.locale];
  if (!prefix) throw new Error(`no route prefixes for locale ${set.locale}`);
  const pages = set.files.map((f) => f.page).filter(isItemFile);
  return {
    locale: set.locale,
    services: pages.filter((p) => p.startsWith("service-")).map((p) => serviceFromCopy(set, p, cov, prefix.service)),
    caseStudies: pages.filter((p) => p.startsWith("case-")).map((p) => caseStudyFromCopy(set, p, cov, prefix.caseStudy)),
    posts: pages.filter((p) => p.startsWith("blog-")).map((p) => postFromCopy(set, p, cov, prefix.post)),
    labels: labelsFromCopy(set, cov),
    fixedSeo: fixedSeoFromCopy(set),
    catalog: buildFixedCatalog(set, cov),
    coverage: cov,
  };
}
