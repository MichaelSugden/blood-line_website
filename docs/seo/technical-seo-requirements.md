# Technical SEO requirements | Bloodline

Phase 2 SEO, 2026-12-15. For the builder (app-builder) and the build plan. Build route: Replit full-stack, public pages server rendered per request by Express with Vite SSR, redirects in a PostgreSQL table applied before routing (`01-deliverables/architecture/stack-decision.md`, sections 3, 7 and 8; `data-model.md`, sections 3 and 4). Keyed to strategy page IDs (P01 to P25) and template codes (T01 to T13).

**One owner for every SEO surface.** This site has no SEO plugin: the site server builds the `<head>` (title, description, canonical, hreflang, robots, Open Graph, JSON-LD), the XML sitemaps, `robots.txt` and the redirects, from the database and `lib/i18n/routes.ts`. Nothing else may write any of them (no second library, no client-side head manager that changes them after hydration). The developer asked for these indexing rules in the Phase 2 brief of 2026-12-15.

Every acceptance check in this file pairs a removal ("0 of X") with a floor the correct site must still clear, and names the known-bad state that makes it fail.

## 1. URL rules

- **Origin:** `https://bloodline.agency` (apex, as today). Built from `SITE_URL`, never from the `Host` header.
- **Form:** lowercase; words joined by single hyphens; letters a to z and digits only (`^[a-z0-9]+(?:-[a-z0-9]+)*$` per segment, as in `data-model.md`); every page URL ends with `/`. No dates, years, counts or language words inside English slugs; no stop words unless the phrase needs them (`verschil-seo-en-sea`).
- **English** is at the root on the current layout; **Dutch** is under `/nl/` with Dutch slugs. The Dutch home is `/nl/` (with the slash). Route prefixes: `/services/` and `/nl/diensten/`, `/case-study/` (items) beside `/case-studies/` (index) and `/nl/cases/` (index and items), `/blog/` and `/nl/blog/`, `/about-us/` and `/nl/over-ons/`.
- **The URL list** is the URL column of `metadata.md` (52 rows: 26 English, 26 Dutch). It includes five slug changes proposed to the strategy (`keyword-map.md`, section 6): P05 Dutch, P07 both languages, P08 both languages. If the developer rejects one, only that row's URL changes.
- **Item slugs** (services, case studies, posts) come from the database per language; a slug change on a published translation creates a 301 from the old URL in the same transaction (architecture, already decided). The new rule here: a slug may never be changed to a value that is a source in the redirect table (it would be shadowed, see section 2.1).
- **Reserved first segments** (a page slug may not use them): `nl`, `admin`, `api`, `media`, `services`, `diensten`, `case-study`, `case-studies`, `cases`, `blog`, `sitemap.xml`, `robots.txt`, plus the first segment of every redirect source in section 2.4 (`agency`, `company`, `team-member`, `category`, `author`, `book-a-meeting`, `why-us`, `home`). Derive the list at check time from the routes file and the redirects table; do not type it.
- **Query strings** never create an indexable URL. Recognised parameters: `label` on P10, `discipline` on P11 (the architecture file says `service`; the name must be settled, open question SEO-Q6), `service` on P21. Every other parameter (`utm_*`, `gclid`, `fbclid`, `s`, `p`, `attachment_id`) is ignored for rendering and dropped from the canonical.
- **Blog pagination:** `/blog/page/2/` and `/nl/blog/page/2/` (path form, crawlable links). Page 1 has no `/page/1/` URL; a request for it answers 301 to the index.
- **Case:** a request with uppercase letters in the path answers 301 to the lowercase path (one hop, combined with the other rules in 2.1).

## 2. Redirects

### 2.1 Order of operations (one hop, always)

The redirect middleware runs before routing and returns at most one 301 per request. It builds the final URL in this order and redirects once if it differs from the request:

1. **Host and protocol:** `http` to `https`; `www.bloodline.agency` and the `*.replit.app` address (after cut-over) to `https://bloodline.agency`.
2. **Path normalisation for lookup:** lowercase; add the trailing slash, **except** for paths with a file extension (`.xml`, `.txt`, `.ico`, `.png`, `.webp`, `.avif`, `.jpg`, `.svg`, `.js`, `.css`, `.woff2`) and for `/media/` keys. The architecture's normaliser adds the slash to every path; without this exception the five old sitemap file rows below never match (open question SEO-Q7).
3. **Table lookup** on the normalised path (query and fragment dropped from the match). A hit returns 301 to the row's target, with the host and protocol of step 1 already applied. A miss continues.
4. **Code-level rules** (2.3).
5. **Canonical form:** if the normalised URL differs from the request (case, slash, host), 301 to it.
6. **Routing.** Unknown paths render P25 with status 404.

Example: `http://www.bloodline.agency/Why-Us` answers one 301 to `https://bloodline.agency/about-us/`, not three.

### 2.2 Rules carried over from the architecture
Saving a rule resolves chains and rejects loops and sources that are live pages; every hit increments `hits` and `last_hit_at`; a published slug change writes a `slug_change` row. Added here: a rule whose target answers 404 or `noindex` is rejected at save, and the launch check (section 15) re-tests every target.

### 2.3 Code-level rules (not table rows)

| Request | Answer | Reason |
|---|---|---|
| `/wp-admin/*`, `/wp-login.php`, `/xmlrpc.php` | 410 | WordPress system paths (architecture) |
| `/feed/`, `/comments/feed/`, `/*/feed/` | 410 | No feed on the new site at launch (architecture lists `/feed/`; the other two added here) |
| `/wp-json/*` | 410 | Old REST API |
| `/wp-content/uploads/<path>` | 301 to the current `/media/` URL of the same file when a media row stores that legacy URL (`legacy` URL kept by `import-media.ts`), otherwise 410 | Keeps image search and old shared images (LinkedIn posts, Open Graph) working for every migrated image; non-migrated files are gone on purpose (open question SEO-Q19) |
| any path with uppercase letters | 301 to the lowercase path | One canonical form |
| a page path without the trailing slash | 301 to the slash form | Current convention |

### 2.4 Final redirect table

**How it was counted.** Every row comes from a captured source, built by `gen_redirects.py` and checked by `redirect_check.py` (both in the scratch folder named in `worklog.md`), which re-derives the expected sources independently:

- **A (24 rows):** the 24 URLs of the current sitemap: the 24 `url` values in `00-intake/existing-site/site-data.json` (strategy `redirects.md`, rows 1 to 24, accepted unchanged: 14 keep, 10 x 301).
- **B (43 rows):** the `link` of every record in `rest/team-member.json`; 29 of them are linked from the captured `/company/` pages (distinct `/team-member/` links in `site-data.json`: 10 + 10 + 9 on page 1 of the three archives), so they are public. Each lands on the team page filtered to the member's company term.
- **C (3 rows):** paged `/company/` archives. The captures show 10 names on page 1 with a "Next" link; with the term counts in `rest/company.json` (Aspen Digital 11, Digitl Sky 23, vandenbusken 9) that gives Aspen Digital page 2 and Digitl Sky pages 2 and 3. Page 3 is derived, not captured.
- **D (1 row):** `rest/categories.json` (`/category/uncategorised/`, 0 posts).
- **E (1 row):** the author URL printed in the current JSON-LD on 9 of the 24 captured pages.
- **F (1 row):** the WordPress front page slug from `rest/pages.json` (`/home/`), which WordPress answers with a redirect to `/`.
- **G (5 rows):** the plugin's sitemap files (index plus one per content group of the captured sitemap: pages, case studies, agency, company), named by the plugin's pattern. Derived, not captured; harmless if one never existed.

Not in the table, with the reason: attachment pages (the 194 media records; the plugin redirects them to their parent by default, and an unknown path answers 404), `?p=`, `?s=` and `?attachment_id=` on the home page (query strings are ignored and the home canonical is `/`), and Dutch URLs (the current site has none, strategy note C). The status of the B to G addresses on the current site was not fetched (the site is captured and was not fetched again); a row for an address that never answered costs nothing.

**Proof that the count check works.** `redirect_check.py` in its self-test mode runs 12 cases against this file and exits 0 only when every case behaves: the file as it stands must pass; 10 known-bad copies must each fail for their own reason (a dropped team-member row, a dropped sitemap row, a dropped row with the total line left unchanged, a duplicated row, a chain, a wrong label filter, a target that is not a page of the new site, a misspelt anchor, a kept URL that moved, a wrong total); and a mistyped argument must exit 2. A copy of this file with one row deleted on disk was also run through the normal mode: exit 1, three findings (missing source, numbering, total). Results recorded in `worklog.md`.

**Total: 78 rows: 14 keep, 64 x 301, 0 x 410.**

| # | Group | Current URL | Action | Target on the new site | Note |
|---|---|---|---|---|---|
| 1 | A sitemap | `/` | keep | `/` | Home |
| 2 | A sitemap | `/services/` | keep | `/services/` | Overview; service pages are children |
| 3 | A sitemap | `/about-us/` | keep | `/about-us/` | Now holds the five label sections |
| 4 | A sitemap | `/about-us/meet-the-team/` | keep | `/about-us/meet-the-team/` | Team grid with label filter |
| 5 | A sitemap | `/case-studies/` | keep | `/case-studies/` | Index with discipline filter |
| 6 | A sitemap | `/contact/` | keep | `/contact/` | Form, locations, email |
| 7 | A sitemap | `/book-a-meeting/` | 301 | `/contact/` | Booking widget out of scope |
| 8 | A sitemap | `/thank-you/` | keep | `/thank-you/` | Kept, becomes noindex |
| 9 | A sitemap | `/why-us/` | 301 | `/about-us/` | Empty page today |
| 10 | A sitemap | `/case-study/viatu-ux-researcher-and-designer/` | keep | `/case-study/viatu-ux-researcher-and-designer/` | Slug kept (Q14) |
| 11 | A sitemap | `/case-study/admyt-product-design-management-consultant/` | keep | `/case-study/admyt-product-design-management-consultant/` | Slug kept (Q14) |
| 12 | A sitemap | `/case-study/woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization/` | keep | `/case-study/woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization/` | Slug kept (Q14) |
| 13 | A sitemap | `/case-study/foravida/` | keep | `/case-study/foravida/` | Clean slug |
| 14 | A sitemap | `/case-study/nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy/` | keep | `/case-study/nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy/` | Slug kept (Q14) |
| 15 | A sitemap | `/case-study/jack-links-case-study/` | keep | `/case-study/jack-links-case-study/` | Slug kept (Q14) |
| 16 | A sitemap | `/case-study/indeed-case-study/` | keep | `/case-study/indeed-case-study/` | Slug kept (Q14) |
| 17 | A sitemap | `/agency/aspen-digital/` | 301 | `/about-us/#aspen-digital` | Empty label page |
| 18 | A sitemap | `/agency/bloodline-apps/` | 301 | `/about-us/#bloodline-apps` | Empty label page |
| 19 | A sitemap | `/agency/digitl-sky/` | 301 | `/about-us/#digitl-sky` | Empty label page |
| 20 | A sitemap | `/agency/rank-monitor/` | 301 | `/about-us/#rank-monitor` | Empty label page |
| 21 | A sitemap | `/agency/vandenbusken/` | 301 | `/about-us/#vandenbusken` | Empty label page |
| 22 | A sitemap | `/company/aspen-digital/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Thin team archive |
| 23 | A sitemap | `/company/digitl-sky/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Thin team archive |
| 24 | A sitemap | `/company/vandenbusken/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Thin team archive |
| 25 | B team-member | `/team-member/rosa/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 26 | B team-member | `/team-member/tayla/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 27 | B team-member | `/team-member/michael/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 28 | B team-member | `/team-member/tiaan/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 29 | B team-member | `/team-member/cara/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 30 | B team-member | `/team-member/jolene/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 31 | B team-member | `/team-member/cindy/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 32 | B team-member | `/team-member/chloe/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 33 | B team-member | `/team-member/jean-claude/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 34 | B team-member | `/team-member/keagan/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 35 | B team-member | `/team-member/andrew/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 36 | B team-member | `/team-member/leecha/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 37 | B team-member | `/team-member/kayleigh/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 38 | B team-member | `/team-member/brian/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 39 | B team-member | `/team-member/ezekiel/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 40 | B team-member | `/team-member/zenande/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 41 | B team-member | `/team-member/nakita/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 42 | B team-member | `/team-member/chandre/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 43 | B team-member | `/team-member/michaela/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 44 | B team-member | `/team-member/dylan/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 45 | B team-member | `/team-member/vaughan/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 46 | B team-member | `/team-member/courtney/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 47 | B team-member | `/team-member/sisipho/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 48 | B team-member | `/team-member/alexi/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | Member record; label from the REST company term |
| 49 | B team-member | `/team-member/sanne/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 50 | B team-member | `/team-member/roger/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 51 | B team-member | `/team-member/rick-de-bie/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 52 | B team-member | `/team-member/kaj/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 53 | B team-member | `/team-member/justen/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 54 | B team-member | `/team-member/jory/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 55 | B team-member | `/team-member/johannes/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 56 | B team-member | `/team-member/jeroen/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 57 | B team-member | `/team-member/bart-hilferink/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 58 | B team-member | `/team-member/bart-rinsma/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Member record; label from the REST company term |
| 59 | B team-member | `/team-member/rijk/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 60 | B team-member | `/team-member/rick/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 61 | B team-member | `/team-member/merel/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 62 | B team-member | `/team-member/marjolein/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 63 | B team-member | `/team-member/jan/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 64 | B team-member | `/team-member/margret/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 65 | B team-member | `/team-member/ilias/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 66 | B team-member | `/team-member/lars/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 67 | B team-member | `/team-member/arnout/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | Member record; label from the REST company term |
| 68 | C paged archive | `/company/aspen-digital/page/2/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | 11 members, 10 per page |
| 69 | C paged archive | `/company/digitl-sky/page/2/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | 23 members, 10 per page |
| 70 | C paged archive | `/company/digitl-sky/page/3/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | 23 members, 10 per page |
| 71 | D category | `/category/uncategorised/` | 301 | `/blog/` | 0 posts in it |
| 72 | E author | `/author/mike/` | 301 | `/about-us/meet-the-team/` | Author URL printed in the current JSON-LD |
| 73 | F front page slug | `/home/` | 301 | `/` | WordPress front page slug |
| 74 | G sitemap file | `/sitemap_index.xml` | 301 | `/sitemap.xml` | Old sitemap file name |
| 75 | G sitemap file | `/page-sitemap.xml` | 301 | `/sitemap.xml` | Old sitemap file name |
| 76 | G sitemap file | `/case-study-sitemap.xml` | 301 | `/sitemap.xml` | Old sitemap file name |
| 77 | G sitemap file | `/agency-sitemap.xml` | 301 | `/sitemap.xml` | Old sitemap file name |
| 78 | G sitemap file | `/company-sitemap.xml` | 301 | `/sitemap.xml` | Old sitemap file name |

Rows A17 to A21 target a fragment; browsers follow it, search engines treat the target as `/about-us/`, so the five label section ids must never change once live. Rows with `?label=` land on a server-rendered filtered list whose canonical is `/about-us/meet-the-team/` (section 4).

**Acceptance (launch day, on the `*.replit.app` address before cut-over and on production after):** every source in the table answers exactly one 301 to its target, and the target answers 200 (or the keep row answers 200 itself). Floor: the number of sources tested equals the table's row count (78), so a test list with a missing row fails. Known bad: the current live site answers 200 on the B and E rows' sources or 404, never a 301 to these targets.

## 3. hreflang and x-default

- **Values:** `en` and `nl` (language only: the English pages serve the Netherlands and South Africa, the Dutch pages serve the Netherlands and Flanders), plus `x-default`.
- **Where:** as `<link rel="alternate" hreflang="..." href="...">` in the `<head>` of both pages of a pair, each page listing itself and its counterpart, with absolute canonical URLs. The same set goes into both XML sitemaps (section 6).
- **Which pages:** only a page that is published, indexable and canonical in both languages. At launch: 22 page pairs (the 23 addressable pages per language minus Thank you, which is `noindex`) plus post B1 = **23 pairs**. The strategy's defect 7 floor counted 23 pages "plus posts in both" including Thank you; this rule excludes `noindex` pages, so the floor becomes 22 pages plus posts published in both languages.
- **x-default** points at the English URL of the pair and appears only on pairs. Not on single-language pages.
- **One-language blog posts:** no hreflang tags at all, and no `x-default`. A Dutch-only post must not carry an `x-default` pointing to an English page that does not exist; `data-model.md` section 3 says "plus `x-default` pointing to English" for every page, which is wrong for single-language posts and must be read with this rule (open question SEO-Q8).
- **Never on:** Thank you, 404, a blog index with no post in its language, filtered states (`?label=`, `?service=`), blog pages 2 and later (page 2 in English and page 2 in Dutch list different posts, so they are not equivalents), any `noindex` page, and every page on a non-indexable environment.
- **Language switch** (visible link): goes to the counterpart; with no counterpart it goes to the other language's blog index (strategy rule). The link carries `hreflang` and `lang` attributes of its target language.
- **`<html lang>`:** `en` or `nl`. **`og:locale`:** `en_GB` (as today) or `nl_NL`; `og:locale:alternate` only on pairs.

Acceptance: on every page, the hreflang set is either empty or exactly {en, nl, x-default}, each `href` answers 200, is self-canonical and links back (reciprocal). Floor: the number of pages carrying a set equals 2 x the number of published pairs (46 at launch). Known bad: a Dutch-only post with an `x-default` (fails the first rule); a build that drops the tags (fails the floor).

## 4. Canonical rules

- Every indexable page carries one `<link rel="canonical">` with the absolute, self-referencing URL: `SITE_URL` origin, lowercase path, trailing slash, no query, no fragment.
- A Dutch page canonicalises to itself, never to the English page (and the reverse).
- **Filtered and parameter states** (`?label=` on P10, `?service=` on P11 and P21, tracking parameters anywhere): canonical to the clean URL. No `noindex` on them: the filtered list is a subset of the canonical page, a canonical is the right signal, and adding `noindex` would contradict it. They are never in the sitemap and never in hreflang.
- **Blog pages 2 and later:** self-referencing canonical (not page 1), indexable, in no sitemap.
- **Case study English slugs** stay as they are; their canonical is the kept URL.
- `noindex` pages (Thank you) may carry a self canonical; the 404 page carries none.
- On a non-indexable environment the canonical is still built from `SITE_URL`, which is the environment's own address until cut-over.

Acceptance: one canonical per indexable page, equal to the requested clean URL. Floor: every indexable published page (48 at launch, 24 per language) has exactly one. Known bad: a canonical built from the `Host` header on the `*.replit.app` address after cut-over.

## 5. Robots, noindex and environments

**Meta robots per page type** (and the same value as an `X-Robots-Tag` header):

| Page | Robots |
|---|---|
| Every indexable page | `index, follow, max-image-preview:large` (as today) |
| P22 Thank you (`/thank-you/`, `/nl/bedankt/`) | `noindex, follow` (fixes strategy N1); not in the sitemap; not linked in navigation |
| P25 404 | status 404; `noindex` meta as a second signal |
| P19 blog index with no post in its language | `noindex, follow`; out of the sitemap; not linked from the footer (strategy P19 rule) |
| Filtered team, case study and contact states | indexable, canonical to the clean URL (section 4) |
| `/admin/*` | `noindex, nofollow` header on every response, login required |
| `/api/*` | `noindex` header |
| `/media/*` | indexable (images may appear in image search) |

**Environments.** `SITE_INDEXABLE` (architecture) drives one switch:

- `false` (the development workspace and the production deployment on its `*.replit.app` address before cut-over): every response carries `X-Robots-Tag: noindex, nofollow` and the meta robots says the same; `robots.txt` **allows** crawling and has no `Sitemap` line; `/sitemap.xml` answers 404. A crawler blocked by `Disallow: /` can never read the `noindex`, and a blocked URL linked from elsewhere can still be indexed. The architecture table lists `Disallow: /` for development; this rule replaces it (open question SEO-Q9).
- `true` (production on `bloodline.agency` after cut-over): the per-page values in the table above.

**`robots.txt` on production:**

```
User-agent: *
Disallow: /admin/
Disallow: /api/

Sitemap: https://bloodline.agency/sitemap.xml
```

Query strings are not blocked in `robots.txt` (blocking them would stop crawlers from seeing the canonical of filtered states).

Acceptance: on production, 0 indexable pages carry `noindex` and Thank you plus the 404 carry it. Floor: every sitemap URL (48 at launch) answers 200 without `noindex`. Known bad: the pre-cut-over deployment (every page `noindex`) fails the floor, which is why the launch checks run after `SITE_INDEXABLE=true`.

## 6. XML sitemaps (one per language)

- `/sitemap.xml` is a sitemap index listing `/sitemap-en.xml` and `/sitemap-nl.xml`. Built per request from the database (small), `Content-Type: application/xml`, with an ETag.
- Each language file lists every published, indexable, canonical page of that language: `<loc>` (absolute), `<lastmod>` (date of the last content change of that page in that language: the translation row's `updated_at`, or for fixed pages the date of the copy release that changed them; never the request time), and, for pairs only, `xhtml:link` alternates for `en`, `nl` and `x-default`. No `priority` or `changefreq` (search engines ignore them).
- **Left out:** Thank you, 404, filtered and parameter states, blog pages 2 and later, unpublished translations, a blog index with no post in its language, redirect sources, `/admin/`, `/api/`, media files.
- **At launch:** 24 English entries (22 indexable pages plus posts B1 and B3) and 24 Dutch entries (22 plus B1 and B2).
- After cut-over, submit `https://bloodline.agency/sitemap.xml` in Search Console (domain property, verified by DNS before cut-over; register item 13). The five old sitemap file names redirect to it (rows G).

Acceptance: every `<loc>` answers 200, is self-canonical and not `noindex`. Floor: each file's entry count equals the number of indexable published pages in that language, computed from the database (24 and 24 at launch). Known bad: a sitemap that still lists `/thank-you/` (fails the first part), a sitemap built from a static list that misses a new post (fails the floor).

## 7. Structured data (JSON-LD) per template

One `<script type="application/ld+json">` per page holding one `@graph`. Built by the server from the same fields as the visible page; the less-than character is escaped in the JSON output so the text cannot close the script tag. No figures that register item 9 has not confirmed, no ratings, no reviews, no opening hours (the two countries are in different time zones and the hours have no zone), no addresses (no office address is confirmed), no telephone, no `SearchAction` (there is no site search; the current site prints one pointing at `/?s=`).

**Identifiers:** `https://bloodline.agency/#organization`, `https://bloodline.agency/#website` (shared by both languages), and per page `<page URL>#webpage`, `#breadcrumb`, `#service`, `#article`.

**On every page (except the 404):**

- `Organization` (`#organization`): `name` "Bloodline", `alternateName` "Bloodline Group", `url`, `logo` (an `ImageObject` of a raster logo at least 112 px square, legible on a white background, from the SVG of register item 6), `email` "info@bloodline.agency", `contactPoint` (`contactType` "sales", `email`, `availableLanguage` ["en", "nl"]), `areaServed` (Netherlands, Belgium, Luxembourg, South Africa: the markets decided 2026-12-15), `sameAs` (the LinkedIn company URL, only after it has been opened in a browser alongside a made-up company URL on the same platform as a control, before launch; open question SEO-Q10). The five labels are **not** attached with `subOrganization` until the client confirms that the group owns them (open question SEO-Q4); until then they appear only on About (below).
- `WebSite` (`#website`): `name` "Bloodline", `url`, `inLanguage` ["en", "nl"], `publisher` the organization.
- `WebPage` (or the subtype below) (`#webpage`): `name` equal to the page title, `description` equal to the meta description, `url`, `inLanguage` ("en" or "nl"), `isPartOf` the website, `breadcrumb` where there is one.

**Per template:**

| Template | Page type | Extra nodes |
|---|---|---|
| T01 Home | `WebPage`, `about` the organization | none |
| T02 Services overview | `CollectionPage` | `mainEntity`: an `ItemList` of the six service page URLs in order |
| T03 Service | `WebPage` | `Service` (`#service`): `name` (service name in the page language), `description` (meta description), `provider` the organization, `areaServed` as the organization, `url` |
| T04 About | `AboutPage`, `about` the organization | five `Organization` nodes for the labels (`@id` `https://bloodline.agency/#label-<anchor id>`), each with `name` and `url` (the label's own site), listed in the page's `mentions` |
| T05 Team | `WebPage` | none at launch (no person pages; consent is strategy Q17). Person nodes can be added once every shown person has consent recorded |
| T06 Case study index | `CollectionPage` | `mainEntity`: an `ItemList` of the case study URLs shown |
| T07 Case study | `WebPage` | `Article` (`#article`): `headline` (the H1), `description`, `image`, `datePublished`, `dateModified`, `author` and `publisher` the organization, `about` an `Organization` with the client name, `inLanguage`. No result figures until register item 9 confirms them |
| T08 Blog index | `CollectionPage` | `mainEntity`: an `ItemList` of the post URLs on that page |
| T09 Blog post | `WebPage` | `BlogPosting` (`#article`): `headline`, `description`, `image`, `datePublished`, `dateModified`, `inLanguage`, `publisher` the organization, `author` a `Person` (`name`, `jobTitle`, `worksFor` the organization) when the post has an author with consent recorded, otherwise the organization |
| T10 Contact | `ContactPage` | none (the organization's `contactPoint` covers it) |
| T11 Thank you | `WebPage` | none, no breadcrumb |
| T12 Legal | `WebPage` | none |
| T13 404 | none | none |

**`BreadcrumbList`** (`#breadcrumb`) on every page except Home, Thank you and 404, following the strategy hierarchy in the page language: for example Home > Services > Strategic Growth & Brand Strategy; English case studies use Home > Case studies > client name (their logical parent, though the path is `/case-study/`); Dutch: Home > Cases > client name. Item names are the navigation labels and page H1s in the page language.

Acceptance (parse the JSON, count nodes from the parsed graph, never by text search): every page except the 404 has exactly one `Organization` with `@id` `#organization`, one `WebSite`, one page node whose `name` equals the `<title>` and whose `description` equals the meta description; a T03 page has exactly one `Service`; T07 and T09 exactly one `Article` or `BlogPosting`; 0 `SearchAction`, 0 `openingHours`, 0 `aggregateRating`, 0 double-escaped entities (`&amp;amp;`). Floor: the node counts above are asserted as exact numbers, so a page with no JSON-LD fails. Known bad: the current site's graph (a `SearchAction`, an `Article`-type page graph and a `Person` for a login name) must fail; a graph with a stale `name` after a title edit must fail the mirror rule.

## 8. Open Graph and social

- `og:title` and `twitter:title` equal the title; `og:description` and `twitter:description` equal the description (one stored field each, see `metadata.md`).
- `og:type`: `article` on T07 and T09, `website` elsewhere. `og:url` equals the canonical. `og:site_name` "Bloodline".
- `og:image`: the page's `og_media_id`, else the case study card image (T07), else `site_settings.default_og_media_id`; 1200 x 630, under 300 KB, with `og:image:alt` equal to the image's alt text in the page language. `twitter:card` `summary_large_image`.
- On non-indexable environments these tags may stay (they are not indexing signals).

## 9. Heading structure

- **Exactly one `<h1>` per page, inside `<main>`.** It names the page's topic in the page language: the service name on T03 (strategy: discipline name), the case headline on T07, the post title on T09. Where the approved H1 does not contain the primary keyword (P03 "Strategic Growth & Brand Strategy" vs "brand strategy agency"; P08 "Collaborative Consulting" vs "marketing consultancy"), the keyword goes into the first H2 or the first paragraph, written naturally by the copywriter.
- **No skipped levels in `<main>`:** H2 for sections, H3 for items inside a section (process steps, label cards, case cards, service teasers). The current services page breaks this ("Activation & Growth" is an H2 among H4 steps).
- **Headings are titles, not styling.** Intro paragraphs, discipline lines under a label name, figures in the numbers block, eyebrows and button text are `<p>` or `<span>` with the heading style, never `<h2>` to `<h6>`. The current site marks a 300-character services intro as an H2 and the label discipline lines ("SEO & SEA") as H4.
- **Chrome:** the header and the menu drawer carry no headings; footer column titles may be headings, after `<main>`.
- **Both languages have the same heading outline** (the strategy's bilingual completeness check covers section counts).

Acceptance (parse `<main>` only): exactly 1 `<h1>`; 0 level jumps greater than one; 0 headings longer than 120 characters. Floor: each template has at least its required H2 count (T01 6, T02 3, T03 4, T04 4, T07 4, T09 1, others 0; the designer confirms these against the full design), so a page whose sections were flattened into paragraphs fails. Known bad: the captured current services page must fail (long H2, H2 after H4) and the current About page must fail the floor (2 H2s).

## 10. Internal linking map

Rules:
- Link text names the target in the page language, using its name or primary keyword ("brand strategy", "merkstrategie", "the NIBC case study"). Never a bare "read more" or "lees meer": on cards the title is the link.
- Links point at final URLs, never at a redirect source. Pages link within their own language; only the language switch and hreflang cross languages.
- No `nofollow` on internal links. Filter chips are plain links (`?label=...`).
- External links to the labels' sites are plain links (they are the group's own labels).

| From | Links to (in its own language) | Where on the page |
|---|---|---|
| Every page | P01, P02, P11, P09, P10, P21 (header); P23, P24, LinkedIn, and P19 when the language has a post (footer) | Header, menu drawer, footer |
| P01 Home | P12 to P18 shown on Home (case cards), P10 ("Meet the team"), P21 (hero and closing CTA); label cards (external by default, strategy Q7; an About section link keeps the visitor and the link value on the site, so from a search point of view Q7's recommended option is better); proposed: one text link to P02 in the "Built for integrated challenges" section (open question SEO-Q14, a change to the approved design) | Sections 2, 3, 7, 8 |
| P02 Services overview | P03 to P08 (each teaser, link text = service name); three case studies | Sections 2 and 4 |
| P03 to P08 Service | Related case studies (up to 3); each delivering label's About section (`/about-us/#<anchor>`); P21 with `?service=`; one or two sibling services where the copy connects them (P03 and P05; P04 and P06; P06 and P07; P08 to P02) | Sections 1, 5, 6, 7 |
| P09 About | P10 filtered per label; each label's own site; the service pages each label delivers (mapping is strategy Q9) | Label sections |
| P10 Team | each label's About section | Filter area or label headings |
| P11 Case studies | P12 to P18; each discipline tag to its service page | Cards |
| P12 to P18 Case study | Discipline tags to P03 to P08; labels involved to About sections; three more case studies; P21 | Sections 1, 6, 7, 8 |
| P19 Blog index | every post in its language | Cards |
| B1 post | P04, P16, P21 | Body |
| B2 post (Dutch) | P04, P15, P21 | Body |
| B3 post (English) | P07, P21 | Body |
| P21 Contact | P23 (privacy notice beside the form) | Form |
| P22 Thank you | P01, P11 | Body |
| P25 404 | P01, P02, P11, P21 | Body |

Acceptance (logged-out crawl of each language from its home page): 0 internal links whose target answers a redirect or 404; 0 internal links to the other language outside the switch. Floor: every indexable page in the sitemap is reached by at least one link from another indexable page in its language (0 orphans), and each service page has at least two inbound links from `<main>` areas (overview plus a case study or post). Known bad: an overview whose teasers lost their links leaves P03 to P08 with only the case tag links and fails the inbound floor for P07 and P08, which have no case study.

## 11. Image alt text (both languages)

- **Every `<img>` in `<main>` has an `alt` attribute.** Content images get a description of what the image shows and why it is there, in the page language, written for that language (not copied from English), 125 characters or fewer, no "image of" or "afbeelding van", no file names, no keyword lists, no claims or figures that are not in the page copy, no em dashes.
- **Decorative images** (background orbs, textures, icons beside a text label, a label logo inside a card whose heading names the label) have `alt=""` or are CSS backgrounds. This matches the strategy's defect 8 rule.
- **Client logos:** alt is the client name, the same in both languages (`Miele`, `ASICS`). Never a file name: the current site uses names like `Logo1-Medium`.
- **Label logos standing alone:** the label name (`Aspen Digital`).
- **Team photos:** "first name surname, role" in the page language (`Bart Rinsma, SEO specialist` / `Bart Rinsma, SEO-specialist`), only for people with consent recorded (strategy Q17).
- **Case study and post images:** describe the content (`Woonenzo product page shown on a laptop` / `Productpagina van Woonenzo op een laptop`). Text inside an image is repeated in the alt only if it is not in the page copy.
- **Header logo:** `Bloodline`. Icon-only links (LinkedIn) get an accessible name on the link (`Bloodline on LinkedIn` / `Bloodline op LinkedIn`) and an empty alt on the icon.
- **Admin:** publishing is blocked when an image used on the page has no alt in that language and is not marked decorative (architecture, already decided).

Acceptance: 0 `<img>` in `<main>` without an `alt` attribute; 0 alts containing a file extension or an underscore; 0 Dutch alts equal to the English alt of the same image except names on the allow-list (people, labels, clients). Floor: the number of images with non-empty alt equals the number of non-decorative images the page's records reference, and Home shows as many client logos with alt as are set to show. Known bad: the current home (empty alts, file-name alts) fails the first and second parts; a page that hides content images to pass fails the floor.

## 12. Admin fields and limits

- `meta_title` stores the **page part only**; the server appends ` | Bloodline`. The admin counter shows the full length. Publish is blocked above 60 characters for the full title and above 155 for `meta_description` (the data model warns at 60 and 160 and blocks at 70 and 200; open question SEO-Q16). Seeded from `metadata.md`.
- The admin rejects an em dash, a spaced en dash, a spaced hyphen, a double hyphen and curly quotes in both fields, and a `|` in the page part.
- Empty `meta_description` blocks publishing for every indexable page type (the current site has 9 of its 24 pages without one: the five `/agency/` pages, the three `/company/` pages and `/why-us/`, counted from the `description` field of `site-data.json`).

## 13. Core Web Vitals and what the server-rendered React stack must do

**Targets** (75th percentile of page loads, mobile and desktop separately, measured in the field after launch; web.dev thresholds read 2026-12-15): **LCP 2.5 s or less, INP 200 ms or less, CLS 0.1 or less.** Lab budget for every template before launch (Lighthouse mobile profile, production build on the deployment): LCP 2.5 s or less, TBT 200 ms or less, CLS 0.05 or less, TTFB 0.8 s or less on a warm instance.

What the build must do:

1. **Server response.** HTML on every public page comes from `renderToString` with all text, links, head tags and JSON-LD in the first response (no client-only content). TTFB is the first LCP risk on Replit: Autoscale cold starts were estimated at up to 3 s in the architecture; if the spike measures a cold start over 1 s on a public page, use a Reserved VM or a minimum of one warm instance before cut-over. Enable Brotli or gzip compression in Express for HTML, CSS, JS, JSON and XML.
2. **JavaScript.** The admin panel and its libraries never ship in the public bundle (separate artifact, already decided). Public JS budget: 150 KB compressed for the first load, GTM excluded. No hydration of purely static sections beyond what React requires; avoid client effects that rewrite text after load (dates and numbers formatted on the server with the same locale as the client, so hydration does not change them). Lazy-load non-critical client code (menu drawer animation, filter transitions). Third-party scripts: GTM only, after consent (section 14).
3. **LCP element.** On every template the LCP element is the H1 text or the hero image. The hero image is served from `/media/` as AVIF or WebP with `srcset` and `sizes`, explicit `width` and `height`, `fetchpriority="high"`, never `loading="lazy"`, and a `<link rel="preload" as="image" imagesrcset=...>` in the head for that image. Hero images 150 KB or less at 1280 px wide.
4. **Fonts.** The approved V2 uses Outfit: self-host it as WOFF2 (no third-party font host), subset to Latin, only the weights the design uses (the approved mockup requests Outfit 300 to 700, so one variable WOFF2 file is likely smaller than separate weights), `font-display: swap`, preload only the weight used by the H1, and a fallback font face with `size-adjust` and ascent/descent overrides matched to Outfit so the swap does not move text (CLS).
5. **Layout stability.** Every image, logo strip item, video and embed has reserved space (width and height or `aspect-ratio`). The cookie banner is a fixed overlay that does not push content; the server reads the consent cookie and renders the banner in the first HTML only when no choice is stored, so it does not appear after load. Fonts as in point 4. No content injected above existing content after load.
6. **Images below the fold:** `loading="lazy"` and `decoding="async"`; client logo strip and case cards included.
7. **Video.** The 15 MB background video from the current site does not autoplay on mobile or with `Save-Data`; it uses a poster image (which is the LCP candidate), `preload="none"`, and is re-encoded under 2 MB if the design keeps it.
8. **Interaction (INP).** Filters are links rendered by the server, so they need no heavy client handlers; menu and accordion handlers do minimal work and defer anything else; animations use `transform` and `opacity` only.
9. **Caching.** Hashed assets `public, max-age=31536000, immutable` and media keys likewise (architecture). HTML `no-cache` with ETag (architecture).
10. **Measurement.** Lighthouse CI (or an equivalent script) runs on one URL per template on the deployment at every build gate, with the lab budget above as the pass mark. After launch, field data from the Chrome UX Report and Search Console; the `web-vitals` library may send field values to GA4 only after analytics consent.

Acceptance: every template meets the lab budget on mobile in the build gate. Floor: the test list holds one URL per template (13 templates; T13 tested on an unknown path, which must answer 404), so a run that skips templates fails.

## 14. Google Tag Manager with consent mode

- **Container:** `GTM-PZGGLWLP` (the current container, `GTM_ID` in the architecture), loaded only on public pages of the production environment after cut-over (never on `/admin/`, never while `SITE_INDEXABLE` is false, so test traffic stays out of the data).
- **Consent defaults first.** An inline script in the `<head>`, before the GTM snippet, sets consent mode v2 defaults to denied for `ad_storage`, `analytics_storage`, `ad_user_data`, `ad_personalization`, `functionality_storage` and `personalization_storage`, with `security_storage` granted and `wait_for_update` 500 ms. Same defaults in both countries (the Netherlands under the GDPR and the Dutch regulator's cookie rules; South Africa under POPIA).
- **Mode: basic by default.** The GTM container script is not loaded at all until the visitor grants analytics or advertising consent; on a later visit with a stored choice the server includes it in the first HTML. This keeps pre-consent requests at zero and removes GTM from the critical path for visitors who decline. Advanced mode (Google tags loaded with denied consent, sending cookieless pings) is a legal and measurement choice for the client (open question SEO-Q11).
- **Banner** (own component, strategy Q21): in the page language, with "Accept all", "Reject all" and "Settings" given equal prominence; the choice is stored in a first-party cookie and sent with `gtag('consent', 'update', ...)`; the footer "Cookie settings" link reopens it. Choosing "Reject all" must leave GTM unloaded.
- **Conversion event:** `generate_lead`, pushed to the `dataLayer` on the Thank you page **only after a successful submission**, using a one-time signed flag set by the form handler (a short-lived signed cookie, cleared when read), so a direct visit to `/thank-you/` sends nothing (strategy P22 rule). Parameters: `form_language` (`en` or `nl`), `service_topic` (the option key), `source_path`. No name, email, company or message text ever goes into the `dataLayer`.
- **Other events:** `click_email` (mailto links), `click_language_switch`, `click_linkedin`. All after consent only.
- **Success metric** (brief, proposed): form submissions per month from `generate_lead`.

Acceptance (logged-out, on production): with no stored choice, 0 requests to `googletagmanager.com` or `google-analytics.com` before a choice; after "Accept all", exactly one GTM container request and one `generate_lead` per successful test submission. Floor: the test submission must produce the event, so a build where GTM never loads fails; a direct visit to `/thank-you/` must produce 0 events. Known bad: a page with the GTM snippet hard-coded in the template (requests before consent).

## 15. Launch and after-launch checks (SEO part of cut-over, architecture section 9)

Before cut-over (register item 13, DNS):
1. Export the current site's baseline from Search Console (pages with clicks or impressions in the last 16 months, top queries, links report) and compare its page list with the 78 redirect sources; any page with clicks that is not a source gets a row before launch (open question SEO-Q20).
2. On the `*.replit.app` address with `SITE_INDEXABLE=false`: every page answers `noindex`; `robots.txt` has no `Disallow: /`; the redirect check (section 2.4) passes against the deployment.

On cut-over day, after `SITE_INDEXABLE=true` and `SITE_URL=https://bloodline.agency`:
3. Every row of the redirect table answers as specified (78 of 78).
4. Sitemaps: 24 English and 24 Dutch entries; each answers 200, self-canonical, indexable.
5. hreflang: 46 pages with a complete reciprocal set (23 pairs); the two single-language posts carry none.
6. Head on one URL per template per language: one title equal to `metadata.md`, one description, one canonical, robots as section 5, JSON-LD as section 7.
7. Thank you and 404 are `noindex`; the 404 answers status 404.
8. Consent and GTM as section 14.
9. Submit the sitemap index in Search Console.

After launch: Search Console coverage and the redirect `hits` column weekly for 8 weeks; a source with hits that answers 404 gets a row; field Core Web Vitals after 28 days.
