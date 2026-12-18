# Metadata | Bloodline

Phase 2 SEO, 2026-12-15. Drafts for the copywriter, who may refine any string within the same limits and rules. Keyed to the strategy page IDs (P01 to P25) and template codes (T01 to T13) in `01-deliverables/strategy/sitemap.md`, so a change at the strategy review touches as few rows as possible. Keywords per row are in `keyword-map.md`.

## Rules for every title and description

- **Title:** 60 characters or fewer, page part first, then ` | Bloodline` (12 characters, so the page part has 48). One `|` per title, nothing after the brand. A break inside the page part uses a colon, never a dash.
- **Description:** 155 characters or fewer, written as one or two plain sentences.
- **Characters:** straight quotes only; no em dash, no spaced en dash, no spaced hyphen, no double hyphen. Hyphens inside a word (`Full-service`, `HR-managers`) are spelling, not dashes. Dutch rows may use the Dutch letter e with acute accent in "één"; no other non-ASCII character appears.
- **Counts** are characters as a script counts them (Python `len()` on the string as stored, accents count as one), not bytes.
- **Mirrors (one source, several surfaces):** `og:title` and `twitter:title` equal the title; `og:description` and `twitter:description` equal the description; the JSON-LD `WebPage` `name` and `description` equal them too (`technical-seo-requirements.md`, section 7). The builder takes all five from the one stored field, so they cannot drift.
- **Claims:** no figure, ranking, time promise or superlative appears in any title or description. Every figure the client still has to confirm (register item 9: years of experience, team size, offices, case results) stays out of metadata until it is confirmed, because metadata, Open Graph and JSON-LD repeat it on three more surfaces. Counts that are structural facts of the site (six disciplines, five labels) are allowed.
- **Dutch form of address:** the drafts use "je". The copywriter confirms je or u for the whole Dutch site (open question SEO-Q5 in `worklog.md`); a switch changes P10, P21, P22, P23, P25 and the posts.
- **Uniqueness:** no two titles in a language share their page part, and no page has the same title in both languages.

## Counts

Counted by `meta_check.py` (see the end of this file) from the table below, not typed:

- English rows: 26 (24 fixed and listing pages P01 to P19 and P21 to P25, plus posts B1 and B3).
- Dutch rows: 26 (the same 24 pages, plus posts B1 and B2).
- Total rows: 52.
- Longest title: 60 characters. Longest description: 154 characters.

Status: `draft` (ready for the copywriter), `proposal` (blog post that exists only if the developer approves the post plan in `keyword-map.md`, section 5), `pending item 10` (legal text and the terms document are still open, register item 10 and strategy Q12; the description is rewritten when the text arrives).

## Metadata per page and language

| ID | Page | Lang | URL | Title | T | Description | D | Status |
|---|---|---|---|---|---|---|---|---|
| P01 | Home | en | `/` | Full-service marketing, one team of specialists \| Bloodline | 59 | Bloodline is a group of specialist agencies working as one team on brand, performance, content and tech for brands in the Netherlands and South Africa. | 151 | draft |
| P01 | Home | nl | `/nl/` | Full service marketingbureau, één team \| Bloodline | 50 | Bloodline is een groep gespecialiseerde bureaus die als één team werkt aan merk, performance, content en tech, voor merken in Nederland en Zuid-Afrika. | 151 | draft |
| P02 | Services overview | en | `/services/` | Digital marketing services in six disciplines \| Bloodline | 57 | Brand strategy, performance marketing, content production, CRO, offshore development and consulting: six disciplines delivered by one connected team. | 149 | draft |
| P02 | Services overview | nl | `/nl/diensten/` | Online marketing diensten in zes disciplines \| Bloodline | 56 | Merkstrategie, performance marketing, contentcreatie, conversieoptimalisatie, offshore development en marketingadvies: zes disciplines, één team. | 145 | draft |
| P03 | Strategic Growth & Brand Strategy | en | `/services/brand-strategy/` | Brand strategy agency: positioning and identity \| Bloodline | 59 | Brand strategy and positioning, visual identity and campaign strategy, built on audience and market insight and activated in campaigns that drive growth. | 153 | draft |
| P03 | Strategic Growth & Brand Strategy | nl | `/nl/diensten/merkstrategie/` | Merkstrategie en merkpositionering \| Bloodline | 46 | Merkstrategie bureau voor positionering, merkidentiteit en campagnestrategie, gebouwd op inzicht in je doelgroep en markt. Van richting tot activatie. | 150 | draft |
| P04 | Performance & Digital Marketing | en | `/services/performance-marketing/` | Performance marketing agency: SEO and paid media \| Bloodline | 60 | Performance marketing across SEO, paid search and paid social, planned around business outcomes and optimised continuously from audit to campaign. | 146 | draft |
| P04 | Performance & Digital Marketing | nl | `/nl/diensten/performance-marketing/` | Performance marketing bureau: SEO, SEA en social \| Bloodline | 60 | Performance marketing bureau voor SEO, SEA en social advertising. Eén strategie over alle kanalen, gestuurd op data en continu geoptimaliseerd. | 143 | draft |
| P05 | Content & Creative Production | en | `/services/content-production/` | Content production and creative agency \| Bloodline | 50 | Content production for growth: content strategy, video production, photography and campaign assets, adapted to every channel you use. | 133 | draft |
| P05 | Content & Creative Production | nl | `/nl/diensten/contentcreatie/` | Contentcreatie: video, fotografie en campagnes \| Bloodline | 58 | Contentcreatie die bijdraagt aan groei: contentstrategie, videoproductie, fotografie en campagnemateriaal, afgestemd op elk kanaal. | 131 | draft |
| P06 | Technology, Data & Conversion | en | `/services/technology-data-conversion/` | CRO, analytics and web development agency \| Bloodline | 53 | Conversion rate optimisation, analytics and web development: platforms, data and conversion flows built to support growth for the long term. | 140 | draft |
| P06 | Technology, Data & Conversion | nl | `/nl/diensten/technologie-data-conversie/` | Conversieoptimalisatie, data en webdevelopment \| Bloodline | 58 | Conversieoptimalisatie, data-analyse en webdevelopment: digitale platformen, analytics en conversieflows die groei op de lange termijn ondersteunen. | 148 | draft |
| P07 | Flexible Development & Offshore Delivery | en | `/services/offshore-development/` | Offshore and nearshore development teams \| Bloodline | 52 | Flexible development capacity for web and apps: managed nearshore and offshore teams with senior coordination and quality assurance built in. | 141 | draft |
| P07 | Flexible Development & Offshore Delivery | nl | `/nl/diensten/offshore-development/` | Offshore development en flexibele capaciteit \| Bloodline | 56 | Flexibele ontwikkelcapaciteit voor web en apps: offshore en nearshore development teams met senior aansturing en kwaliteitscontrole. | 132 | draft |
| P08 | Collaborative Consulting | en | `/services/marketing-consultancy/` | Marketing consultancy and growth planning \| Bloodline | 53 | Marketing consultancy that keeps strategy and execution aligned: integrated growth planning, senior sparring and coordination across specialist teams. | 150 | draft |
| P08 | Collaborative Consulting | nl | `/nl/diensten/marketingadvies/` | Marketingadvies en groeistrategie \| Bloodline | 45 | Marketingadvies dat strategie en uitvoering op één lijn houdt: integrale groeiplanning, senior sparring en afstemming tussen specialisten. | 138 | draft |
| P09 | About the group | en | `/about-us/` | About us: one group, five specialist labels \| Bloodline | 55 | Meet the group behind Bloodline: five specialist labels in the Netherlands and South Africa, working as one connected team for ambitious brands. | 144 | draft |
| P09 | About the group | nl | `/nl/over-ons/` | Over ons: één groep met vijf labels \| Bloodline | 47 | Maak kennis met de groep achter Bloodline: vijf gespecialiseerde labels in Nederland en Zuid-Afrika, die als één verbonden team werken. | 135 | draft |
| P10 | Meet the team | en | `/about-us/meet-the-team/` | Meet the team behind our labels \| Bloodline | 43 | Meet the specialists behind Bloodline's labels. Filter the team by label and see who you would work with in the Netherlands and South Africa. | 141 | draft |
| P10 | Meet the team | nl | `/nl/over-ons/team/` | Maak kennis met ons team \| Bloodline | 36 | Maak kennis met de specialisten achter de labels van Bloodline. Filter het team per label en zie met wie je samenwerkt. | 119 | draft |
| P11 | Case studies | en | `/case-studies/` | Marketing case studies from one connected team \| Bloodline | 58 | Case studies from brand strategy to SEO, SEA, UX and campaigns: see how our labels work as one team for clients such as NIBC, Indeed and Jack Link's. | 149 | draft |
| P11 | Case studies | nl | `/nl/cases/` | Marketing cases van één verbonden team \| Bloodline | 50 | Cases van merkstrategie tot SEO, SEA, UX en campagnes: zo werken onze labels als één team voor klanten als NIBC, Indeed en Jack Link's. | 135 | draft |
| P12 | Case: Viatu | en | `/case-study/viatu-ux-researcher-and-designer/` | Viatu case study: UX research and design sprints \| Bloodline | 60 | How we led design sprints for Viatu, an eco-conscious travel platform: UX research, user testing and a redesigned onboarding and checkout flow. | 143 | draft |
| P12 | Case: Viatu | nl | `/nl/cases/viatu/` | Case Viatu: UX-onderzoek en designsprints \| Bloodline | 53 | Hoe we designsprints leidden voor Viatu, een platform voor duurzame reizen: UX-onderzoek, gebruikerstesten en een nieuwe onboarding en checkout. | 144 | draft |
| P13 | Case: Admyt | en | `/case-study/admyt-product-design-management-consultant/` | Admyt case study: onboarding and product design \| Bloodline | 59 | How we improved onboarding for Admyt, a smart parking solution, with a full journey walkthrough and product design support in a short-term project. | 147 | draft |
| P13 | Case: Admyt | nl | `/nl/cases/admyt/` | Case Admyt: onboarding en productdesign \| Bloodline | 51 | Hoe we de onboarding van Admyt verbeterden, een slimme parkeeroplossing: een complete journey-analyse en ondersteuning bij productdesign. | 137 | draft |
| P14 | Case: Woonenzo | en | `/case-study/woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization/` | Woonenzo case study: paid campaign optimisation \| Bloodline | 59 | How we optimised Woonenzo's paid campaigns with the same creatives, copy and audience, by focusing on targeting and the funnel. Read the case study. | 148 | draft |
| P14 | Case: Woonenzo | nl | `/nl/cases/woonenzo/` | Case Woonenzo: campagne-optimalisatie \| Bloodline | 49 | Hoe we de advertentiecampagnes van Woonenzo optimaliseerden met dezelfde creatives, teksten en doelgroep, door te sturen op targeting en funnel. | 144 | draft |
| P15 | Case: ForaVida | en | `/case-study/foravida/` | ForaVida case study: SEO and SEA combined \| Bloodline | 53 | How a combined SEO and SEA strategy supported ForaVida, a Dutch supplier of canopies and sliding glass walls. Read the approach in this case study. | 147 | draft |
| P15 | Case: ForaVida | nl | `/nl/cases/foravida/` | Case ForaVida: SEO en SEA gecombineerd \| Bloodline | 50 | Hoe een gecombineerde SEO- en SEA-strategie ForaVida hielp, leverancier van overkappingen en glazen schuifwanden. Lees de aanpak in deze case. | 142 | draft |
| P16 | Case: NIBC | en | `/case-study/nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy/` | NIBC case study: website migration SEO \| Bloodline | 50 | How NIBC merged three domains into one website and kept its organic visibility: the SEO approach behind a high-stakes website migration. | 136 | draft |
| P16 | Case: NIBC | nl | `/nl/cases/nibc/` | Case NIBC: SEO bij een websitemigratie \| Bloodline | 50 | Hoe NIBC drie domeinen samenvoegde tot één website en zijn organische zichtbaarheid behield: de SEO-aanpak achter een complexe websitemigratie. | 143 | draft |
| P17 | Case: Jack Link's | en | `/case-study/jack-links-case-study/` | Jack Link's case study: BEEF MODE in the Benelux \| Bloodline | 60 | How we brought Jack Link's BEEF MODE concept to the Benelux with a fitness-focused campaign across social, video and gyms to drive trial purchases. | 147 | draft |
| P17 | Case: Jack Link's | nl | `/nl/cases/jack-links/` | Case Jack Link's: BEEF MODE in de Benelux \| Bloodline | 53 | Hoe we het BEEF MODE-concept van Jack Link's naar de Benelux brachten met een campagne voor sporters via social, video en sportscholen. | 135 | draft |
| P18 | Case: Indeed | en | `/case-study/indeed-case-study/` | Indeed case study: a direct mail campaign \| Bloodline | 53 | How a direct mail campaign helped Indeed Netherlands reach HR managers at large Dutch organisations and invite them to a round table discussion. | 144 | draft |
| P18 | Case: Indeed | nl | `/nl/cases/indeed/` | Case Indeed: direct mail voor HR-managers \| Bloodline | 53 | Hoe een direct mail-campagne Indeed Nederland in contact bracht met HR-managers van grote organisaties, met een uitnodiging voor een rondetafel. | 144 | draft |
| P19 | Blog index | en | `/blog/` | Blog: insights from our specialist labels \| Bloodline | 53 | Articles from Bloodline's specialists on SEO, paid media, content, UX and development, written for marketing and business decision makers. | 138 | draft |
| P19 | Blog index | nl | `/nl/blog/` | Blog: inzichten van onze specialisten \| Bloodline | 49 | Artikelen van de specialisten van Bloodline over SEO, SEA, content, UX en development, voor marketeers en beslissers. | 117 | draft |
| P20-B1 | Post B1: website migration | en | `/blog/website-migration-seo-checklist/` | Website migration without losing SEO: checklist \| Bloodline | 59 | Moving to a new website or platform? Use this checklist to keep your search rankings: URL inventory, 301 redirects, metadata and the checks after launch. | 153 | proposal |
| P20-B1 | Post B1: website migration | nl | `/nl/blog/websitemigratie-seo-checklist/` | Websitemigratie zonder SEO-verlies: de checklist \| Bloodline | 60 | Overstappen naar een nieuwe website? Met deze checklist behoud je je posities in Google: URL-inventaris, 301-redirects, metadata en controles na livegang. | 154 | proposal |
| P20-B2 | Post B2: SEO and SEA | nl | `/nl/blog/verschil-seo-en-sea/` | SEO en SEA: verschil en waarom je ze combineert \| Bloodline | 59 | Wat is het verschil tussen SEO en SEA, en waarom werken ze beter samen? Over zoekwoorden, budget, data en timing, met een voorbeeld uit de praktijk. | 148 | proposal |
| P20-B3 | Post B3: nearshore or offshore | en | `/blog/nearshore-vs-offshore-development/` | Nearshore vs offshore development: how to choose \| Bloodline | 60 | Nearshore or offshore development? Compare time zones, cost, communication and quality control to choose the right set-up for your development capacity. | 152 | proposal |
| P21 | Contact | en | `/contact/` | Contact: talk to our specialists \| Bloodline | 44 | Tell us what you want to achieve and what is in the way. Contact Bloodline's specialist teams in the Netherlands and South Africa by form or email. | 147 | draft |
| P21 | Contact | nl | `/nl/contact/` | Contact: praat met onze specialisten \| Bloodline | 48 | Vertel ons wat je wilt bereiken en wat je tegenhoudt. Neem contact op met de specialisten van Bloodline in Nederland en Zuid-Afrika. | 132 | draft |
| P22 | Thank you (noindex) | en | `/thank-you/` | Thank you for your message \| Bloodline | 38 | We have received your message. Here is what happens next. | 57 | draft |
| P22 | Thank you (noindex) | nl | `/nl/bedankt/` | Bedankt voor je bericht \| Bloodline | 35 | We hebben je bericht ontvangen. Dit is wat er nu gebeurt. | 57 | draft |
| P23 | Privacy policy | en | `/privacy-policy/` | Privacy policy \| Bloodline | 26 | How Bloodline collects, uses and protects personal data, including data sent through the contact form and cookies set after your consent. | 137 | pending item 10 |
| P23 | Privacy policy | nl | `/nl/privacybeleid/` | Privacybeleid \| Bloodline | 25 | Hoe Bloodline persoonsgegevens verzamelt, gebruikt en beschermt, ook gegevens uit het contactformulier en cookies die na je toestemming worden geplaatst. | 153 | pending item 10 |
| P24 | Terms of service | en | `/terms-of-service/` | Terms of service \| Bloodline | 28 | The terms that apply to the use of the Bloodline website. | 57 | pending item 10 |
| P24 | Terms of service | nl | `/nl/voorwaarden/` | Voorwaarden \| Bloodline | 23 | De voorwaarden die gelden voor het gebruik van de website van Bloodline. | 72 | pending item 10 |
| P25 | 404 (noindex) | en | `(any unknown path)` | Page not found \| Bloodline | 26 | The page you are looking for could not be found. Go to the home page, our services, our case studies or the contact page. | 121 | draft |
| P25 | 404 (noindex) | nl | `(unknown path under /nl/)` | Pagina niet gevonden \| Bloodline | 32 | De pagina die je zoekt is niet gevonden. Ga naar de homepage, onze diensten, onze cases of de contactpagina. | 108 | draft |

T = title characters, D = description characters. In this Markdown table a `|` inside a title is written as `\|`; the stored title has a plain `|`.

## Rules for pages that have no row above

- **Further blog posts (T09):** title = the post's own title as page part, cut at a whole word to fit 48 characters, plus ` | Bloodline`; description = the post excerpt if it fits 155 characters, otherwise written separately. The admin warns at 60 and 155 (see `technical-seo-requirements.md`, section 12).
- **Blog listing page 2 and later (T08):** `Blog, page 2 | Bloodline` and `Blog, pagina 2 | Bloodline`; the description is the page 1 description. These pages are indexable with a self canonical (section 4 of the technical file).
- **Filtered states** (`/about-us/meet-the-team/?label=...`, `/case-studies/?service=...`, `/contact/?service=...`): the same title and description as the unfiltered page. Their canonical is the unfiltered page.
- **Blog index with no published post in its language:** title and description as in the table; the page is `noindex` and left out of the sitemap until the first post (strategy P19 rules).


## Check result (2026-12-15)

`meta_check.py` (kept with the other check scripts named in `worklog.md`) was run on this file and `keyword-map.md` after the last edit to either:

- Normal run: 52 rows checked, 0 findings, exit 0. It measures every title and description, compares each with its stated count, checks the ` | Bloodline` ending and the single `|`, dashes, quotes, characters outside plain text (only the Dutch letter e with an acute accent is allowed, in Dutch rows), promise words and figures, coverage of P01 to P19 and P21 to P25 in both languages, near-identical titles within a language, identical titles across languages, the stated row counts above, and the ID, language and URL sets of both files.
- Self-test: 20 cases, all passed, exit 0. The file as it stands passes; 16 known-bad copies each fail with their own finding (a title over 60, a wrong stated count, a description over 155, an em dash, a spaced hyphen, a curly quote, a second `|`, an unconfirmed figure, a promise word, an accented letter in an English row, the same title in both languages, a near-duplicate title, a dropped row, a wrong total, a URL that differs from the keyword map, a duplicate primary keyword); three argument errors exit 2.
- Control: the same check on a copy of this file with the 14 English rows that exist today filled with the current site's titles and descriptions: exit 1, 42 findings (16 dashes, 14 titles without the ` | Bloodline` form, 5 over-length strings, 3 promise words, 3 characters outside plain text, 1 curly quote).

## Change 2026-12-18 (QA round 1, finding QA-m5)

Six descriptions now equal the Meta description field of the matching copy file, which is the source for this round and what the site renders: P01 nl, P20-B3 en, P22 en, P22 nl, P25 en and P25 nl. Old and new text and the reason per row are in `worklog.md`, section 10. A comparison of all 52 rows with the copy files' Title and Meta description fields after the change: titles 52 of 52 and descriptions 52 of 52 equal. `meta_check.py` on this file: 52 rows, 0 findings, exit 0.
