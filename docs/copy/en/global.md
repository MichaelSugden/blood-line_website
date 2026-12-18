# Shared blocks | English copy

- Page ID: none (blocks shared by every page)
- Template: header, menu drawer, footer, cookie banner, closing call to action, breadcrumbs, empty states
- URL: none
- Primary keyword: none
- Secondary keywords used: none
- Title: none
- Meta description: none
- Status: English draft for approval, round 1, 2026-12-15

> File conventions (the same in every file of this folder; full text in `voice-guide.md`, section 1):
> a shippable line starts with `- [field] Element (tag): ` and everything after `): ` is the exact text that ships.
> `field` is `fixed` for page copy or the content-type field it fills (`CT4.tagline`). `tag` is the HTML element.
> `{name}` is a value the template inserts. `[CONFIRM: ...]` holds a figure that must not be published until the client confirms it
> (register item 9); it never renders with its brackets. Lines starting with `>` are notes for the developer and never ship.

## 1. Header (every page)

- [fixed] Skip link (a): Skip to content
- [fixed] Logo image alt (img alt): Bloodline
- [fixed] Main navigation name (nav aria-label): Main
- [fixed] Nav item 1 (a): Home
- [fixed] Nav item 2 (a): Services
- [fixed] Nav item 3 (a): Case studies
- [fixed] Nav item 4 (a): About
- [fixed] Nav item 5 (a): Meet the team
- [fixed] Nav item 6 (a): Contact
- [fixed] Header button (a.v2-btn): Get in touch
- [fixed] LinkedIn icon link name (a aria-label): Bloodline on LinkedIn
- [fixed] Menu button name (button, visually hidden text): Menu

> Targets: nav items as in `sitemap.md`, "Navigation". The header button goes to `/contact/` (developer decision 2026-12-15:
> no booking at launch). V2 wrote "Case Studies" in title case beside "Meet the team" in sentence case; both now use sentence
> case. The logo alt follows `technical-seo-requirements.md` section 11 (V2 had "Bloodline, home"). Width check for the
> button in the V2 header: `worklog.md`, section 8.

## 2. Menu drawer (small screens)

- [fixed] Close button name (button, visually hidden text): Close menu
- [fixed] Drawer navigation name (nav aria-label): Main menu
> The drawer lists the six nav items of section 1, same text and order.
- [fixed] Drawer button (a.v2-btn): Get in touch

## 3. Language switch (proposed addition, strategy Q1)

- [fixed] Switch group name (nav aria-label): Language
- [fixed] Current language (span, aria-current): EN
- [fixed] Other language (a, lang="nl", hreflang="nl"): NL
- [fixed] Other language accessible name (a aria-label, lang="nl"): NL, Nederlands

> The link goes to the counterpart page; on a post with no Dutch version it goes to `/nl/blog/` (`page-requirements.md` P20).
> The Dutch pages mirror this: "NL" current, "EN" link named "EN, English" with `lang="en"`.
> Copy note (do not undo): the name is "NL, Nederlands", not "Nederlands". It starts with the visible label, so a speech
> user who says "click NL" reaches the link (WCAG 2.5.3, QA-m1, 2026-12-18); the language name stays for screen readers.

## 4. Breadcrumbs (every page except Home, Thank you and 404)

- [fixed] Breadcrumb navigation name (nav aria-label): Breadcrumb
- [fixed] First crumb (a): Home
- [fixed] Crumb names (a): Services, Case studies, About, Meet the team, Blog, Contact, Privacy policy, Terms of service

> The last crumb (`aria-current="page"`) is the record's H1 on service pages and posts, and the client name on case studies.

> Case studies end in the client name (Home, Case studies, NIBC), because the headline H1 is a full sentence.
> The separator is drawn by CSS, not typed.

## 5. Footer (every page)

- [fixed] Footer logo alt (img alt): Bloodline
- [fixed] Brand tagline (p): One team of specialists, connected by one Bloodline.
- [fixed] Column 1 heading (h2): Legal
- [fixed] Legal link 1 (a): Privacy policy
- [fixed] Legal link 2 (a): Terms of service
- [fixed] Legal link 3 (a): LinkedIn
- [fixed] Legal link 4, proposed addition Q21 (button): Cookie settings
- [fixed] Column 2 heading (h2): Quick links
- [fixed] Quick links (a): Home, Services, Case studies, About, Meet the team, Contact
- [fixed] Quick link, shown only when the language has a published post, Q20 (a): Blog
- [fixed] Column 3 heading (h2): Get in touch
- [fixed] Email link (a href="mailto:info@bloodline.agency"): info@bloodline.agency
- [fixed] Office hours (p): [CONFIRM: Monday to Friday, 9:00 to 17:00]
- [fixed] Copyright (p): {copyright sign} {current year} Bloodline. All rights reserved.

> Office hours come from the current footer (Monday to Friday, 9:00AM to 5:00PM) and are a commitment, so they sit under register item 9
> with a new question: which time zone? The Netherlands and South Africa share the hour in summer only. Until confirmed, the
> line is left out (the email link stays). `{copyright sign}` is the character U+00A9; the year is generated, not typed.
> V2 wrote "Privacy Policy" in title case; sentence case now, like the other links.

## 6. Shared closing call to action (every page except Contact, Thank you, Legal and 404)

- [fixed] Eyebrow (p): Get in touch
- [fixed] Heading (h2): Let's talk about your growth.
- [fixed] Intro (p): Ready to scale? Connect with our team of specialists today.
- [fixed] Primary button (a.v2-btn): Contact us
- [fixed] Second button (a.v2-ghost): Get in touch
- [fixed] Email button (a.v2-ghost, mailto): info@bloodline.agency

> Both buttons go to `/contact/`. On service pages the primary button goes to `/contact/?service=<slug>` so the form opens with
> that service chosen. The second button replaces V2's "Book a meeting" as the developer decided on 2026-12-15. It now sits
> beside "Contact us" with the same target, so the block has two buttons to one page: open question C1 in `worklog.md`
> proposes deleting the second button (one edit: remove that line). The accent word in the heading is "growth." as in V2.

## 7. Cookie banner (GTM GTM-PZGGLWLP behind consent)

- [fixed] Banner heading (h2): Cookies on this website
- [fixed] Banner text (p): We use necessary cookies to make this website work. With your permission, we also use analytics cookies to see how visitors use the site, so we can improve it.
- [fixed] Banner text, second line (p): You can change your choice at any time under Cookie settings at the bottom of every page.
- [fixed] Button 1 (button): Accept all
- [fixed] Button 2 (button): Reject all
- [fixed] Button 3 (button): Choose cookies
- [fixed] Privacy link (a): Read our privacy policy
- [fixed] Settings panel heading (h2): Cookie settings
- [fixed] Category 1 name (h3): Necessary
- [fixed] Category 1 text (p): Needed for the website to work. They are always on.
- [fixed] Category 1 state (span): Always on
- [fixed] Category 2 name (h3): Analytics
- [fixed] Category 2 text (p): Help us understand how visitors use the website, so we can improve it.
- [fixed] Category 3 name, only if the container has marketing tags (h3): Marketing
- [fixed] Category 3 text, only if the container has marketing tags (p): Used to measure our advertising and to show relevant ads on other websites.
- [fixed] Toggle state on (span, visually hidden): On
- [fixed] Toggle state off (span, visually hidden): Off
- [fixed] Save button (button): Save my choices

> "Accept all" and "Reject all" carry equal visual weight. The categories must match the tags in the GTM container: if the
> container has no marketing tags, category 3 and its text do not ship and the banner text stays as written. Nobody has read
> the container yet: open question C2. Consent mode (basic or advanced) is SEO-Q11. The banner text claims nothing about
> what the privacy policy says, so it stays true whatever text the client supplies (item 10).

## 8. Empty and fallback states (public pages)

- [fixed] Blog index with no published post in this language (p): No articles have been published in English.
- [fixed] Blog index, link under the empty line (a): Read our case studies
- [fixed] Team page with no published member (p): No team profiles are published at the moment. You can read about each of our labels on the About page.
- [fixed] Team page, link in that line (a): About page
- [fixed] Team filter with an unknown label in the address (p): No team members match this filter.
- [fixed] Team filter, reset link (a): Show the whole team
- [fixed] Case study filter with an unknown discipline in the address (p): No case studies match this filter.
- [fixed] Case study filter, reset link (a): Show all case studies

> Every empty line is true on an empty list and promises nothing about when content arrives. Sections that the strategy
> hides when empty (related case studies on P07 and P08, "Ideal for" on five service pages, the team link in a label
> section) need no text. `page-requirements.md` names no admin-facing empty state, so none is written here; the admin
> interface copy belongs to the web-app round if the developer wants it.
