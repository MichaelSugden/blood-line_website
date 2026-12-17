# Redirect proposal | Bloodline

Status: PROPOSAL from Phase 1 strategy, 2026-12-15. The SEO specialist finalizes this map in Phase 2 (5 to 8 January 2027).

Two sites are named in this file:
- **the current site**: bloodline.agency as it runs today on WordPress, captured in `00-intake/existing-site/`. It is used here only to plan redirects.
- **the new site**: the rebuild on Replit described in `sitemap.md`.

## How the 24 were counted

Source: `00-intake/existing-site/SITE_INVENTORY.md`, section "Sitemap (24 URLs, all HTTP 200)": table "Pages (9)" has 9 rows, table "Case studies (7)" has 7 rows, the "Agency pages" list names 5 `/agency/` URLs and 3 `/company/` URLs. 9 + 7 + 5 + 3 = 24.

Cross-checks: `00-intake/existing-site/pages/` holds 24 page captures (`ls | wc -l` gives 24), and `site-data.json` has 24 keys, each with a `url`. The 24 rows below were compared with the 24 `url` values in `site-data.json` by script in both directions: 0 missing, 0 extra (method in `worklog.md`).

## Result

- **24 rows: 14 keep, 10 x 301.**
- Keep means the same path answers 200 on the new site, with new content where noted.
- No current URL is retired with a 404 or 410.

## The 24 current URLs

| # | Current URL | Action | Target on the new site | Note |
|---|---|---|---|---|
| 1 | `/` | keep | `/` | Home, rebuilt from approved mockup V2 |
| 2 | `/services/` | keep | `/services/` | Overview; the six disciplines get child pages (see `sitemap.md`, decision S1) |
| 3 | `/about-us/` | keep | `/about-us/` | Now also holds the five label sections |
| 4 | `/about-us/meet-the-team/` | keep | `/about-us/meet-the-team/` | Team grid with photos, filter by label |
| 5 | `/case-studies/` | keep | `/case-studies/` | Index with discipline filter |
| 6 | `/contact/` | keep | `/contact/` | Form, locations, email |
| 7 | `/book-a-meeting/` | 301 | `/contact/` | Booking widget out of scope (developer, 2026-12-15) |
| 8 | `/thank-you/` | keep | `/thank-you/` | Contact form confirmation; set to noindex (it is indexed today) |
| 9 | `/why-us/` | 301 | `/about-us/` | Empty page today; About carries the group story and the reasons to choose the group |
| 10 | `/case-study/viatu-ux-researcher-and-designer/` | keep | same | Title fixed (defect 10); slug kept, see note A |
| 11 | `/case-study/admyt-product-design-management-consultant/` | keep | same | as row 10 |
| 12 | `/case-study/woonenzo-achieving-remarkable-roi-with-strategic-campaign-optimization/` | keep | same | as row 10 |
| 13 | `/case-study/foravida/` | keep | same | already a clean slug |
| 14 | `/case-study/nibccontinuing-to-perform-well-organically-after-a-website-migration-is-not-easy/` | keep | same | as row 10; the slug has a joining typo, see note A |
| 15 | `/case-study/jack-links-case-study/` | keep | same | as row 10 |
| 16 | `/case-study/indeed-case-study/` | keep | same | as row 10 |
| 17 | `/agency/aspen-digital/` | 301 | `/about-us/#aspen-digital` | Empty page today; label section on About |
| 18 | `/agency/bloodline-apps/` | 301 | `/about-us/#bloodline-apps` | as row 17 |
| 19 | `/agency/digitl-sky/` | 301 | `/about-us/#digitl-sky` | as row 17 |
| 20 | `/agency/rank-monitor/` | 301 | `/about-us/#rank-monitor` | as row 17 |
| 21 | `/agency/vandenbusken/` | 301 | `/about-us/#vandenbusken` | as row 17 |
| 22 | `/company/aspen-digital/` | 301 | `/about-us/meet-the-team/?label=aspen-digital` | Thin team archive today; lands on the team page filtered to the label, see note B |
| 23 | `/company/digitl-sky/` | 301 | `/about-us/meet-the-team/?label=digitl-sky` | as row 22 |
| 24 | `/company/vandenbusken/` | 301 | `/about-us/meet-the-team/?label=vandenbusken` | as row 22 |

Count by action, read from the table above: keep rows 1 to 6, 8 and 10 to 16 = 14; 301 rows 7, 9 and 17 to 24 = 10.

### Notes

**A. Case study slugs.** The developer decided English stays "at the root on the current URL layout", and the goal is to keep search visibility. So the seven English slugs are kept and only the titles are cleaned up (defect 10). Cleaning the six long slugs to `/case-study/<client>/` is possible at the cost of six more 301s; that is the SEO specialist's call in Phase 2 (open question Q14 in `worklog.md`). The Dutch case study slugs are new and use the clean client pattern from day one.

**B. Targets with a fragment or a query.** A fragment (`#aspen-digital`) is followed by browsers but ignored by search engines, so for search the target of rows 17 to 21 is `/about-us/`. The label section ids must be identical in English and Dutch and must not change once live. The `?label=` filter on the team page must be rendered on the server (so the redirect lands on a filtered list without scripts), and the page's canonical stays `/about-us/meet-the-team/`. If the technical architect cannot support a server-rendered filter, rows 22 to 24 fall back to `/about-us/#<label>`. Every redirect is a single hop.

**C. No Dutch redirects are needed.** The current site has no Dutch pages (the "Eng / NL" switch leads nowhere, defect 7), so every `/nl/` URL is new.

## Further addresses found in the REST export (not part of the 24)

The 24 come from the current site's sitemap. The REST export in `00-intake/existing-site/rest/` shows more addresses the current WordPress install can answer. They were not fetched (the live site is already captured), so their status is unknown. The SEO specialist checks them in Phase 2; the proposal is a pattern rule for each so that none can fall through.

| Pattern | Count and source | Proposed target | Note |
|---|---|---|---|
| `/team-member/<slug>/` | 43, `rest/team-member.json` (`link` field) | `/about-us/meet-the-team/` | The inventory says these are "not public as pages"; if they answer 404 today, no rule is needed |
| `/company/<slug>/page/<n>/` | Not counted: the Aspen Digital capture shows a "Next" link, and Digitl Sky has 23 members | Same target as the parent `/company/<slug>/` row | Pagination of rows 22 to 24 |
| `/category/uncategorised/` | 1, `rest/categories.json` (0 posts) | `/blog/` | The current site has 0 posts (`rest/posts.json` is empty) |
| `/feed/`, attachment pages, `/wp-content/uploads/...` | Not counted | SEO specialist to decide | Image URLs can be indexed in image search; out of strategy scope |

Trailing slash: the current site uses a trailing slash on every URL. The new site keeps that convention, and the variant without the slash redirects in one hop.
