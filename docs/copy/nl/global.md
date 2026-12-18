# Shared blocks | Dutch copy

- Page ID: none (blocks shared by every page)
- Template: header, menu drawer, footer, cookie banner, closing call to action, breadcrumbs, empty states
- URL: none
- Primary keyword: none
- Secondary keywords used: none
- Title: none
- Meta description: none
- Status: Dutch draft for approval, round 1, 2026-12-18
- Source: global.md md5 c1bb5b48e53a36257db71cb0126b6e49

> File conventions: the same as the English files (`../voice-guide.md`, section 1). A shippable line starts with
> `- [field] Element (tag): ` and everything after `): ` is the exact Dutch text that ships. Element names stay in English so
> each Dutch line maps to its English sibling one to one; URLs in element names are the Dutch URLs. `{name}` is a value the
> template inserts. `[CONFIRM: ...]` holds a figure that must not be published until the client confirms it; the value
> inside is written in Dutch number format. Lines starting with `>` are notes for the developer and never ship.
> Dutch-round rules (je, accents, service names, number format): `../voice-guide.md`, section 5.

## 1. Header (every page)

- [fixed] Skip link (a): Naar de inhoud
- [fixed] Logo image alt (img alt): Bloodline
- [fixed] Main navigation name (nav aria-label): Hoofdnavigatie
- [fixed] Nav item 1 (a): Home
- [fixed] Nav item 2 (a): Diensten
- [fixed] Nav item 3 (a): Cases
- [fixed] Nav item 4 (a): Over ons
- [fixed] Nav item 5 (a): Team
- [fixed] Nav item 6 (a): Contact
- [fixed] Header button (a.v2-btn): Neem contact op
- [fixed] LinkedIn icon link name (a aria-label): Bloodline op LinkedIn
- [fixed] Menu button name (button, visually hidden text): Menu

> Targets: `/nl/`, `/nl/diensten/`, `/nl/cases/`, `/nl/over-ons/`, `/nl/over-ons/team/`, `/nl/contact/` (`sitemap.md`,
> Dutch navigation). The six labels confirm the strategy's proposals. "Team" is kept short on purpose: the Dutch header is
> measured in `worklog.md` section 8. "Neem contact op" is the one Dutch form of "Get in touch" on every surface.

## 2. Menu drawer (small screens)

- [fixed] Close button name (button, visually hidden text): Menu sluiten
- [fixed] Drawer navigation name (nav aria-label): Hoofdmenu
> The drawer lists the six nav items of section 1, same text and order.
- [fixed] Drawer button (a.v2-btn): Neem contact op

## 3. Language switch (proposed addition, strategy Q1)

- [fixed] Switch group name (nav aria-label): Taal
- [fixed] Current language (span, aria-current): NL
- [fixed] Other language (a, lang="en", hreflang="en"): EN
- [fixed] Other language accessible name (a aria-label, lang="en"): EN, English

> This block mirrors the English one: "NL" is current, and the link to the English counterpart is named "EN, English" with
> `lang="en"`, so a screen reader says it in English. On a Dutch page with no English counterpart (post B2) the link goes to
> `/blog/`. The tags differ from the English file on purpose (mirrored language); `worklog.md` section 5 lists it.
> Copy note (do not undo): the name is "EN, English", not "English". It starts with the visible label, so a speech user
> who says "klik EN" reaches the link (WCAG 2.5.3, QA-m1, 2026-12-18); the language name stays for screen readers.

## 4. Breadcrumbs (every page except Home, Thank you and 404)

- [fixed] Breadcrumb navigation name (nav aria-label): Kruimelpad
- [fixed] First crumb (a): Home
- [fixed] Crumb names (a): Diensten, Cases, Over ons, Team, Blog, Contact, Privacybeleid, Voorwaarden

> The last crumb is the record's H1 on service pages and posts, and the client name on case studies, as in English.

## 5. Footer (every page)

- [fixed] Footer logo alt (img alt): Bloodline
- [fixed] Brand tagline (p): Eén team van specialisten, verbonden door één Bloodline.
- [fixed] Column 1 heading (h2): Juridisch
- [fixed] Legal link 1 (a): Privacybeleid
- [fixed] Legal link 2 (a): Voorwaarden
- [fixed] Legal link 3 (a): LinkedIn
- [fixed] Legal link 4, proposed addition Q21 (button): Cookie-instellingen
- [fixed] Column 2 heading (h2): Snel naar
- [fixed] Quick links (a): Home, Diensten, Cases, Over ons, Team, Contact
- [fixed] Quick link, shown only when the language has a published post, Q20 (a): Blog
- [fixed] Column 3 heading (h2): Contact
- [fixed] Email link (a href="mailto:info@bloodline.agency"): info@bloodline.agency
- [fixed] Office hours (p): [CONFIRM: Maandag tot en met vrijdag, 9.00 tot 17.00 uur]
- [fixed] Copyright (p): {copyright sign} {current year} Bloodline. Alle rechten voorbehouden.

> Column 3 is a heading, not a button, so it reads "Contact" rather than the call to action "Neem contact op". The office
> hours line stays out until the client confirms the hours and the time zone (open question C3 in the English worklog).
> Dutch time is written "9.00 uur" with a full stop.

## 6. Shared closing call to action (every page except Contact, Thank you, Legal and 404)

- [fixed] Eyebrow (p): Neem contact op
- [fixed] Heading (h2): Laten we praten over je groei.
- [fixed] Intro (p): Klaar om op te schalen? Praat vandaag nog met onze specialisten.
> The intro is shorter than a word-for-word translation: the literal version ran one line longer than V2 at 97 of 115
> widths (`worklog.md` section 8).
- [fixed] Primary button (a.v2-btn): Stuur ons een bericht
- [fixed] Second button (a.v2-ghost): Neem contact op
- [fixed] Email button (a.v2-ghost, mailto): info@bloodline.agency

> Both buttons go to `/nl/contact/`; on service pages the primary button goes to `/nl/contact/?service=<value>` (which value
> the parameter carries in Dutch is open question N4 in `worklog.md`). "Contact us" and "Get in touch" both translate
> naturally to "Neem contact op", so the primary button says what happens on the contact page instead: you send a message.
> It promises no reply time and no booking. If the developer deletes the second button (English C1), the eyebrow and the
> primary button stay. The accent word in the heading is "groei.".

## 7. Cookie banner (GTM GTM-PZGGLWLP behind consent)

- [fixed] Banner heading (h2): Cookies op deze website
- [fixed] Banner text (p): We gebruiken noodzakelijke cookies om deze website te laten werken. Met je toestemming gebruiken we ook analytische cookies om te zien hoe bezoekers de site gebruiken, zodat we die kunnen verbeteren.
- [fixed] Banner text, second line (p): Je kunt je keuze altijd wijzigen via Cookie-instellingen onderaan elke pagina.
- [fixed] Button 1 (button): Alles accepteren
- [fixed] Button 2 (button): Alles weigeren
- [fixed] Button 3 (button): Cookies kiezen
- [fixed] Privacy link (a): Lees ons privacybeleid
- [fixed] Settings panel heading (h2): Cookie-instellingen
- [fixed] Category 1 name (h3): Noodzakelijk
- [fixed] Category 1 text (p): Nodig om de website te laten werken. Deze cookies staan altijd aan.
- [fixed] Category 1 state (span): Altijd aan
- [fixed] Category 2 name (h3): Analytisch
- [fixed] Category 2 text (p): Helpen ons te begrijpen hoe bezoekers de website gebruiken, zodat we die kunnen verbeteren.
- [fixed] Category 3 name, only if the container has marketing tags (h3): Marketing
- [fixed] Category 3 text, only if the container has marketing tags (p): Gebruikt om onze advertenties te meten en relevante advertenties te tonen op andere websites.
- [fixed] Toggle state on (span, visually hidden): Aan
- [fixed] Toggle state off (span, visually hidden): Uit
- [fixed] Save button (button): Mijn keuzes opslaan

> The privacy link goes to `/nl/privacybeleid/`. "Cookie-instellingen" in the second banner line is the same string as the
> footer button, so the line names a control the visitor can find. Category rules as in English (C2).

## 8. Empty and fallback states (public pages)

- [fixed] Blog index with no published post in this language (p): Er zijn geen artikelen in het Nederlands gepubliceerd.
- [fixed] Blog index, link under the empty line (a): Lees onze cases
- [fixed] Team page with no published member (p): Er staan op dit moment geen teamprofielen online. Over elk van onze labels lees je meer op de pagina Over ons.
- [fixed] Team page, link in that line (a): pagina Over ons
- [fixed] Team filter with an unknown label in the address (p): Er zijn geen teamleden die bij dit filter passen.
- [fixed] Team filter, reset link (a): Toon het hele team
- [fixed] Case study filter with an unknown discipline in the address (p): Er zijn geen cases die bij dit filter passen.
- [fixed] Case study filter, reset link (a): Toon alle cases

> Each empty line is true on an empty list and promises nothing about when content arrives: the blog line has no "nog"
> ("yet"), which would promise articles. Links: `/nl/cases/`, `/nl/over-ons/`.
