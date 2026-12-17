# Meet the team | English copy

- Page ID: P10
- Template: T05 Team grid with label filter
- URL: `/about-us/meet-the-team/`
- Primary keyword: Bloodline team
- Secondary keywords used: the label names (filter and group headings, from CT4)
- Title: `Meet the team behind our labels | Bloodline` (43 characters)
- Meta description: `Meet the specialists behind Bloodline's labels. Filter the team by label and see who you would work with in the Netherlands and South Africa.` (141 characters)
- Status: English draft for approval, round 1, 2026-12-15; framing and card structure only (register item 7, due 2027-01-08)

> Conventions: see `global.md` (top) and `voice-guide.md`, section 1. No name, role, surname or photo is written here: they
> arrive with register item 7. The page lists only people with consent recorded (strategy Q17).

## 1. Heading and intro

- [fixed] Heading (h1): Meet the team
- [fixed] Intro (p): These are the people of the Bloodline team: the specialists behind our labels. Filter by label to see who you would work with.

## 2. Filter

- [fixed] Filter group name (nav aria-label): Filter the team by label
- [fixed] First chip, to the unfiltered page (a): All
- [CT4.name] Label chip, to ?label={anchor id} (a): {label name}
- [fixed] Result line, visually hidden, announced after filtering (p): Showing the {label name} team
- [fixed] Result line for All, visually hidden (p): Showing the whole team

> Chips appear only for labels with at least one published member, in the V2 label order. The filter works as plain links
> without scripts (the `/company/` redirects land on it). Empty states are in `global.md` section 8.

## 3. Team grid, grouped by label

- [CT4.name] Group heading (h2): {label name}
- [fixed] Group link, to /about-us/#{anchor id} (a): About {label name}
- [CT5.photo_alt] Photo alt, default pattern (img alt): {first name} {surname}, {role}
- [CT5.first_name, CT5.surname] Name (h3): {first name} {surname}
- [CT5.role] Role (p): {role}
- [CT7.display_name] Location, only when set (p): {city}

> Grouping gives the grid real headings (H2 per label, H3 per person) and the link to each label's About section that
> `technical-seo-requirements.md` section 10 asks for. On a filtered view one group shows.
> A member without a photo (strategy Q15) gets a tile with initials; the initials are decorative (`aria-hidden`), because
> the name is in the H3 below. The photo alt follows the pattern above in the page language, written per person once the
> client supplies roles (`technical-seo-requirements.md` section 11). Two Barts and two Ricks need surnames before launch
> (strategy N4).
> Role names in English come from the client (item 7). The Dutch roles are translated in the Dutch round unless the
> client sends its own titles.

## 4. Closing call to action

> The shared closing call to action in `global.md`, section 6, as written there.
