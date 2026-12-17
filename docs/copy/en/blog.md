# Blog index | English copy

- Page ID: P19
- Template: T08 Blog index (this file also holds the fixed strings of template T09, section 5)
- URL: `/blog/`
- Primary keyword: Bloodline blog
- Secondary keywords used: marketing insights (intro)
- Title: `Blog: insights from our specialist labels | Bloodline` (53 characters)
- Meta description: `Articles from Bloodline's specialists on SEO, paid media, content, UX and development, written for marketing and business decision makers.` (138 characters)
- Status: English draft for approval, round 1, 2026-12-15

> Conventions: see `global.md` (top) and `voice-guide.md`, section 1. The navigation name is "Blog" (strategy Q19 default).
> With no English post published, this page is `noindex`, unlinked and shows the empty state in `global.md` section 8.
> Page 2 and later: title `Blog, page {n} | Bloodline` (`metadata.md`, rules for pages with no row).

## 1. Heading and intro

- [fixed] Heading (h1): Bloodline blog
- [fixed] Intro (p): Marketing insights from the specialists behind our labels, on SEO, paid media, content, UX and development. Written for marketing and business decision makers.

## 2. Post cards (newest first)

- [CT3.title] Card title, linked to the post (h2): {post title}
- [CT3.published_date] Date (time): {day} {month in words} {year}
- [CT4.name] Label, only when set (p): {label name}
- [CT3.excerpt] Excerpt (p): {excerpt}

> The cover image has an empty alt on the card (the title is the link text); the post page uses its alt. Dates are written
> "15 January 2027" in English (no ordinal, no leading zero).

## 3. Pagination

- [fixed] Pagination name (nav aria-label): Blog pages
- [fixed] Previous link (a): Newer articles
- [fixed] Next link (a): Older articles
- [fixed] Page link name (a aria-label): Page {n}
- [fixed] Current page (span, aria-current): Page {n}

> Newest first, so "next" leads to older posts and is named that way.

## 4. Closing call to action

> The shared closing call to action in `global.md`, section 6, as written there.

## 5. Fixed strings of the article template (T09, used by every post)

- [fixed] Published label (span): Published
- [fixed] Updated label, only when the updated date differs (span): Updated
- [fixed] Author line, only when an author is set (p): Written by {first name} {surname}, {role}
- [fixed] Label line, only when a label is set (p): {label name}
- [fixed] Related links heading, shown when a related service or case is set (h2): Related reading
- [fixed] Related service link pattern (a): {service name}
- [fixed] Related case link pattern (a): The {client name} case study
- [fixed] More posts heading, hidden when there are none (h2): More articles

> The language switch on a post with no translation goes to the other language's blog index (`page-requirements.md` P20).
