# Keyword map | Bloodline

Phase 2 SEO, 2026-12-15. For the developer's review by 2027-01-08. Keyed to the strategy page IDs (P01 to P25) and template codes (T01 to T13) in `01-deliverables/strategy/sitemap.md`. Titles and descriptions for every row are in `metadata.md`; URL, robots, hreflang, schema and linking rules are in `technical-seo-requirements.md`; sources, dates and decisions are in `worklog.md`.

## 1. How this map was made

**No search-volume tool was available**, so this map contains no volume figures. Priorities were judged from three kinds of evidence, each dated and saved:

1. **Google autocomplete depth.** 214 seed phrases (115 on the Dutch list, 99 on the English list; counted with `grep -c .` on the seed files) were sent to Google's public suggestion endpoint on 2026-12-15: the Dutch list for the Netherlands in Dutch (115 requests) and its first 56 seeds for Belgium in Dutch, the English list for the Netherlands in English (99) and South Africa in English (99), 369 requests in all. The raw answers are saved in `01-deliverables/seo/research/` (one file per pair, one line per request; the line counts are 115, 56, 99 and 99). The evidence code `AC n` means the seed returned n longer completions in that pair (0 to 10); "completion of X" means the phrase was suggested when X was typed. Many longer completions means people type the phrase and keep going; 0 means little or no typed demand. Autocomplete shows presence, never size.
2. **The search results page** for the commercial head terms (web search on 2026-12-15, listed in `worklog.md`), read for who ranks: directories, roundup articles, agencies or guides.
3. **The current site and the case studies**, for vocabulary the group already owns.

Limits stated once: autocomplete is shaped by the requesting location as well as the `gl` parameter, and the South African and Dutch English runs returned largely the same suggestions except for place names, so the South African English evidence is weaker than the Dutch. The client brand was not sent to any outside service, so brand search results were not checked (see `worklog.md`, SEO-Q20). The group owns Rank Monitor; real keyword data from it could change several priorities, and the rows where it matters most are marked "RM" (open question SEO-Q1).

**Priority** is High, Medium or Low, from: commercial value to the primary goal (new-business conversations with decision makers), evidence of typed demand, and how winnable the results page looks for a new URL on an established domain.

## 2. What the research says about the three markets

- **Netherlands and Benelux, Dutch searches.** Dutch searchers use English for several disciplines: "performance marketing" (AC 9, with "performance marketing bureau" as a completion), "offshore development" and "nearshore development" (the Dutch forms "offshore ontwikkeling", "ontwikkelaars inhuren", "development team inhuren", "flexibele ontwikkelcapaciteit" and "ontwikkelcapaciteit" all AC 0). Dutch words win where they exist: "merkstrategie" and "merkpositionering" (AC 9 each), "contentcreatie" (AC 9, written as one word; searchers ask about the spelling), "conversieoptimalisatie" (AC 1, thin), "marketing advies" (AC 9, with "marketing advies bureau"). "SEA" is the Dutch name for paid search ("seo en sea" AC 9, with "verschil" and "betekenis").
- **Netherlands, English searches.** International decision makers and Dutch buyers of offshore capacity search in English. "SEA" is understood; spell out "paid search" as well.
- **South Africa, English searches.** Paid search is "PPC" or "Google Ads", not "SEA"; British spelling ("optimisation"). City forms exist for Cape Town ("digital agency cape town" AC 10, "branding agency cape town" as a completion), but the group has no confirmed office addresses, so no page targets a city (strategy Q11: are all seven locations offices?).
- **Results pages for head terms** ("full service marketing bureau", "performance marketing bureau", "digital agency Cape Town", "merkstrategie bureau") are led by directories and rankings (Clutch, Sortlist, Semrush agency lists, Searchlab, Consultancy.nl) and by tool vendors' guides (Shopify, Kinsta). A new page will not outrank those for the bare head term soon; the map targets the qualified phrase each page can own and treats the head term as secondary.
- **The brand word.** "Bloodline" alone is an ordinary English word and a television title, so the home title carries a descriptor and the brand stays at the end of every title. "Bloodline Group" is the brand query worth owning.

## 3. One head term per page (deconfliction)

No two indexable pages in a language share a primary keyword. `meta_check.py` (see `metadata.md`) fails if they do. The rules that keep neighbours apart:

- **Home vs services overview vs Performance (Dutch):** Home owns "full service marketingbureau" (the whole group). The overview owns "online marketing diensten" (the list of disciplines). Performance owns "performance marketing bureau" and is the only page with "online marketing bureau" as a secondary. Home does not target the bare "online marketingbureau".
- **Brand strategy vs consultancy:** P03 owns brand ("merkstrategie", "brand strategy agency"); P08 owns advice and planning ("marketingadvies", "marketing consultancy"). Neither targets the bare "strategy" or "strategie".
- **Performance vs Technology:** P04 owns traffic (SEO, paid search, paid social); P06 owns what happens on the site (CRO, analytics, web development).
- **Case studies vs service pages:** a case page targets "<client> case study" and only a discipline term as secondary; the discipline head term belongs to the service page the case links to.
- **Posts vs service pages:** each post targets an informational question ("checklist", "verschil", "vs") and links to the service page that owns the commercial term.

## 4. Keyword map

Intent: N = navigational (brand), I = informational, C = commercial investigation, T = transactional (contact). Market: NL = Netherlands and Benelux, ZA = South Africa, both = both markets. Rows with no keyword target are `noindex` or have no ranking purpose; they are listed so every page has a row.

| ID | Lang | URL | Primary keyword | Secondary keywords | Intent | Market | Priority | Evidence and note |
|---|---|---|---|---|---|---|---|---|
| P01 | en | `/` | full service marketing agency | integrated marketing agency; digital marketing agency Netherlands; marketing agency South Africa; Bloodline Group | C, N | both | High | "full service marketing agency" AC 9 (NL-en, ZA-en); "marketing agency netherlands" AC 9; "marketing agency" completes to "marketing agency in south africa" (ZA-en); "integrated marketing agency" AC 0, kept as a secondary because it states the group's model. Directory-led results page: realistic wins are "Bloodline Group" and the qualified phrase. RM |
| P01 | nl | `/nl/` | full service marketingbureau | full service online marketing bureau; marketingbureau Nederland; geïntegreerde marketing; Bloodline Group | C, N | NL | High | "full service marketingbureau" AC 0 itself, but "full service bureau" completes to "full service marketing bureau" and "full service online marketing bureau" (NL-nl, BE-nl); "marketingbureau nederland" AC 2 ("beste", "grootste"); "geintegreerde marketing" AC 5. RM |
| P02 | en | `/services/` | digital marketing services | marketing services Netherlands; brand, performance, content and technology | C | both | Medium | "digital marketing services" AC 9. Hub page: its job is to pass links and context to P03 to P08, not to rank for the head term |
| P02 | nl | `/nl/diensten/` | online marketing diensten | marketing diensten; diensten marketingbureau | C | NL | Medium | "online marketing diensten" AC 0 itself, a completion of "marketing diensten" (AC 4). Hub page as in English |
| P03 | en | `/services/brand-strategy/` | brand strategy agency | brand positioning agency; brand strategy consultant; visual identity; campaign strategy | C | both | High | "brand strategy agency" AC 6; "brand positioning agency" AC 9; "brand strategy consultant" AC 10. The bare "brand strategy" is informational (course, framework, template) and is not targeted |
| P03 | nl | `/nl/diensten/merkstrategie/` | merkstrategie | merkstrategie bureau; merkpositionering; merkidentiteit; merkstrategie ontwikkelen | I, C | NL | High | "merkstrategie" AC 9 with "bureau" and "ontwikkelen" as completions; "merkpositionering" AC 9; "merkidentiteit" AC 9. Results page is guides (Shopify, Kinsta) and agency lists: a substantive page can compete. Copy must answer "what is a merkstrategie" briefly before the offer |
| P04 | en | `/services/performance-marketing/` | performance marketing agency | SEO agency; paid search; PPC agency; paid media agency; paid social | C | both | High | "performance marketing agency" AC 9; "seo agency" AC 9; "ppc agency" AC 7; "paid media agency" AC 9. Use "SEA" and "paid search" for NL readers and "PPC" or "Google Ads" once for ZA readers. Directory-led results page |
| P04 | nl | `/nl/diensten/performance-marketing/` | performance marketing bureau | online marketing bureau; SEO en SEA; SEA bureau; Google Ads bureau; social advertising | C | NL | High | "performance marketing" AC 9 in NL-nl with "performance marketing bureau" as a completion; "online marketing bureau" AC 9; "sea bureau" AC 9; "google ads bureau" AC 9; "seo en sea" AC 9. Dutch searches use the English term, so the Dutch slug keeps `performance-marketing`. RM |
| P05 | en | `/services/content-production/` | content production agency | content creation agency; video production company; creative production agency; content strategy | C | both | Medium | "content production agency" AC 9; "content creation agency" AC 9; "video production company" AC 9; "content production cape town" AC 9 (place form not targeted, no confirmed office) |
| P05 | nl | `/nl/diensten/contentcreatie/` | contentcreatie | contentbureau; videoproductie; contentstrategie; fotografie | I, C | NL | Medium | "contentcreatie" AC 9 (one word; "contentcreatie 1 woord" is itself a completion); "contentbureau" AC 6; "videoproductie" AC 9; "contentstrategie" AC 9. The strategy slug `contentproductie` returned 1 completion ("wat is contentproductie"): slug change proposed in section 6. RM |
| P06 | en | `/services/technology-data-conversion/` | conversion rate optimisation agency | CRO agency; web development agency; analytics; UX optimisation | C | both | Medium | "conversion rate optimisation" AC 9; "cro agency" AC 9; "conversion optimisation agency" AC 8; the American spelling "conversion rate optimization agency" AC 0, so British spelling leads |
| P06 | nl | `/nl/diensten/technologie-data-conversie/` | conversieoptimalisatie | CRO; webdevelopment; data-analyse; Google Analytics | C | NL | Low | "conversieoptimalisatie" AC 1, "conversie optimalisatie" AC 0, "cro bureau" AC 0, "data gedreven marketing" AC 0: thin typed demand. Slug kept (it names the page; no keyword-led slug is clearly better). RM |
| P07 | en | `/services/offshore-development/` | offshore development team | nearshore development; offshore development company; dedicated development team; flexible development capacity | C | both | High | "offshore development" AC 7 to 9 with "team" and "company"; "offshore development team" AC 9 with "hire offshore development team"; "nearshore development" AC 9. "flexible development" has no typed form: slug change proposed in section 6. The page has no case study yet (strategy Q8), which limits how well it converts |
| P07 | nl | `/nl/diensten/offshore-development/` | offshore development | nearshore development; software ontwikkeling uitbesteden; ontwikkelcapaciteit | C | NL | Medium | Dutch forms AC 0 (offshore ontwikkeling, ontwikkelaars inhuren, development team inhuren, flexibele ontwikkelcapaciteit, ontwikkelcapaciteit, offshore development zuid-afrika); "software ontwikkeling uitbesteden" AC 1. The Dutch locale returns English completions, so the Dutch page uses the English term in title and slug. RM |
| P08 | en | `/services/marketing-consultancy/` | marketing consultancy | marketing strategy consultant; integrated growth planning; senior marketing advisory | C | both | Medium | "marketing consultancy" AC 9 with "services", "agency" and "company"; "marketing strategy consultant" AC 9. The bare "consulting" is management consulting in search: slug change proposed in section 6 |
| P08 | nl | `/nl/diensten/marketingadvies/` | marketingadvies | marketing advies bureau; groeistrategie; marketingstrategie | C | NL | Medium | "marketing advies" AC 9 with "marketing advies bureau"; "groeistrategie" AC 9 and "marketingstrategie" AC 9, both mostly theory (Ansoff, Porter), so secondaries only. Slug change proposed in section 6 |
| P09 | en | `/about-us/` | Bloodline Group | specialist marketing agencies; Aspen Digital; Bloodline Apps; Digitl Sky; vandenbusken; Rank Monitor | N | both | Medium | Brand page. Label names are navigational: each label's own site should rank first for its name; About should rank for "<label> Bloodline" and carries the authority of the redirected `/agency/` and `/why-us/` URLs |
| P09 | nl | `/nl/over-ons/` | Bloodline Group over ons | groep gespecialiseerde marketingbureaus; label names as in English | N | NL | Medium | Brand page, as in English. "over ons" AC 9 is generic (every site has one) and is not a target on its own |
| P10 | en | `/about-us/meet-the-team/` | Bloodline team | team per label (label names) | N | both | Low | Navigational. Receives the redirected `/company/` and `/team-member/` URLs. Fixes the current menu-text description (strategy defect N2) |
| P10 | nl | `/nl/over-ons/team/` | team Bloodline | team per label | N | NL | Low | Navigational, as in English |
| P11 | en | `/case-studies/` | marketing agency case studies | digital marketing agency case studies; client names | C | both | Medium | "marketing agency case studies" AC 7 with "digital marketing agency case studies"; "digital marketing case studies" AC 9 is mostly students (pdf, MBA) and is not chased |
| P11 | nl | `/nl/cases/` | marketing cases | cases online marketing; client names | C | NL | Low | "marketing cases" AC 9 but the completions are English and academic; "online marketing cases" AC 0. The page earns its keep as proof, not as a ranking page |
| P12 | en | `/case-study/viatu-ux-researcher-and-designer/` | Viatu case study | UX research case study; design sprint; travel platform UX | N, I | both | Low | Client name plus discipline. Supports P06 and P03 through its discipline tags. Slug kept (section 6) |
| P12 | nl | `/nl/cases/viatu/` | case Viatu | UX-onderzoek; designsprint | N, I | NL | Low | As in English |
| P13 | en | `/case-study/admyt-product-design-management-consultant/` | Admyt case study | onboarding UX; product design | N, I | both | Low | Client's market not stated in the case text |
| P13 | nl | `/nl/cases/admyt/` | case Admyt | onboarding; productdesign | N, I | NL | Low | As in English |
| P14 | en | `/case-study/woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization/` | Woonenzo case study | paid campaign optimisation; e-commerce advertising | N, I | both | Low | The case text describes paid campaigns with "people reached" and a daily budget, which reads as paid social; the current description says "SEA campaigns". Channel to confirm before anyone writes "SEA" (open question SEO-Q13) |
| P14 | nl | `/nl/cases/woonenzo/` | case Woonenzo | campagne-optimalisatie; advertentiecampagnes | N, I | NL | Low | As in English |
| P15 | en | `/case-study/foravida/` | ForaVida case study | SEO and SEA; canopies and sliding glass walls marketing | N, I | NL | Low | Dutch client (case text: a supplier in the Netherlands). Supports P04 and post B2 |
| P15 | nl | `/nl/cases/foravida/` | case ForaVida | SEO en SEA combineren | N, I | NL | Low | Dutch original may exist (strategy Q30) |
| P16 | en | `/case-study/nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy/` | NIBC case study | website migration SEO; merging domains | N, I | NL | Medium | The strongest proof for post B1 and for this very migration. Slug kept despite the joining typo (section 6) |
| P16 | nl | `/nl/cases/nibc/` | case NIBC | websitemigratie SEO; domeinen samenvoegen | N, I | NL | Medium | As in English |
| P17 | en | `/case-study/jack-links-case-study/` | Jack Link's case study | BEEF MODE campaign; Benelux product launch campaign | N, I | NL | Low | Benelux campaign |
| P17 | nl | `/nl/cases/jack-links/` | case Jack Link's | BEEF MODE; campagne Benelux | N, I | NL | Low | As in English |
| P18 | en | `/case-study/indeed-case-study/` | Indeed case study | B2B direct mail campaign; reaching HR managers | N, I | NL | Low | Campaign for Indeed Netherlands aimed at HR managers |
| P18 | nl | `/nl/cases/indeed/` | case Indeed | direct mail campagne; HR-managers bereiken | N, I | NL | Low | As in English |
| P19 | en | `/blog/` | Bloodline blog | marketing insights | N | both | Low | Listing page; the posts carry the topics |
| P19 | nl | `/nl/blog/` | Bloodline blog nl | marketing inzichten | N | NL | Low | Listing page, as in English |
| P20-B1 | en | `/blog/website-migration-seo-checklist/` | website migration SEO checklist | website migration checklist; SEO migration; website migration SEO impact | I | both | High | "website migration seo" AC 4 with "checklist" and "service"; "seo migration" AC 10; "website migration checklist" AC 4. Links to P04, P16, P21. See section 5 |
| P20-B1 | nl | `/nl/blog/websitemigratie-seo-checklist/` | websitemigratie SEO | website migratie; website migreren; SEO migratie checklist | I | NL | Medium | "website migratie" AC 2; "website migreren" AC 1; "website migratie seo" AC 0. Thin typed demand, but the results page holds several fresh Dutch guides (one dated 2 December 2026), so the topic is read and contested. RM |
| P20-B2 | nl | `/nl/blog/verschil-seo-en-sea/` | verschil SEO en SEA | SEO en SEA; SEO en SEA combineren; SEA betekenis | I | NL | Medium | "seo en sea" AC 9 with "verschil", "betekenis" and "marketing" as completions. Dutch only: English searches in South Africa say "SEO vs PPC" (AC 9), a different article. See section 5 |
| P20-B3 | en | `/blog/nearshore-vs-offshore-development/` | nearshore vs offshore development | offshore development team; nearshore software development; dedicated development team | I, C | both | Medium | "nearshore vs offshore" AC 9 with "software" and "outsourcing" completions. English only: the Dutch forms return no completions (section 2). Supports P07, which has no case study. See section 5 |
| P21 | en | `/contact/` | contact Bloodline | marketing agency contact | T, N | both | Low | Conversion page. Also receives `/book-a-meeting/` |
| P21 | nl | `/nl/contact/` | contact Bloodline nl | contact marketingbureau | T, N | NL | Low | As in English |
| P22 | en | `/thank-you/` | none (noindex) | none | none | none | none | `noindex`, not in the sitemap (strategy N1) |
| P22 | nl | `/nl/bedankt/` | none (noindex) | none | none | none | none | As in English |
| P23 | en | `/privacy-policy/` | none | none | N | both | none | Legal page, indexable, no target |
| P23 | nl | `/nl/privacybeleid/` | none | none | N | NL | none | "privacybeleid" and "privacyverklaring" both AC 9; the strategy slug is kept |
| P24 | en | `/terms-of-service/` | none | none | N | both | none | Legal page; which document it is, is strategy Q12 |
| P24 | nl | `/nl/voorwaarden/` | none | none | N | NL | none | As in English |
| P25 | en | `(any unknown path)` | none (404) | none | none | none | none | Answers HTTP 404 |
| P25 | nl | `(unknown path under /nl/)` | none (404) | none | none | none | none | As in English |

Rows: 52 (26 English, 26 Dutch), one per row of `metadata.md`; `meta_check.py` fails if the ID, language and URL sets of the two files differ. "Bloodline blog nl", "contact Bloodline nl" and "Bloodline Group over ons" are written so that each language's primary keywords stay unique for the check; on the page they read as "Bloodline blog" and "contact Bloodline".

## 5. Blog posts at launch (three, developer decision 2026-12-15)

A post exists only in the languages listed; hreflang pairs only where both exist (`technical-seo-requirements.md`, section 3). Each post targets an informational question that a decision maker asks before hiring, links to the service page that owns the commercial term, and links to one case study as proof.

| Post | Languages | Primary keyword (EN / NL) | Why these languages | Links to | Owning label (proposal) |
|---|---|---|---|---|---|
| B1 Website migration without losing rankings | English and Dutch (one hreflang pair) | website migration SEO checklist / websitemigratie SEO | The question exists in both markets and both languages (section 4 evidence). The group is itself migrating this site, and NIBC is a migration case: the post has first-hand proof | P04, P16, P21 | Rank Monitor or Aspen Digital (SEO) |
| B2 SEO and SEA: the difference and why to combine them | Dutch only | verschil SEO en SEA | "SEA" is the Dutch and European name; South African searchers say PPC or Google Ads, so an English version would target a phrase that market does not type | P04, P15, P21 | Aspen Digital (SEO and SEA) |
| B3 Nearshore or offshore development: how to choose | English only | nearshore vs offshore development | Dutch buyers search this topic in English (every Dutch-language form returned no completions), and it serves South African readers too | P07, P21 | Bloodline Apps |

Result at launch: 2 English posts, 2 Dutch posts, 1 pair. Both blog indexes have posts, so both are indexable and linked from the footer (strategy P19 rules). The post titles and owners are proposals for the developer and the label leads (register item 18; open question SEO-Q12). No post may state a figure, client result or claim that register item 9 has not confirmed.

## 6. URL changes proposed to the strategy

The strategy owns the URLs; these are proposals for its review (by 2026-12-23), each with its keyword reason. None of these URLs exists today, so a change costs no redirect. Slugs are not part of the launch shape fixed on 2026-12-18 (strategy Q4, register item 3).

| ID | Strategy URL | Proposed URL | Reason |
|---|---|---|---|
| P05 nl | `/nl/diensten/contentproductie/` | `/nl/diensten/contentcreatie/` | "contentproductie" AC 1 ("wat is contentproductie"); "contentcreatie" AC 9, and it is the Dutch name of the discipline |
| P07 en | `/services/flexible-development/` | `/services/offshore-development/` | "flexible development" has no typed demand; "offshore development" AC 7 to 9 with team and company forms. The page name "Flexible Development & Offshore Delivery" stays as the H1 |
| P07 nl | `/nl/diensten/flexibele-ontwikkeling/` | `/nl/diensten/offshore-development/` | Every Dutch form returned AC 0; the Dutch locale suggests the English term |
| P08 en | `/services/consulting/` | `/services/marketing-consultancy/` | "consulting" alone reads as management consulting; "marketing consultancy" AC 9 |
| P08 nl | `/nl/diensten/consultancy/` | `/nl/diensten/marketingadvies/` | "marketing advies" AC 9 with "marketing advies bureau"; "consultancy" is not how the Dutch market types this service |

**Kept on purpose:** the seven English case study slugs (strategy Q14, answered here: keep). They are indexed URLs of the current site; cleaning six of them costs six 301s and a re-crawl for a cosmetic gain, and the titles and H1s carry the relevance. The Dutch case slugs (`/nl/cases/<client>/`), every other strategy slug, and the anchor ids are confirmed as proposed. `privacybeleid` is kept although "privacyverklaring" has equal autocomplete depth: legal pages have no ranking purpose.

If the developer rejects a change, only the URL column of that row in this file, `metadata.md` and the redirect and sitemap rules changes; the keywords stay.
