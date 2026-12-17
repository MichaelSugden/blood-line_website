# Sitemap | Bloodline

Phase 1 strategy, 2026-12-15. For the developer's review by 2026-12-23.

Two sites are named in this file:
- **the current site**: bloodline.agency as it runs today on WordPress, captured in `00-intake/existing-site/`. It is used only to plan redirects and to reuse text.
- **the new site**: the rebuild on Replit described here.

Related files: `redirects.md` (the 24 current URLs), `page-requirements.md` (sections, content and fields per page), `user-journeys.md`, `worklog.md` (decisions and open questions Q1 to Q30).

## Fixed decisions this sitemap follows (developer, 2026-12-15)
- English and Dutch at launch. English is the default at the root on the current URL layout; Dutch lives under `/nl/` with Dutch slugs.
- The five labels are sections on one page (About), not a page each.
- Blog/news (index and article) and a team page with photos, filterable by label, are in scope.
- Out of scope: a page per label, the booking widget, e-commerce, client portal, the labels' own sites.
- The home page follows approved mockup V2 (`01-deliverables/design/single.html`, elements with the `v2` prefix). Its section order is listed in `page-requirements.md`, page P01, and is not changed here.

## Strategy decisions made here (each one is open to the developer's review)
- **S1. The six disciplines get one page each under `/services/`.** The brief allows "sections or pages". Pages are proposed because (1) the SEO keyword map for two languages needs a landing URL per discipline, and an in-page section cannot carry its own title, description or ranking; (2) case study tags and the contact form already point at single disciplines, and a tag that lands on its own page is the "one discipline" journey; (3) services are already an admin content type, so this is one template filled six times, not six designs. The overview keeps one teaser per discipline with the current anchor ids, so old links such as `/services/#technology` still land on the right block. Cost: 6 extra pages per language (12 in total) and two disciplines that have no case study yet (Flexible Development and Collaborative Consulting, see Q8). **Fallback if the developer prefers sections:** remove rows P03 to P08; the service records and the overview stay as they are, and the counts below drop by 6 per language.
- **S2. The label sections live on About (`/about-us/`).** The current About page already holds the five label descriptions (with location and discipline), so the sections reuse existing text, and the `/agency/` redirects land there.
- **S3. Blog at `/blog/` in both languages** (`/blog/` and `/nl/blog/`, the word is the same in Dutch). The nav label ("Blog", "News" or "Insights") is a copy decision (Q19).
- **S4. Booking URLs and labels.** `/book-a-meeting/` redirects to Contact. The approved V2 carries three booking buttons ("Book a call" in the header and the menu drawer, "Book a meeting" in the closing section). They point at `/contact/`; their wording is Q2.

## Page list

Template codes are defined below the table. "Managed" means the content comes from the admin panel (content types in `page-requirements.md`, section "Content types and fields"). "Fixed" means fixed page copy, written by the copywriter and approved, not editable in the admin panel (see Q24).

| ID | Page | English URL | Dutch URL (proposed) | Parent | Template | Content |
|---|---|---|---|---|---|---|
| P01 | Home | `/` | `/nl/` | none | T01 Home | Fixed copy, plus managed: labels, locations, client logos, case studies, team count |
| P02 | Services overview | `/services/` | `/nl/diensten/` | Home | T02 Services overview | Fixed intro, plus managed: services |
| P03 | Strategic Growth & Brand Strategy | `/services/brand-strategy/` | `/nl/diensten/merkstrategie/` | Services | T03 Service | Managed: service record, case studies, labels |
| P04 | Performance & Digital Marketing | `/services/performance-marketing/` | `/nl/diensten/performance-marketing/` | Services | T03 Service | as P03 |
| P05 | Content & Creative Production | `/services/content-production/` | `/nl/diensten/contentcreatie/` | Services | T03 Service | as P03 |
| P06 | Technology, Data & Conversion | `/services/technology-data-conversion/` | `/nl/diensten/technologie-data-conversie/` | Services | T03 Service | as P03 |
| P07 | Flexible Development & Offshore Delivery | `/services/offshore-development/` | `/nl/diensten/offshore-development/` | Services | T03 Service | as P03 |
| P08 | Collaborative Consulting | `/services/marketing-consultancy/` | `/nl/diensten/marketingadvies/` | Services | T03 Service | as P03 |
| P09 | About the group (with the five label sections) | `/about-us/` | `/nl/over-ons/` | Home | T04 About | Fixed copy, plus managed: labels, locations |
| P10 | Meet the team | `/about-us/meet-the-team/` | `/nl/over-ons/team/` | About | T05 Team | Fixed intro, plus managed: team members, labels |
| P11 | Case studies | `/case-studies/` | `/nl/cases/` | Home | T06 Case study index | Fixed intro, plus managed: case studies, services |
| P12 to P18 | Case study detail (7 existing) | `/case-study/<current slug>/` (kept, see `redirects.md` note A) | `/nl/cases/<client>/` (for example `/nl/cases/foravida/`) | Case studies | T07 Case study | Managed: case study record |
| P19 | Blog index | `/blog/` | `/nl/blog/` | Home | T08 Blog index | Fixed intro, plus managed: blog posts |
| P20 | Blog article (one per post) | `/blog/<slug>/` | `/nl/blog/<slug>/` | Blog | T09 Blog article | Managed: blog post record |
| P21 | Contact | `/contact/` | `/nl/contact/` | Home | T10 Contact | Fixed copy, plus managed: locations, services (form options) |
| P22 | Thank you | `/thank-you/` | `/nl/bedankt/` | Contact | T11 Thank you | Fixed copy; noindex |
| P23 | Privacy policy | `/privacy-policy/` | `/nl/privacybeleid/` | Home (footer) | T12 Legal | Fixed copy supplied by the client (register item 10) |
| P24 | Terms of service | `/terms-of-service/` | `/nl/voorwaarden/` | Home (footer) | T12 Legal | as P23; which document this is, is Q12 |
| P25 | Page not found (404) | none (any unknown path; answers HTTP 404) | none (unknown path under `/nl/`) | none | T13 404 | Fixed copy |

The seven case study rows, client and current slug:

| ID | Client | English URL (kept) | Dutch URL (proposed) |
|---|---|---|---|
| P12 | Viatu | `/case-study/viatu-ux-researcher-and-designer/` | `/nl/cases/viatu/` |
| P13 | Admyt | `/case-study/admyt-product-design-management-consultant/` | `/nl/cases/admyt/` |
| P14 | Woonenzo | `/case-study/woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization/` | `/nl/cases/woonenzo/` |
| P15 | ForaVida | `/case-study/foravida/` | `/nl/cases/foravida/` |
| P16 | NIBC | `/case-study/nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy/` | `/nl/cases/nibc/` |
| P17 | Jack Link's | `/case-study/jack-links-case-study/` | `/nl/cases/jack-links/` |
| P18 | Indeed | `/case-study/indeed-case-study/` | `/nl/cases/indeed/` |

Every Dutch slug above is a proposal; the SEO specialist confirms each one against the Dutch keyword map (5 to 8 January). Slugs are not part of the launch shape fixed on 2026-12-18 (the `/nl/` layout is); see Q4.

## Templates

| Code | Template | Used by |
|---|---|---|
| T01 | Home | P01 |
| T02 | Services overview | P02 |
| T03 | Service (discipline) | P03 to P08 |
| T04 | About, with label sections | P09 |
| T05 | Team grid with label filter | P10 |
| T06 | Case study index with discipline filter | P11 |
| T07 | Case study detail | P12 to P18 |
| T08 | Blog index | P19 |
| T09 | Blog article | P20 |
| T10 | Contact with form | P21 |
| T11 | Thank you | P22 |
| T12 | Legal text page | P23, P24 |
| T13 | 404 | P25 |

13 templates, counted from the table above.

## Page count per language

Counted from the page list: rows P01 to P11 are 11 pages, P12 to P18 are 7, P19 is 1, P21 to P24 are 4, so **23 addressable pages per language**, plus the 404 template (P25) and the blog articles (P20, one per published post).

| | English | Dutch |
|---|---|---|
| Fixed and listing pages (P01, P02, P09, P10, P11, P19, P21 to P24) | 10 | 10 |
| Service pages (P03 to P08) | 6 | 6 |
| Case study pages (P12 to P18) | 7 | 7 |
| **Addressable pages** | **23** | **23** |
| 404 | 1 template | same template, Dutch copy |
| Blog articles at launch | proposal: 3 (Q18) | proposal: 3, the same posts translated (Q18) |
| **Total at launch with the blog proposal** | **26 + 404** | **26 + 404** |

With fallback S1 (sections instead of service pages): 17 addressable pages per language, 20 with three posts.

## Hierarchy

```
/                                   Home (P01)
  /services/                        Services overview (P02)
    /services/<discipline>/         6 service pages (P03 to P08)
  /about-us/                        About, label sections #aspen-digital #bloodline-apps #digitl-sky #vandenbusken #rank-monitor (P09)
    /about-us/meet-the-team/        Team (P10)
  /case-studies/                    Case study index (P11)
  /case-study/<slug>/               7 case studies (P12 to P18), breadcrumb parent is /case-studies/
  /blog/                            Blog index (P19)
    /blog/<slug>/                   Articles (P20)
  /contact/                         Contact (P21)
    /thank-you/                     Thank you (P22), breadcrumb parent is /contact/, not in navigation
  /privacy-policy/                  (P23)
  /terms-of-service/                (P24)

/nl/                                Same tree with Dutch slugs; the case studies nest under /nl/cases/
```

English case studies keep their current flat path (`/case-study/<slug>/`) beside the index (`/case-studies/`); their logical parent for breadcrumbs is the index.

## Language rules that shape the sitemap
- Every page in the list exists in both languages at launch, except blog posts, which may exist in one language only (Q18).
- A Dutch page never shows English text as a fallback. A record with no Dutch content is not published in Dutch (no Dutch URL, not in the Dutch index, not in the Dutch XML sitemap). The same holds the other way round.
- Each pair of language versions points at the other with hreflang, and the language switch links to the counterpart page. If there is no counterpart (a post in one language only), the switch goes to the other language's blog index.
- Section ids (anchors) are the same in both languages: `aspen-digital`, `bloodline-apps`, `digitl-sky`, `vandenbusken`, `rank-monitor` on About; the home and services anchors listed in `page-requirements.md`.

## Navigation

The approved V2 header and footer are the base. Additions needed for the decisions above are marked **proposed addition** and need the developer's yes, because they change the approved design (Q1, Q20, Q21).

### Main navigation (header and menu drawer)

| Order | English label | English target | Dutch label (proposed, copywriter confirms) | Dutch target |
|---|---|---|---|---|
| 1 | Home | `/` | Home | `/nl/` |
| 2 | Services | `/services/` | Diensten | `/nl/diensten/` |
| 3 | Case Studies | `/case-studies/` | Cases | `/nl/cases/` |
| 4 | About | `/about-us/` | Over ons | `/nl/over-ons/` |
| 5 | Meet the team | `/about-us/meet-the-team/` | Team | `/nl/over-ons/team/` |
| 6 | Contact | `/contact/` | Contact | `/nl/contact/` |
| CTA button | "Book a call" in V2 (wording is Q2) | `/contact/` | Dutch wording follows Q2 | `/nl/contact/` |
| Icon | LinkedIn | `https://www.linkedin.com/company/bloodline-agency` | LinkedIn | same |
| Proposed addition | Language switch "EN / NL" | counterpart page | same | counterpart page |

The Services item does not get a dropdown: V2 has none, and the overview lists all six disciplines. The blog is not in the main navigation at launch unless the developer decides otherwise (Q20).

### Footer

| Column | English (V2) | Dutch (proposed) | Targets |
|---|---|---|---|
| Brand | Logo and tagline "One team of specialists, connected by one Bloodline." | Dutch tagline by the copywriter | Logo to `/` or `/nl/` |
| Legal | Privacy Policy, Terms of service, LinkedIn | Privacybeleid, Voorwaarden, LinkedIn | P23, P24, LinkedIn |
| Legal, proposed addition | Cookie settings (reopens the consent banner, Q21) | Cookie-instellingen | no URL, opens the banner |
| Quick links | Home, Services, Case Studies, About, Meet the team, Contact | Home, Diensten, Cases, Over ons, Team, Contact | as main navigation |
| Quick links, proposed addition | Blog | Blog | P19, shown only when that language has at least one published post (Q20) |
| Get in touch | info@bloodline.agency (`mailto:info@bloodline.agency`), Monday to Friday, 9:00 to 17:00 | same email; maandag tot en met vrijdag, 9:00 tot 17:00 | mailto |
| Copyright | "(c) 2026 Bloodline. All rights reserved." in V2 | Dutch equivalent | The year is generated, not typed |

### Links in approved V2 that need a destination

Every link in V2 is a placeholder (`#`) or an in-page anchor, because the mockup is a single file. The table classifies each one, read from `single.html` lines 693 to 875.

| V2 element | V2 href | Becomes |
|---|---|---|
| Logo | `#v2` | `/` (or `/nl/`) |
| Main nav and drawer: Home, Services, Case Studies, About, Meet the team, Contact | `#v2`, `#` | Page URLs in the navigation table above |
| Header and drawer "Book a call" | `#` | `/contact/` (wording Q2) |
| Hero chip "Our labels" | `#v2-labels` | Stays an in-page anchor to the home labels section (`#labels`) |
| Hero chip "Case studies" | `#v2-cases` | Stays an in-page anchor to the home cases section (`#cases`) |
| Hero button "Connect with our team" | `#` | `/contact/` |
| Hero link "Get to know us" | `#v2-family` | Stays an in-page anchor (`#family`) |
| "Meet the team" link in the family section | `#` | `/about-us/meet-the-team/` |
| Five label cards | the labels' external sites | Approved as external links. Recommendation: link each card to its About section (`/about-us/#<label>`) and keep the external link inside that section, so the home page keeps visitors on the group site (Q7). Default until answered: as approved |
| Six case study cards | `#` | Their case study pages |
| Closing "Contact us" | `#` | `/contact/` |
| Closing "Book a meeting" | `#` | `/contact/` (wording Q2) |
| Closing and footer email | `mailto:info@bloodline.agency` | Unchanged (fixes defect 1) |
| Footer Privacy Policy, Terms of service | `#` | P23, P24 (fixes defect 2) |

Pages with no link in V2: the six service pages (reached from the overview, case study tags and the contact form), the blog (Q20), Thank you (reached by form submit only) and 404. All other pages in the list are linked from the header or the footer.
