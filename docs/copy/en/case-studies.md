# Case studies index | English copy

- Page ID: P11
- Template: T06 Case study index (this file also holds the fixed strings of template T07, section 5)
- URL: `/case-studies/`
- Primary keyword: marketing agency case studies
- Secondary keywords used: client names (cards, from CT2)
- Title: `Marketing case studies from one connected team | Bloodline` (58 characters)
- Meta description: `Case studies from brand strategy to SEO, SEA, UX and campaigns: see how our labels work as one team for clients such as NIBC, Indeed and Jack Link's.` (149 characters)
- Status: English draft for approval, round 1, 2026-12-15

> Conventions: see `global.md` (top) and `voice-guide.md`, section 1. Source: current `case-studies.md` capture.

## 1. Heading and intro

- [fixed] Heading (h1): Case studies
- [fixed] Intro (p): Results matter, but how you get there matters too. These case studies show how our labels work as one team, and what changed for each client in clarity, growth and impact.

> The primary keyword sits in the title and description; in the visible copy "case studies" plus the client names carry
> the page, because "marketing agency case studies" in a sentence would read as stuffing.

## 2. Filter

- [fixed] Filter group name (nav aria-label): Filter case studies by discipline
- [fixed] First chip, to the unfiltered page (a): All
- [CT1.name] Discipline chip, to ?service={slug} (a): {service name}
- [fixed] Result line, visually hidden, announced after filtering (p): Showing case studies for {service name}

> Chips appear only for disciplines with at least one published case. The parameter name is SEO-Q6. Empty state:
> `global.md` section 8.

## 3. Case cards

- [CT2.client_name] Card client (p): {client name}
- [CT2.card_title] Card title, linked to the case (h2): {card title}
- [fixed] Discipline tags name, visually hidden (p): Disciplines:
- [CT1.name] Discipline tag, linked to the service page (a): {service name}

> Card images have an empty alt (the title is the link text). Card titles are in each `case-<client>.md` file. Cards are
> H2 here because the index has no other section heading between the H1 and the cards.

## 4. Closing call to action

> The shared closing call to action in `global.md`, section 6, as written there.

## 5. Fixed strings of the case study template (T07, used by P12 to P18)

- [fixed] Discipline tags name, visually hidden (p): Disciplines:
- [fixed] Result figures name, visually hidden (h2): Results at a glance
- [fixed] Section 1 number (span, aria-hidden): 01
- [fixed] Section 1 heading (h2): About the company
- [fixed] Section 2 number (span, aria-hidden): 02
- [fixed] Section 2 heading (h2): The challenge
- [fixed] Section 3 number (span, aria-hidden): 03
- [fixed] Section 3 heading (h2): The strategy
- [fixed] Section 4 number (span, aria-hidden): 04
- [fixed] Section 4 heading (h2): The results
- [fixed] Labels heading (h2): Labels involved
- [CT4.name] Label link, to /about-us/#{anchor id} (a): {label name}
- [fixed] More cases heading (h2): More case studies
- [fixed] Image gallery name, only when more images are set (p): More from this project

> "Results at a glance" names the two headline figures for screen readers and keeps the heading order without a visible
> heading. While a case's figures are unconfirmed (register item 9), its figure block does not render, so the hidden
> heading goes with it. "Labels involved" is hidden until the label leads set the labels (Q9).
