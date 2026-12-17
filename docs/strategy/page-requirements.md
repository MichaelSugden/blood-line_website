# Page requirements | Bloodline

Phase 1 strategy, 2026-12-15. Companion to `sitemap.md` (page IDs P01 to P25, templates T01 to T13).

Two sites are named in this file:
- **the current site**: bloodline.agency as it runs today on WordPress, captured in `00-intake/existing-site/`. Its text is the starting point for copy.
- **the new site**: the rebuild on Replit.

This file defines structure and content, not visuals. Visual design for every page except Home comes later, in the approved V2 style. Stack, rendering and storage decisions belong to the technical architect; the content types and fields in section 2 are what these pages rely on, named so the two deliverables can be reconciled.

**Content source codes** used per section:
- **REUSE**: existing text from the current site (file named), tightened by the copywriter.
- **V2**: text already in approved mockup V2; keep unless the copywriter's round changes it with approval.
- **WRITE**: the copywriter writes it for approval.
- **CLIENT**: the client supplies it (register item named).
- **DATA**: comes from admin-managed records (content type named).

Every piece of copy exists in English and Dutch. The copywriter writes English first and Dutch second (timeline: English 11 to 15 January, Dutch 21 to 27 January). Each label lead reviews the content of their own label, then the developer approves.

## 1. Requirements for every page

### 1.1 Header, footer and language
- Header and footer as in `sitemap.md`, section "Navigation". The language switch and the footer "Cookie settings" link are proposed additions (Q1, Q21).
- `<html lang>` is `en` on English pages and `nl` on Dutch pages.
- Each page links its counterpart with hreflang; the language switch goes to the counterpart (rules in `sitemap.md`, "Language rules").
- When a reader switches language on a page with an in-page anchor (for example `/about-us/#digitl-sky`), the anchor is kept by a small script that adds the current anchor to the switch link. A fragment never reaches the server, so this cannot be done server-side; without the script the reader lands at the top of the counterpart page, which is the accepted fallback. Anchor ids are identical in both languages.
- A Dutch page never renders English copy as a fallback, and the other way round. A missing translation means the record is not published in that language.

### 1.2 Titles, descriptions and structured data
- Title pattern: page title, then a pipe, then the brand: for example `Contact | Bloodline`. The home title is the brand line chosen by the SEO specialist.
- Every page has its own meta description in both languages (SEO specialist writes them in Phase 2).
- JSON-LD per the brief (Organization, WebSite, BreadcrumbList, case studies); the SEO specialist specifies it.
- Breadcrumbs on every page except Home, Thank you and 404, following the hierarchy in `sitemap.md`.

### 1.3 Shared closing call to action
Every page except Contact, Thank you, Legal and 404 ends with the shared closing block from V2 ("Get in touch | Let's talk about your growth.", buttons to Contact, email link). Its wording is V2 copy; the "Book a meeting" button follows Q2.

### 1.4 Defects from the current site and where each is fixed
The ten defects are numbered as in `SITE_INVENTORY.md`, section "Defects found on the current site". N1 to N5 are further defects found while reading the captures for this strategy. Each check below pairs a removal with a floor that the correct page must still clear, and says why the floor fails on the bad state.

| # | Defect | Fixed on | Check (removal plus floor) |
|---|---|---|---|
| 1 | Footer email text says info@bloodline.agency, link goes to `mailto:contact@mysite.com` | Footer, every page | 0 occurrences of `contact@mysite.com` in any rendered page. Floor: every page's footer has exactly one link with href `mailto:info@bloodline.agency`. The current footer fails the floor (its only mail link has the wrong href); a footer with the link deleted also fails it |
| 2 | Privacy Policy and Terms link to the home page; no legal pages | Footer; P23, P24 | Footer Legal links point at P23 and P24 in the page's language. Floor: both targets answer 200 and show the client's text (not placeholder text). The current site fails (links point at `/`) |
| 3 | `/why-us/` and the five `/agency/` pages are empty and indexed | Redirects; P09 label sections | The six URLs answer 301 to the targets in `redirects.md`. Floor: About has five sections with ids `aspen-digital`, `bloodline-apps`, `digitl-sky`, `vandenbusken`, `rank-monitor`, each with the label name as a heading and a description of at least 40 words. A redirect to an About page without sections fails the floor |
| 4 | `/company/` pages are thin and indexed without a meta description | Redirects; P10 | The three URLs answer 301 to the filtered team page. Floor: each filtered view shows at least one member card, each of that label. A redirect to an empty filter fails |
| 5 | Rank Monitor repeats vandenbusken's tagline | P01 labels section, P09 | The five rendered label taglines are pairwise different. Floor: five non-empty taglines render. The current home fails the first part; a deleted tagline fails the floor. V2 gives Rank Monitor a new tagline with no source (Q10) |
| 6 | Five labels, but team data covers three | P10, P01 numbers | Filter chips appear only for labels with at least one published member. Floor: the number of member cards on the unfiltered team page equals the number of published team records. Data for Bloodline Apps and Rank Monitor is register item 7 |
| 7 | "Eng / NL" switch with no Dutch content | Header, every page | Every page's switch link answers 200 with the other `lang`. Floor: the count of hreflang pairs equals the count of pages published in both languages (23 at launch, plus posts in both) |
| 8 | Empty alt text on home images; client logos use file names as alt | P01 and every template with images | Every image in the main content has a non-empty alt, except images declared decorative by rule (background images; a label logo inside a card whose heading names the label). Client logo alt is the client name: 0 alts containing a file extension or an underscore. Floor: the number of client logo images on Home equals the number of logos set to show on Home |
| 9 | Title separators use a spaced hyphen before the brand | Every page | 0 titles ending in a spaced hyphen followed by the brand. Floor: every page has a title that ends with a pipe and the brand. A page with no title fails the floor |
| 10 | Inconsistent case study titles and slugs | P12 to P18 | All seven titles follow one pattern (headline as H1, client name as a separate field). Floor: all seven English case study URLs answer 200 with a non-empty H1. Slugs: see `redirects.md` note A |
| N1 | `/thank-you/` is indexed | P22 | `noindex` on both language versions; not in the XML sitemap. Floor: the page answers 200 after a form submit |
| N2 | Meet the team's meta description is menu text ("Meet the team Our services Get to know us") | P10 | New description in both languages from the SEO specialist |
| N3 | Thank-you text promises a booking confirmation, which no longer exists | P22 | 0 sentences about a booked call. Floor: the "what happens next" text for a sent message is present |
| N4 | Two people named Bart and two named Rick, shown with first names only | P10 | Surnames from register item 7. Floor: all published members render |
| N5 | V2 places Valencia (Spain) under the heading "Netherlands" | P01 family section | Copy fix in the copy round (Q26) |

### 1.5 Bilingual completeness check (for the build plan)
A Dutch page that is a copy of the English one passes any "page exists" check. Gate the Dutch pages with a per-field comparison: a Dutch field equal to its English counterpart is a failure unless the string is on a declared allow-list (names of people, labels and clients; figures; the email address; LinkedIn). Floor: each Dutch page has the same number of sections and filled fields as its English counterpart, so an emptied Dutch page cannot pass. Known bad states to prove the check: a Dutch page filled with the English text (must fail the comparison) and a Dutch page with sections removed (must fail the floor).

## 2. Content types and fields

These are the admin-managed types the pages draw on, as the brief lists them (case studies, blog posts, team members, labels, client logos, locations, services) plus form submissions. "(EN/NL)" means one value per language. Every type has: a published flag per language, an order for manual sorting, created and updated dates. Fields marked "private" never appear on the site (writing rule 4).

**CT1 Service (discipline)**: name (EN/NL); slug (EN/NL); anchor id (shared, for the overview); subtitle line (EN/NL); intro (EN/NL); key services, a list (EN/NL); "ideal for", an optional list (EN/NL); process steps, exactly four, each a title and one line (EN/NL); labels that deliver it (references to CT4); form option label (EN/NL); SEO title and description (EN/NL).

**CT2 Case study**: client name; headline (EN/NL); slug (EN/NL); card title, short (EN/NL); summary for cards (EN/NL); hero image with alt (EN/NL); disciplines (references to CT1, one or more); primary discipline for the card (one of those); labels involved (references to CT4); four body sections, About the company, The challenge, The strategy, The results (rich text, EN/NL); result figures, a list of value plus caption (EN/NL); more images with alt (optional); show on Home (yes/no); figures confirmed (private, yes/no, register item 9); owning label lead (private); SEO title and description (EN/NL).

**CT3 Blog post**: title (EN/NL); slug (EN/NL); excerpt (EN/NL); body (rich text, EN/NL); cover image with alt (EN/NL); published date; updated date; author (reference to CT5, optional); label (reference to CT4, optional); disciplines (references to CT1, optional); related case study (reference to CT2, optional); category (Q19); SEO title and description (EN/NL). A post may be published in one language only.

**CT4 Label**: name; anchor id (shared: `aspen-digital`, `bloodline-apps`, `digitl-sky`, `vandenbusken`, `rank-monitor`); discipline line (EN/NL, for example "SEO & SEA"); tagline (EN/NL); description (EN/NL); countries (one or more); logo, light and dark versions; external site URL (EN/NL, since Bloodline Apps links a `/nl/` address today, Q29); lead reviewer name (private).

**CT5 Team member**: first name; surname; role (EN/NL); label (reference to CT4; one or several, Q16); photo with alt (EN/NL, default "first name surname, role"); location (reference to CT7, optional); photo and name consent recorded (private, Q17).

**CT6 Client logo**: client name (used as alt text); logo file; show on Home (yes/no); permission confirmed (private, register item 8; a logo without permission is never shown); related case study (reference to CT2, optional).

**CT7 Location**: city; country (EN/NL); display name (EN/NL, for example "Gqeberha (Port Elizabeth)"); region (Europe or Africa, for the two home cards).

**CT8 Form submission** (read and export only): name; email; company; service chosen (reference to CT1, or "Full service", or "Other"); message; language of the page; page it was sent from; date; privacy notice shown (yes). Destination of the notification email is register item 11.

**Derived figures**: the home "numbers" block can count labels (CT4), locations (CT7) and published team members (CT5) instead of typing them, so they cannot drift (Q11, Q16). The other two figures stay fixed copy until confirmed.

**Fixed page copy** (home, about, overview intros, contact, thank you, 404, legal) is not one of the admin types in the brief, so after launch an editor cannot change it in the admin panel (Q24).

## 3. Pages

### P01 Home (T01)
- **Purpose:** introduce the group as one connected team and move qualified prospects to Contact.
- **Primary audience:** marketing and business decision makers (CMO, marketing manager, founder) at mid-size and enterprise brands in NL, Benelux and ZA.
- **Primary CTA:** "Connect with our team" (hero) and "Contact us" (closing), both to `/contact/`. **Secondary CTA:** case studies and labels (hero chips), Meet the team.
- **Key messages:** one point of contact with specialist teams behind it; five labels working as one team; two continents; proof through clients and cases.
- **Sections in order (approved V2, not to be changed here):**
  1. Hero: eyebrow "Bloodline Group", H1 "One team of specialists, connected by one Bloodline.", intro line, chips "Our labels" (anchor `#labels`) and "Case studies" (anchor `#cases`), button "Connect with our team", link "Get to know us" (anchor `#family`). Source: V2.
  2. Family (`id="family"`): eyebrow "One family, two continents", H2 "Meet the team behind the Bloodline", intro, link "Meet the team", two region cards (Europe, Africa) listing cities. Source: V2; cities from DATA CT7 by region. Fix N5 (Valencia under "Netherlands").
  3. Why we exist: H2 "Built for integrated challenges", three paragraphs. Source: V2 (from current home).
  4. Why choose Bloodline: four numbered steps (Direct access, no handovers; True expertise in every discipline; Experience at every stage; Built to last, built for results). Source: V2.
  5. The group in numbers: five figures (05 specialized labels; 07 offices; 43 specialists; 20+ years of search expertise; 30+ creators at Digitl Sky). Source: V2; figures under register item 9 and Q11; labels, offices and specialists can be counted from CT4, CT7, CT5.
  6. Our values, "How we work": five cards. Source: V2 (from current home).
  7. The group, "Our specialized labels" (`id="labels"`): five label cards with number, discipline, countries, logo, name, tagline, link. Source: DATA CT4. Card link: Q7. Fix defect 5.
  8. Case studies, "Built for long-term partnerships" (`id="cases"`): client logo strip (DATA CT6, show on Home and permission confirmed; V2 shows 6 of the 19 current logos, Q22), then case study cards (DATA CT2, show on Home; V2 shows 6 of 7, Q23): image, client, card title, primary discipline, link to the case.
  9. About Bloodline Group statement: statement line and two paragraphs. Source: V2.
  10. Closing CTA (shared block, 1.3).
- **Admin fields used:** CT4 all published fields; CT7 city, display name, region; CT6 name, logo, flags; CT2 client name, card title, hero image, primary discipline, show on Home, slug; CT5 count.
- **Content gaps:** figures (client, item 9); Rank Monitor tagline (Rank Monitor lead, Q10); which logos and cases (client, Q22, Q23); Dutch copy of all fixed text (copywriter).
- **Defects fixed here:** 5, 6 (count), 8, N5.

### P02 Services overview (T02)
- **Purpose:** show the six disciplines as one integrated offer and route each reader to their discipline.
- **Primary audience:** prospects comparing what the group does. **Primary CTA:** each discipline's page. **Secondary CTA:** Contact.
- **Key messages:** one goal, meaningful and sustainable growth; specialist labels working as one team; clear ownership per discipline and one integrated plan.
- **Sections in order:**
  1. H1 and intro. Source: REUSE `services.md` (the long current H2 becomes intro text).
  2. Six discipline teasers, in the current order, each with name, subtitle line, two or three key services and a link to its page. Each teaser carries the current anchor id (`strategic-growth`, `performance-marketing`, `content-creation`, `technology`, `flexible-development`, `collaborative`) so old links land on it. Source: DATA CT1.
  3. How the disciplines connect: one short block on working across disciplines (WRITE, from the "Collaborative Consulting" and About copy).
  4. Selected case studies, three cards. Source: DATA CT2.
  5. Closing CTA (1.3).
- **Admin fields used:** CT1 name, subtitle, key services, slug, anchor id; CT2 card fields.
- **Content gaps:** Dutch copy; block 3 (copywriter).

### P03 to P08 Service pages (T03)
One template for the six disciplines: Strategic Growth & Brand Strategy (P03), Performance & Digital Marketing (P04), Content & Creative Production (P05), Technology, Data & Conversion (P06), Flexible Development & Offshore Delivery (P07), Collaborative Consulting (P08).
- **Purpose:** be the landing page for a prospect looking for one discipline, and show that the discipline comes with the rest of the group behind it.
- **Primary audience:** decision makers searching for one discipline; for P07, start-ups, scale-ups and agencies needing development capacity. **Primary CTA:** Contact with this service pre-selected in the form (`/contact/?service=<slug>`). **Secondary CTA:** related case studies; the labels that deliver it.
- **Key messages:** what the discipline achieves (current subtitle line); what is included; how the work runs (four steps); which labels do it; proof.
- **Sections in order:**
  1. H1 (discipline name), subtitle line, intro. Source: REUSE `services.md`, the discipline's block.
  2. Key services list. Source: REUSE.
  3. Ideal for (only P07 has this content today; the block is hidden when empty). Source: REUSE.
  4. Our process, four steps. Source: REUSE.
  5. Who delivers it: the labels linked to this service, each with name, discipline line and a link to its About section. Source: DATA CT1 to CT4; the mapping is Q9.
  6. Related case studies (cases tagged with this discipline, up to three). Hidden when there are none: P07 and P08 have no tagged case today (Q8). Source: DATA CT2.
  7. Closing CTA (1.3), with the service pre-selected.
- **Admin fields used:** all CT1 fields; CT4 name, discipline line, anchor id; CT2 card fields and disciplines.
- **Content gaps:** each discipline has about 100 to 150 words today, thin for a landing page: copywriter expands sections 1 and 2 from the label descriptions; which labels deliver each discipline (label leads, Q9); proof for P07 and P08 (client, Q8); the "10 to 80 hours" figure on P07 (client, item 9).

### P09 About the group, with the label sections (T04)
- **Purpose:** tell the group story, and give each label one clear section (replacing the empty `/agency/` pages and the empty `/why-us/`).
- **Primary audience:** prospects checking who they would work with; also partners and job seekers. **Primary CTA:** Contact. **Secondary CTA:** Meet the team; each label's own site.
- **Key messages:** connected by more than work; a family of specialists with one shared standard; you do not hire five agencies, you work with one connected team; built for long-term partnerships.
- **Sections in order:**
  1. H1 and group story. Source: REUSE `about-us.md` (four opening paragraphs).
  2. Why clients choose the group: the reasons from the home "Why choose" block in short form, so `/why-us/` lands on an answer. Source: WRITE from V2.
  3. "Our specialized team" intro: how the labels collaborate; "You don't hire five agencies. You work with one connected team." Source: REUSE.
  4. Five label sections, one per label, each with `id` equal to the label's anchor id, in this order: Aspen Digital, Bloodline Apps, Digitl Sky, vandenbusken, Rank Monitor (the V2 home order; the current About page uses another order). Each: logo, name as H2 or H3, discipline line, countries, description, link "Meet the team" filtered to the label (hidden when the label has no published members), link to the label's own site. Source: REUSE label descriptions from `about-us.md`; DATA CT4. In that capture the label names are logo images with empty alt text, so each description was matched to its label by the logo file order (Rank Monitor, vandenbusken, Aspen Digital, the Bloodline logo for Bloodline Apps, Digitl Sky) and checked against the discipline and country lines.
  5. "Built for long-term partnerships". Source: REUSE.
  6. Closing CTA (1.3).
- **Admin fields used:** CT4 all fields; CT5 count per label (to show or hide the team link).
- **Content gaps:** Bloodline Apps description must add the Netherlands (developer, 2026-12-15); figures "over 20 years" (twice) and "30+ creators" (client, item 9); each label lead reviews their own section (item 5); Dutch copy.
- **Defects fixed here:** 3, 5.

### P10 Meet the team (T05)
- **Purpose:** show the real people behind the labels, filterable by label.
- **Primary audience:** prospects who want to see who they would work with; job seekers and partners. **Primary CTA:** Contact. **Secondary CTA:** About (label sections).
- **Key messages:** real, named specialists; each label's team is visible; one team across two continents.
- **Sections in order:**
  1. H1 and a short intro. Source: WRITE.
  2. Filter: "All" plus one chip per label that has at least one published member. The filter state is in the URL (`?label=<anchor id>`) and works without scripts, because the `/company/` redirects land on it; canonical stays the unfiltered page.
  3. Grid of member cards: photo, first name and surname, role, label. Order: manual (CT5 order) within label, labels in the V2 order. Source: DATA CT5.
  4. Closing CTA (1.3).
- **Admin fields used:** CT5 all published fields; CT4 name, anchor id.
- **Content gaps:** surnames, roles and photos for 43 people and the team data for Bloodline Apps and Rank Monitor (client, item 7, due 2027-01-08); photo consent (Q17); fallback for a missing photo (Q15). Three surnames appear in current record slugs (`rick-de-bie`, `bart-hilferink`, `bart-rinsma`); they are candidates only, the client confirms.
- **Defects fixed here:** 4, 6, N2, N4.

### P11 Case studies index (T06)
- **Purpose:** show proof across disciplines and let a reader filter to theirs.
- **Primary audience:** prospects comparing agencies. **Primary CTA:** a case study. **Secondary CTA:** Contact.
- **Key messages:** results matter, and how we get there matters too; one team across disciplines.
- **Sections in order:**
  1. H1 and intro. Source: REUSE `case-studies.md`.
  2. Discipline filter: "All" plus each discipline with at least one published case. Filter state in the URL (`?service=<slug>`), canonical to the unfiltered page.
  3. Case cards: image, client, card title, discipline tags (each linking to its service page). Source: DATA CT2.
  4. Closing CTA (1.3).
- **Admin fields used:** CT2 card fields, disciplines, order; CT1 name, slug.
- **Content gaps:** Dutch copy of all seven cases (Q30).

### P12 to P18 Case study detail (T07)
- **Purpose:** prove the claim with a client story, then route to Contact.
- **Primary audience:** prospects in the same sector or discipline. **Primary CTA:** Contact. **Secondary CTA:** more case studies; the service pages of its disciplines.
- **Key messages:** the challenge, the approach across labels, measured results.
- **Sections in order (the current structure, kept):**
  1. Discipline tags (links to service pages), client name, H1 headline, summary, two headline figures, hero image.
  2. 01 About the company. 3. 02 The challenge. 4. 03 The strategy. 5. 04 The results, with the figures list.
  6. Labels involved, each linking to its About section.
  7. More case studies: three cards, same discipline first.
  8. Closing CTA (1.3).
- **Source:** REUSE the seven `case-study__*.md` captures; DATA CT2.
- **Admin fields used:** all CT2 fields; CT1 name, slug; CT4 name, anchor id.
- **Content gaps:** written confirmation of every result figure (client, item 9; the list is in `worklog.md`, Q11); which labels worked on each case (label leads, Q9); Dutch versions (Q30); consistent headlines (copywriter, defect 10).
- **Defects fixed here:** 10.

### P19 Blog index (T08)
- **Purpose:** show the group's expertise and news, and give search a steady stream of content.
- **Primary audience:** prospects researching a topic; existing clients; job seekers. **Primary CTA:** an article. **Secondary CTA:** Contact.
- **Sections in order:** 1. H1 and intro (WRITE). 2. Post cards, newest first: cover image, title, date, label, excerpt (DATA CT3). 3. Pagination with crawlable links. 4. Closing CTA (1.3).
- **Rules:** shows only posts published in the page's language. While a language has no published post, its index is not linked from the footer, is `noindex` and is left out of the XML sitemap (Q20). No category archive pages at launch (the current site has 1 category and 0 posts; Q19).
- **Admin fields used:** CT3 card fields, published flag per language, date; CT4 name.
- **Content gaps:** intro (copywriter); launch posts (section 4.1).

### P20 Blog article (T09)
- **Purpose:** answer one question well and lead to the matching service and Contact.
- **Sections in order:** 1. Title (H1), date, author and label. 2. Cover image. 3. Body. 4. Related service and related case study links, when set. 5. More posts (up to three, same language). 6. Closing CTA (1.3).
- **Rules:** the language switch goes to the translation when it exists, otherwise to the other language's blog index; hreflang only when both exist.
- **Admin fields used:** all CT3 fields; CT5 name and role (author); CT1 and CT2 links.

### P21 Contact (T10)
- **Purpose:** the main conversion: a contact form submission. Also the landing page for the redirected booking URL.
- **Primary audience:** every prospect. **Primary CTA:** submit the form. **Secondary CTA:** email `info@bloodline.agency`.
- **Key messages:** tell us what you want to achieve and what is in the way; an honest conversation and a clear next step.
- **Sections in order:**
  1. H1 and intro. Source: REUSE `contact.md`.
  2. Form: Name (required), Email (required), Company, "What are you looking for?" (required; options: the six services, "Full service", "Other"; Q6), Message, a privacy notice line linking to P23, invisible spam protection, submit button. Pre-selects the service from `?service=` when present. On success, goes to `/thank-you/` (or `/nl/bedankt/`).
  3. Locations: the seven cities by country. Source: DATA CT7.
  4. Email and office hours (Monday to Friday, 9:00 to 17:00).
- **Rules:** clear error messages per field in the page's language; the submission records the language and the page it came from (CT8). Visitors who clicked a "Book a call" button land here, so the intro or a form option should say how to ask for a call (Q2).
- **Admin fields used:** CT1 form option labels; CT7; CT8 is written.
- **Content gaps:** destination of submissions (client, item 11); privacy notice wording (copywriter after the privacy text, item 10); form option mapping (Q6).

### P22 Thank you (T11)
- **Purpose:** confirm the message arrived and say what happens next.
- **Sections in order:** 1. H1 and confirmation. 2. What happens next (message only; the booking paragraph is removed, N3). 3. Links: Home, Case studies. Source: REUSE `thank-you.md`, edited.
- **Rules:** `noindex`, not in the XML sitemap, not in navigation (N1). The analytics conversion fires on a successful submit, not on a visit to this URL, since the URL can be opened directly.
- **Content gaps:** the "within one business day" promise is a quantified commitment the business must keep (client, item 9).

### P23 Privacy policy and P24 Terms of service (T12)
- **Purpose:** legal information; required for the contact form (personal data) and the GTM consent banner.
- **Sections:** H1, last-updated date, body text, contact for privacy questions.
- **Source:** CLIENT (register item 10, due 2027-02-26). Open points in Q12: which terms document is meant, which legal entity operates the site, and whether the cookie statement is part of the privacy policy (default) or its own page.
- **Defects fixed here:** 2.

### P25 404 (T13)
- **Purpose:** recover a lost visitor.
- **Sections:** H1, one line, links to Home, Services, Case studies, Contact. Language by path: unknown paths under `/nl/` get the Dutch version. Answers HTTP status 404 (not a 200 page that says "not found").
- **Source:** WRITE.

## 4. Content gaps per page and owners

| Page | Gap | Owner | Register |
|---|---|---|---|
| All | Dutch copy for every fixed text and every record | Copywriter writes, label leads and developer review | timeline |
| P01, P09, P12 to P18, P07 | Written confirmation of every figure (list in `worklog.md`, Q11) | Client | 9 |
| P01, P09 | Rank Monitor tagline; each label's section reviewed by its lead | Label leads (names still needed) | 5 |
| P01 | Which client logos, and permission for each | Client | 8 |
| P01 | Which case studies show on Home | Developer | Q23 (new) |
| P01, P09 | Logo as SVG, light and dark | Client | 6 |
| P02 to P08 | Expanded discipline copy; which labels deliver which discipline | Copywriter writes; label leads confirm the mapping | Q9 (new) |
| P07, P08 | A case study, or acceptance that these pages launch without one | Client / developer | Q8 (new) |
| P10 | Surnames, roles and photos for 43 people; team data for Bloodline Apps and Rank Monitor; consent | Client, due 2027-01-08 | 7 |
| P12 to P18 | Labels per case; Dutch versions | Label leads; copywriter | Q9, Q30 (new) |
| P19, P20 | Launch posts (section 4.1) | Developer decides; see 4.1 | 18 |
| P21 | Where submissions go | Client | 11 |
| P23, P24 | Legal texts in both languages; legal entity details | Client | 10 |
| P22 | Confirm the reply-time promise | Client | 9 |

### 4.1 What the blog needs at launch
- **Number:** proposal, 3 posts, so the index does not look abandoned on day one. With 0 posts the blog stays unlinked and `noindex` (section P19 rules), so the launch does not depend on it.
- **Languages:** the same 3 posts in English and Dutch, so both indexes match.
- **Written by:** the copywriter drafts each post from a short brief or interview with the owning label lead; the label lead reviews, the developer approves. The client may supply its own posts instead.
- **Topics:** not proposed here; the developer chooses them with the label leads. One candidate with existing source text is an introduction to the group working as one team (from the About copy).
- **Timeline:** the current timeline has no slot for posts. Proposal: briefs agreed by 2027-01-15, drafts with the Dutch copy (21 to 27 January), approved by 2027-02-26.
- These are open in Q18 to Q20 (register item 18).

### 4.2 What the team page needs (register item 7, due 2027-01-08)
- For each person: first name, surname, role in English (the copywriter translates roles to Dutch unless the client prefers its own titles), label, photo.
- Team records for Bloodline Apps and Rank Monitor (none exist today).
- Photos in one consistent style (crop, background and size set by the designer in the full design stage, 21 January to 3 February).
- Each person's consent to show their name and photo (Q17).
- Duplicate first names: Bart (two, Aspen Digital) and Rick (one at Aspen Digital, one at vandenbusken); surnames resolve them.
- Current counts, from `rest/team-member.json` and `rest/company.json`: Digitl Sky 23, Aspen Digital 11, vandenbusken 9; 43 in total.
