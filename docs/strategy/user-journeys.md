# User journeys | Bloodline

Phase 1 strategy, 2026-12-15. Page IDs refer to `sitemap.md`.

Two sites are named in this file: **the current site** (bloodline.agency today, on WordPress) and **the new site** (the rebuild on Replit).

The conversion on the new site is a contact form submission (P21 to P22). Booking a call is out of scope at launch (developer, 2026-12-15), so every journey ends at the form. Each journey lists what it depends on, so a missing piece is visible before the build.

## J1. A prospect comparing agencies (primary audience)
**Who:** marketing manager or CMO at a mid-size brand in the Netherlands, shortlisting partners for integrated work (brand, performance, content). Arrives from a referral, LinkedIn or a branded search.

| Step | Page | What they need to see | Next action |
|---|---|---|---|
| 1 | Home (P01) | One team, one point of contact (hero); why choose (four steps); the numbers | Scrolls to the labels |
| 2 | Home, labels section | Five labels with clear disciplines and countries | Opens a case study card, or "Case studies" in the nav |
| 3 | Case studies (P11) | Work for brands like theirs; filters by discipline | Opens a case |
| 4 | Case study (P12 to P18) | Challenge, approach, measured results, labels involved | "Contact us" in the closing block |
| 5 | Contact (P21) | Short form; "Full service" option; locations show they are near | Submits |
| 6 | Thank you (P22) | What happens next and when | Done; may browse the team |

**Depends on:** confirmed figures (register item 9), logo permissions (item 8), labels per case (Q9), Rank Monitor tagline (Q10).
**Failure to avoid:** the label cards on Home send the reader to five separate agency sites before they have seen the group's proof. Q7 proposes linking them to the About sections instead.

## J2. A prospect looking for one discipline
**Who:** founder of a scale-up looking for an SEO and SEA partner, searching in Dutch ("SEO bureau", for example). Lands from search on a service page.

| Step | Page | What they need to see | Next action |
|---|---|---|---|
| 1 | Service page, Performance & Digital Marketing (`/nl/diensten/performance-marketing/`, P04) | What is included, the four-step process, the labels that do it (Aspen Digital, Rank Monitor) | Opens a related case (ForaVida or NIBC) |
| 2 | Case study (P15 or P16) | Search results with figures | Clicks the label (Aspen Digital) |
| 3 | About, Aspen Digital section (`/nl/over-ons/#aspen-digital`, P09) | Who the label is, where, the team link | "Team" link filtered to the label, or the closing CTA |
| 4 | Contact (`/nl/contact/?service=...`, P21) | Their service already selected | Submits |
| 5 | Thank you (`/nl/bedankt/`, P22) | Confirmation in Dutch | Done |

**Depends on:** service pages (decision S1); the label to discipline mapping (Q9; Aspen Digital and Rank Monitor for this discipline is an inference from their discipline lines, not confirmed); the Dutch keyword map (SEO, 5 to 8 January). For Flexible Development (P07) and Collaborative Consulting (P08) step 2 does not exist yet (Q8).

## J3. A Dutch visitor
**Who:** a Dutch-speaking decision maker who arrives on an English page (old link, English search result) or on the Dutch home page.

| Step | Page | What they need to see | Next action |
|---|---|---|---|
| 1 | Any English page, for example `/case-studies/` | A visible language switch in the header (Q1) | Switches to NL |
| 2 | Counterpart page, `/nl/cases/` | Same page in Dutch, same position when an anchor was in the URL | Browses in Dutch |
| 3 | Any Dutch page | Every link stays inside `/nl/`: navigation, footer, cards, CTAs, breadcrumbs, the 404 page | Goes to Contact |
| 4 | `/nl/contact/` then `/nl/bedankt/` | Dutch form labels, errors and confirmation | Submits |

**Rules this journey needs:** hreflang on every pair; no English fallback text on a Dutch page; internal links resolved per language (no hard-coded English paths); a blog post that exists only in English sends the switch to `/nl/blog/`. See `page-requirements.md` 1.1 and 1.5.
**Failure to avoid:** a Dutch visitor clicking a CTA and landing on the English Contact page mid-journey.

## J4. A visitor with an old link
**Who:** anyone following a bookmark, an old search result or a link from another site to the current site.

| Old URL | Lands on | What they see |
|---|---|---|
| `/book-a-meeting/` | `/contact/` | The form, with a line on how to ask for a call (Q2) |
| `/agency/digitl-sky/` | `/about-us/#digitl-sky` | The Digitl Sky section |
| `/company/aspen-digital/` | `/about-us/meet-the-team/?label=aspen-digital` | The Aspen Digital team |
| `/why-us/` | `/about-us/` | The group story and why clients choose it |
| A case study URL | Same URL | The rebuilt case |

All 24 current URLs are in `redirects.md`.

## J5. A job seeker or a partner (secondary audience, thin support)
**Who:** a designer in Cape Town or a freelance developer looking to join or partner.

| Step | Page | What they need to see | Next action |
|---|---|---|---|
| 1 | Home or About (P01, P09) | Culture and values ("How we work", the group story) | Meet the team |
| 2 | Team (P10), filtered to a label | Real people at the label they are interested in | About section of that label, then the label's own site |
| 3 | Contact (P21) | Form option "Other" | Submits |

**Gap:** the brief names prospective hires and partners as a secondary audience, but no careers or partner content is in scope and there are no vacancies in the captured content. The journey works only through the general form. Q25 asks whether to add a form option ("Working with us") or a short line on About; a careers page is not proposed because nothing in the brief supports it.

## J6. An editor updating content in the admin panel
**Who:** a Bloodline team member with the Editor role (content only). Admins also manage users and form submissions.

| Task | Steps in the admin panel | Where it shows |
|---|---|---|
| Add a new team member | Create team member; first name, surname, role (EN and NL), label, photo with alt; publish | P10 (the label chip appears when the label has its first member); the home number when it is counted (Q16) |
| Publish a case study | Create case study; fill EN, then NL; choose disciplines, primary discipline and labels; add result figures; set "figures confirmed"; publish per language; optionally "show on Home" | P11, P12 to P18, the related service pages, Home when flagged |
| Publish a blog post in Dutch only | Create post; fill NL only; publish NL | `/nl/blog/` and the article; not in `/blog/`; the switch on the article goes to `/blog/` |
| Reorder client logos | Drag to reorder; tick "show on Home" only for logos with "permission confirmed" | Home logo strip |
| Change a label tagline | Edit label; change EN and NL tagline; save | Home labels section and About |
| Read and export form submissions (Admin) | Open submissions; filter by date or language; export | Admin only |

**What an editor cannot change:** fixed page copy (home sections, About story, intros, Contact and Thank you text). Q24 asks whether that is acceptable.
**Rules the admin needs (for the architect):** a record cannot be published in a language whose required fields are empty; a client logo without "permission confirmed" cannot be shown; label anchor ids cannot be edited once live (redirects and links depend on them).
