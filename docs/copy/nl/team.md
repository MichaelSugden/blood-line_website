# Meet the team | Dutch copy

- Page ID: P10
- Template: T05 Team grid with label filter
- URL: `/nl/over-ons/team/`
- Primary keyword: team Bloodline
- Secondary keywords used: the label names (filter and group headings, from CT4)
- Title: `Maak kennis met ons team | Bloodline` (36 characters)
- Meta description: `Maak kennis met de specialisten achter de labels van Bloodline. Filter het team per label en zie met wie je samenwerkt.` (119 characters)
- Status: Dutch draft for approval, round 1, 2026-12-18; framing and card structure only (register item 7, due 2027-01-08)
- Source: team.md md5 e28f3e236d38c3f6b51edaced641a305

> Conventions: see `global.md` (top). No name, role or photo is written here (register item 7). Dutch role names: the
> client's own Dutch titles if it sends them, otherwise translated once the English roles arrive.

## 1. Heading and intro

- [fixed] Heading (h1): Maak kennis met het team
- [fixed] Intro (p): Dit is het team van Bloodline: de specialisten achter onze labels. Filter op label en zie met wie je zou samenwerken.

## 2. Filter

- [fixed] Filter group name (nav aria-label): Filter het team op label
- [fixed] First chip, to the unfiltered page (a): Alle
- [CT4.name] Label chip, to ?label={anchor id} (a): {label name}
- [fixed] Result line, visually hidden, announced after filtering (p): Het team van {label name} wordt getoond
- [fixed] Result line for All, visually hidden (p): Het hele team wordt getoond

## 3. Team grid, grouped by label

- [CT4.name] Group heading (h2): {label name}
- [fixed] Group link, to /nl/over-ons/#{anchor id} (a): Over {label name}
- [CT5.photo_alt] Photo alt, default pattern (img alt): {first name} {surname}, {role}
- [CT5.first_name, CT5.surname] Name (h3): {first name} {surname}
- [CT5.role] Role (p): {role}
- [CT7.display_name] Location, only when set (p): {city}

> The photo alt pattern is the same in Dutch; `{role}` and `{city}` take the Dutch values (N5).

## 4. Closing call to action

> The shared closing call to action in `global.md`, section 6, as written there.
