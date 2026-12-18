# Blog index | Dutch copy

- Page ID: P19
- Template: T08 Blog index (this file also holds the fixed strings of template T09, section 5)
- URL: `/nl/blog/`
- Primary keyword: Bloodline blog nl (reads "Bloodline blog" on the page)
- Secondary keywords used: marketinginzichten (intro)
- Title: `Blog: inzichten van onze specialisten | Bloodline` (49 characters)
- Meta description: `Artikelen van de specialisten van Bloodline over SEO, SEA, content, UX en development, voor marketeers en beslissers.` (117 characters)
- Status: Dutch draft for approval, round 1, 2026-12-18
- Source: blog.md md5 8cdda3e2c759f9aaf79eb2efb9423a32

> Conventions: see `global.md` (top). The Dutch index lists posts B1 (Dutch version) and B2 at launch. Page 2 and later:
> title `Blog, pagina {n} | Bloodline`.

## 1. Heading and intro

- [fixed] Heading (h1): Bloodline blog
- [fixed] Intro (p): Marketinginzichten van de specialisten achter onze labels, over SEO, SEA, content, UX en development. Geschreven voor marketeers en beslissers.

> "SEA" where the English says "paid media": it is the Dutch name for the topic of post B2, and the description says the
> same.

## 2. Post cards (newest first)

- [CT3.title] Card title, linked to the post (h2): {post title}
- [CT3.published_date] Date (time): {day} {month in words} {year}
- [CT4.name] Label, only when set (p): {label name}
- [CT3.excerpt] Excerpt (p): {excerpt}

> Dates are written "15 januari 2027" in Dutch (month in lower case, no leading zero).

## 3. Pagination

- [fixed] Pagination name (nav aria-label): Blogpagina's
- [fixed] Previous link (a): Nieuwere artikelen
- [fixed] Next link (a): Oudere artikelen
- [fixed] Page link name (a aria-label): Pagina {n}
- [fixed] Current page (span, aria-current): Pagina {n}

## 4. Closing call to action

> The shared closing call to action in `global.md`, section 6, as written there.

## 5. Fixed strings of the article template (T09, used by every post)

- [fixed] Published label (span): Gepubliceerd
- [fixed] Updated label, only when the updated date differs (span): Bijgewerkt
- [fixed] Author line, only when an author is set (p): Geschreven door {first name} {surname}, {role}
- [fixed] Label line, only when a label is set (p): {label name}
- [fixed] Related links heading, shown when a related service or case is set (h2): Verder lezen
- [fixed] Related service link pattern (a): {service name}
- [fixed] Related case link pattern (a): De case {client name}
- [fixed] More posts heading, hidden when there are none (h2): Meer artikelen

> The language switch on a post with no translation goes to the other language's blog index: on B2 it goes to `/blog/`.
