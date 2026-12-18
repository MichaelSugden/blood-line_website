# Case studies index | Dutch copy

- Page ID: P11
- Template: T06 Case study index (this file also holds the fixed strings of template T07, section 5)
- URL: `/nl/cases/`
- Primary keyword: marketing cases
- Secondary keywords used: client names (cards, from CT2)
- Title: `Marketing cases van één verbonden team | Bloodline` (50 characters)
- Meta description: `Cases van merkstrategie tot SEO, SEA, UX en campagnes: zo werken onze labels als één team voor klanten als NIBC, Indeed en Jack Link's.` (135 characters)
- Status: Dutch draft for approval, round 1, 2026-12-18
- Source: case-studies.md md5 3b69299b7d3a73b3f87e71279446e5d0

> Conventions: see `global.md` (top). "Cases" is the Dutch word on the page, in the navigation and in the URL; the primary
> keyword sits in the title and description, as in English.

## 1. Heading and intro

- [fixed] Heading (h1): Cases
- [fixed] Intro (p): Resultaten tellen, maar hoe je er komt telt ook. Deze cases laten zien hoe onze labels als één team werken, en wat er voor elke klant veranderde in helderheid, groei en impact.

## 2. Filter

- [fixed] Filter group name (nav aria-label): Filter cases op discipline
- [fixed] First chip, to the unfiltered page (a): Alle
- [CT1.name] Discipline chip, to ?service={slug} (a): {service name}
- [fixed] Result line, visually hidden, announced after filtering (p): Cases voor {service name} worden getoond

## 3. Case cards

- [CT2.client_name] Card client (p): {client name}
- [CT2.card_title] Card title, linked to the case (h2): {card title}
- [fixed] Discipline tags name, visually hidden (p): Disciplines:
- [CT1.name] Discipline tag, linked to the service page (a): {service name}

## 4. Closing call to action

> The shared closing call to action in `global.md`, section 6, as written there.

## 5. Fixed strings of the case study template (T07, used by P12 to P18)

- [fixed] Discipline tags name, visually hidden (p): Disciplines:
- [fixed] Result figures name, visually hidden (h2): Resultaten in één oogopslag
- [fixed] Section 1 number (span, aria-hidden): 01
- [fixed] Section 1 heading (h2): Over het bedrijf
- [fixed] Section 2 number (span, aria-hidden): 02
- [fixed] Section 2 heading (h2): De uitdaging
- [fixed] Section 3 number (span, aria-hidden): 03
- [fixed] Section 3 heading (h2): De strategie
- [fixed] Section 4 number (span, aria-hidden): 04
- [fixed] Section 4 heading (h2): De resultaten
- [fixed] Labels heading (h2): Betrokken labels
- [CT4.name] Label link, to /nl/over-ons/#{anchor id} (a): {label name}
- [fixed] More cases heading (h2): Meer cases
- [fixed] Image gallery name, only when more images are set (p): Meer van dit project

> Rules as in English: the figure block and its hidden heading render only with a confirmed figure; "Betrokken labels" is
> hidden until the label leads set the labels (Q9).
