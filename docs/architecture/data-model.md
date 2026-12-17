# Data model | Bloodline | bloodline.agency on Replit

Phase 1 architecture, 2026-12-15. PostgreSQL 16 (Replit Helium) with Drizzle ORM in `lib/db/src/schema/`.
Related: `stack-decision.md` (why), `api-design.md` (endpoints), `auth-and-roles.md` (who may write what).

## 1. Conventions

- Primary keys: `uuid` default `gen_random_uuid()`, except where noted.
- Timestamps: `timestamptz`, default `now()`. `updated_at` is set by the application on every update.
- Text that a visitor sees is never stored with internal notes beside it in the same field; private notes have their own
  columns and are never rendered.
- Every content parent row carries `version integer not null default 1`, incremented on each update. An update must send
  the version it read; a mismatch answers 409 (two label leads editing the same record).
- Every content parent row carries `created_by` and `updated_by` (`uuid` references `users.id`, `on delete set null`).
- Content status enum `content_status`: `draft`, `published`, `archived`. Only `published` rows are public.
- Locale enum `locale`: `en`, `nl`.
- Slugs: `^[a-z0-9]+(?:-[a-z0-9]+)*$`, 1 to 120 characters, unique per content type and locale.
- SEO fields: every `meta_title` and `meta_description` column (services, case studies, posts, fixed pages) is checked
  by the publish schema. Publish is blocked when the title as it appears in `<title>` (including any site name the
  server appends) is longer than 60 characters, or the description is longer than 155. Characters are counted as the
  visitor sees them: user perceived characters (`Intl.Segmenter`, grapheme granularity) of the plain text, not bytes
  or UTF-16 code units. The admin counter uses the same function.
- Rich text: stored as a JSON document (TipTap/ProseMirror shape) limited to an allow list of nodes: paragraph, heading
  (levels 2 to 4), bullet list, ordered list, list item, blockquote, hard break, and marks bold, italic, link (`http`,
  `https`, `mailto` or a site relative path only). Blog bodies also allow an `image` node holding a media id. It is rendered
  to HTML on the server by `lib/content` with every text node escaped; raw HTML is never stored or rendered.
- Deletion: content is archived, not deleted. Hard delete is Admin only and is refused while other rows reference the row
  (`on delete restrict`).

## 2. Entity list

| # | Table | Purpose | Rows at launch (source) |
|---|---|---|---|
| 1 | `users` | Admin and Editor accounts | 2 or more (developer) |
| 2 | `sessions` | Server side login sessions | runtime |
| 3 | `auth_tokens` | Invitation and password reset tokens | runtime |
| 4 | `rate_limits` | Login and form throttling counters | runtime |
| 5 | `media`, `media_translations` | Uploaded files and their alt text per language | referenced subset of 194 (intake) |
| 6 | `labels`, `label_translations` | The five group labels (sections on About) | 5 (inventory "The group") |
| 7 | `locations`, `location_translations`, `location_labels` | Offices and which labels sit there | 7 (inventory "Locations") |
| 8 | `services`, `service_translations`, `service_labels` | The six disciplines (one page each, strategy decision S1) | 6 (inventory "Services") |
| 9 | `team_members`, `team_member_translations`, `team_member_labels` | People on the team page | 43 (rest/team-member.json) |
| 10 | `client_logos` | Logo strip | 19 (inventory "Client logos") |
| 11 | `case_studies`, `case_study_translations`, `case_study_services`, `case_study_labels`, `case_study_gallery` | Case studies, discipline tags, labels involved, extra images | 7 (rest/case-study.json) |
| 12 | `posts`, `post_translations`, `post_services`, `post_media_refs` | Blog posts, their disciplines and the images inside their bodies | 0 (rest/posts.json), proposal 3 (strategy Q18) |
| 13 | `fixed_page_translations` | SEO fields for fixed pages, body for legal pages | 12 page keys x 2 locales |
| 14 | `site_settings` | One row: organisation data, recipients, counters | 1 |
| 15 | `contact_submissions` | Contact form entries | 0 |
| 16 | `redirects` | 301 table | 10 from strategy proposal, final count from SEO |
| 17 | `audit_log` | Who changed what and when | runtime |

## 3. Bilingual model

- Language neutral facts (images, order, dates, relations, status) live on the parent row. Everything a visitor reads in
  a language, plus the slug, lives in a `*_translations` row with primary key `(parent_id, locale)`.
- Each translation row has `is_published boolean default false` (strategy `page-requirements.md` section 2: "a published
  flag per language"). An item is visible in a locale when the parent `status = 'published'` and that locale's row has
  `is_published = true`.
- Required locales per content type are a code constant in `lib/content/locales.ts`:
  `labels, locations, services, team_members, case_studies, fixed pages: ['en', 'nl']` (brief: every managed
  item exists in both languages); `posts: ['en', 'nl']` by default, switchable to "any one locale" if the developer accepts
  strategy Q18 (gap G1 in the worklog). For a type that requires both, the publish endpoint publishes both languages
  together or neither; per language publishing is only possible for a type whose constant allows it.
- Client logos have no translated text (the client name is the alt text in both languages), so they have no
  translations table.
- Publish rule: a locale can be published only when its translation row passes the Zod publish schema (all required text
  present, slug valid and unique, every referenced image has alt text in that locale or is decorative). The API answers
  422 with the list of missing fields per locale.
- No fallback: the site never shows English text on a Dutch page or the reverse. Anything not visible in a locale is a
  404 in that locale.
- Dutch copy equal to English: the publish schema warns (does not block) when a Dutch text field equals its English
  counterpart and the value is not on the allow list in strategy `page-requirements.md` section 1.5; the build gate uses
  the full check described there.
- hreflang: emitted only when both language versions of an item are published: `en` and `nl`, plus `x-default`
  pointing to the English URL. A single language item (for example a Dutch only blog post) gets no hreflang and no
  `x-default`. Every type except posts requires both locales, so only blog posts can lack a counterpart. The
  language switch links to the counterpart; if there is none (a single language post), it links to the other
  locale's blog index (strategy `sitemap.md`, language rules).
- Slug change on a published translation: the old URL is added to `redirects` (`source = 'slug_change'`) in the same
  transaction.
- Fixed page URLs (home, services overview, about, team, case study index, blog index, contact, thank you, privacy,
  terms) and the route prefixes (`/case-study/` and `/nl/cases/`, `/services/` and `/nl/diensten/`, `/blog/` and
  `/nl/blog/`) are code in `lib/i18n/routes.ts`, taken from strategy `sitemap.md`. Item slugs come from the database.

## 4. Tables

Column notation: `name type [null] [default] [constraint]`. Columns are `not null` unless marked `null`.

### 4.1 `users`
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| email | text unique | stored lowercased and trimmed; unique index on `email` |
| name | text | display name in the admin |
| role | enum `user_role` (`admin`, `editor`) | |
| status | enum `user_status` (`invited`, `active`, `disabled`) | default `invited` |
| password_hash | text null | `scrypt$<N>$<r>$<p>$<salt b64>$<hash b64>`; null until the invitation is accepted |
| password_changed_at | timestamptz null | sessions created before this are invalid |
| last_login_at | timestamptz null | |
| created_by | uuid null references users | |
| created_at, updated_at | timestamptz | |

Rule: at least one `active` Admin must remain; the API refuses to disable, demote or delete the last one.

### 4.2 `sessions`
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| user_id | uuid references users on delete cascade | index |
| token_hash | text unique | SHA-256 of the cookie token, hex; the token itself is never stored |
| created_at | timestamptz | |
| last_seen_at | timestamptz | updated at most once a minute |
| idle_expires_at | timestamptz | last_seen_at + 2 hours |
| absolute_expires_at | timestamptz | created_at + 12 hours |
| ip_hash | text null | HMAC-SHA-256(`APP_SECRET`, ip), for the sessions list only |
| user_agent | text null | first 200 characters |

### 4.3 `auth_tokens`
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| user_id | uuid references users on delete cascade | |
| purpose | enum (`invite`, `password_reset`) | |
| token_hash | text unique | SHA-256 of the token |
| expires_at | timestamptz | invite 72 hours, reset 1 hour |
| used_at | timestamptz null | single use |
| created_by | uuid null references users | the Admin who invited, or null for a self service reset |
| created_at | timestamptz | |

Creating a new token of the same purpose for a user marks older unused ones used.

### 4.4 `rate_limits`
| Column | Type | Notes |
|---|---|---|
| key | text pk | for example `login:email:<email hash>`, `login:ip:<ip hash>`, `contact:ip:<ip hash>` |
| count | integer | failures or hits in the window |
| window_started_at | timestamptz | |
| locked_until | timestamptz null | |

Kept in PostgreSQL so limits hold across Autoscale instances. Rows older than a day are deleted by the daily cleanup.

### 4.5 `media` and `media_translations`
`media`:
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| kind | enum `media_kind` (`image`, `svg`) | |
| original_filename | text | shown in the admin only |
| mime_type | text | from the file bytes |
| sha256 | text unique | duplicate uploads return the existing row |
| width, height | integer null | null for SVG without a viewBox size |
| bytes | integer | original size |
| storage_key | text | original file key |
| variants | jsonb | array of `{ width, format ('avif','webp','jpeg','png'), key, bytes }`; empty for SVG |
| focal_x, focal_y | real null | 0 to 1, crop focus for cards |
| is_decorative | boolean default false | when true, alt is empty by design |
| legacy_wp_id | integer null unique | WordPress media id (import only) |
| legacy_url | text null | WordPress `source_url` |
| created_by, created_at | | |

`media_translations` (pk `media_id, locale`): `alt text` (1 to 250 characters), `caption text null`.

Delete rule: refused while any foreign key, `case_study_gallery` row or `post_media_refs` row points at the media (all media foreign keys use
`on delete restrict`).

### 4.6 `labels` and `label_translations`
`labels`:
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| key | text unique | `aspen-digital`, `bloodline-apps`, `digitl-sky`, `vandenbusken`, `rank-monitor`; used as the About section anchor and the `?label=` team filter in both languages (strategy `sitemap.md`, `redirects.md` note B); not editable after publish |
| name | text | brand name, not translated ("vandenbusken" keeps its lower case) |
| logo_media_id | uuid null references media | |
| logo_dark_media_id | uuid null references media | for dark backgrounds |
| lead_reviewer_name | text null | private (register item 5) |
| sort_order | integer | |
| status, version, created_*, updated_* | | |

`label_translations` (pk `label_id, locale`): `discipline text` (for example "SEO & SEA"), `tagline text`,
`description jsonb` (rich text), `website_url text null` (per language, strategy Q29), `is_published`.
A label's countries are derived from `location_labels`.

### 4.7 `locations`, `location_translations`, `location_labels`
`locations`: `id`, `country_code char(2)` (ISO 3166-1, `NL`, `ZA`, `ES`), `region` enum (`europe`, `africa`; for the
two home cards), `address text null`, `sort_order`, `status`, `version`, audit columns. Country names come from
`Intl.DisplayNames` in the page locale (strategy CT7 "country (EN/NL)").
`location_translations` (pk `location_id, locale`): `city text` (for example "Cape Town" and "Kaapstad"),
`display_name text` (for example "Gqeberha (Port Elizabeth)"), `is_published`.
`location_labels` (pk `location_id, label_id`, both `on delete cascade`): which labels work from which office.

### 4.8 `services` and `service_translations`
`services`: `id`, `key text unique` (stable id used by the contact form and the `?service=` filter, for example
`brand-strategy`), `anchor text unique` (id of its teaser on the overview, shared by both languages and kept from the
current site, for example `technology`), `icon text null` (name from the design's icon set), `sort_order`, `status`,
`version`, audit columns.
`service_labels` (pk `service_id, label_id`, `sort_order`): labels that deliver the service (strategy CT1).
`service_translations` (pk `service_id, locale`; unique `(locale, slug)`):
| Column | Type | Notes |
|---|---|---|
| slug | text | service page slug (strategy P03 to P08) |
| name | text | full name, for example "Strategic Growth & Brand Strategy" |
| short_name | text | tag text on case study cards, for example "Strategic Growth" |
| subtitle | text | subtitle line |
| intro | jsonb | rich text |
| summary | text | teaser text on the overview |
| key_services | jsonb | array of strings, 1 to 12 |
| ideal_for | jsonb null | optional array of strings |
| process_steps | jsonb | array of `{ title, text }`, exactly 4 (strategy CT1) |
| form_label | text | option text in the contact form |
| is_published | boolean | |
| meta_title | text | publish blocked above 60 characters (section 1, SEO fields) |
| meta_description | text | publish blocked above 155 characters (section 1, SEO fields) |
| og_media_id | uuid null references media | |

### 4.9 `team_members` and `team_member_translations`
`team_members`:
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| first_name | text | |
| last_name | text null | due from the client (register item 7) |
| photo_media_id | uuid null references media | a member without a photo shows the design's placeholder; on upload from the team form the alt text is prefilled as "first name surname, role" (strategy CT5) |
| location_id | uuid null references locations | optional (strategy CT5) |
| linkedin_url | text null | |
| consent_recorded_at | timestamptz null | private; name and photo consent (strategy Q17, register item 7) |
| sort_order | integer | order within the team page |
| legacy_wp_id | integer null unique | |
| status, version, audit columns | | |

`team_member_labels` (pk `team_member_id, label_id`, `label_id` references labels `on delete restrict`, `sort_order`): at
least one row per member. A join table supports both answers to strategy Q16 (one label each by default; several if the
client says so) without a schema change. The publish check enforces "exactly one" until Q16 is answered otherwise.

`team_member_translations` (pk `team_member_id, locale`): `role text null` (job title; register item 7), `is_published`.
Team members have no public page of their own, so no slug.

Publish rule (strategy Q17 default): a team member can be published only when `consent_recorded_at` is set. `role` is optional for publishing at launch; whether it becomes required once
register item 7 is delivered is open question N4 in the worklog.

### 4.10 `client_logos`
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| name | text | used as the image alt text in both languages |
| logo_media_id | uuid references media | |
| website_url | text null | |
| show_on_home | boolean default false | |
| related_case_study_id | uuid null references case_studies on delete set null | strategy CT6 |
| sort_order | integer | |
| permission_confirmed_at | timestamptz null | register item 8; private, never rendered |
| permission_note | text null | private, never rendered |
| status, version, audit columns | | |

Publish rule: `status = 'published'` requires `permission_confirmed_at` to be set. A logo without confirmed permission
cannot appear on the site.

### 4.11 `case_studies`, `case_study_translations`, `case_study_services`
`case_studies`:
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| client_name | text | "ForaVida", "Jack Link's" |
| card_media_id | uuid references media | listing card image (current `featured_media`) |
| hero_media_id | uuid null references media | |
| about_media_id, challenge_media_id, strategy_media_id, results_media_id | uuid null references media | one optional image per section, so bodies hold no inline images |
| primary_service_id | uuid references services | the discipline shown on the card; must be one of its `case_study_services` |
| show_on_home | boolean default false | |
| figures_confirmed_at | timestamptz null | private (register item 9); result figures are rendered only when set |
| owner_label_lead | text null | private |
| published_at | timestamptz | shown date and sort fallback |
| sort_order | integer | manual order on the index |
| legacy_wp_id | integer null unique | |
| status, version, audit columns | | |

`case_study_translations` (pk `case_study_id, locale`; unique `(locale, slug)`):
| Column | Type | Notes |
|---|---|---|
| slug | text | English keeps the current 7 slugs (strategy `redirects.md` note A) |
| title | text | headline, H1 |
| card_title | text | short title on cards |
| subtitle | text | intro line under the title |
| card_summary | text | text on cards |
| metrics | jsonb | array of `{ value, label }`, 0 to 4, for example `{ "value": "+38%", "label": "visibility" }` |
| about_company, challenge, strategy, results | jsonb | rich text, the four numbered sections |
| meta_title, meta_description | text | |
| og_media_id | uuid null references media | defaults to `card_media_id` when null |
| is_published | boolean | |

`case_study_services` (pk `case_study_id, service_id`; `sort_order integer`): discipline tags, 1 to 4 per case study.
`case_study_labels` (pk `case_study_id, label_id`; `sort_order`): labels involved, 0 or more.
`case_study_gallery` (pk `case_study_id, media_id`, media `on delete restrict`; `sort_order`): optional extra images.

"More case studies" is computed (three other published case studies, sharing a service first, then newest), not stored.

### 4.12 `posts`, `post_translations`, `post_media_refs`
`posts`: `id`, `cover_media_id uuid references media`, `author_team_member_id uuid null references team_members on delete
set null`, `label_id uuid null references labels`, `related_case_study_id uuid null references case_studies on delete set
null`, `published_at timestamptz` (a future date schedules the post: it stays hidden until then), `status`, `version`,
audit columns. `updated_at` is shown as the updated date.
`post_services` (pk `post_id, service_id`): optional disciplines.
Categories are not modelled until strategy Q19 is answered (default: none at launch).
`post_translations` (pk `post_id, locale`; unique `(locale, slug)`): `slug`, `title`, `excerpt text`, `body jsonb`,
`meta_title`, `meta_description`, `og_media_id uuid null`, `is_published`. A post may have one translation row only
when the locale constant allows it (gap G1).
`post_media_refs` (pk `post_id, locale, media_id`; `media_id` references media `on delete restrict`): rebuilt from the
body's image nodes on every save, so a media file used inside a post cannot be deleted.

### 4.13 `fixed_page_translations`
Fixed page copy is written by the copywriter and lives in code (strategy Q24 default). Their SEO fields and the legal
texts are data, so they can change without a release.
| Column | Type | Notes |
|---|---|---|
| page_key | text | one of `home`, `services`, `about`, `team`, `case_studies`, `blog`, `contact`, `thank_you`, `privacy`, `terms`, `not_found`, `blog_empty` (check constraint) |
| locale | locale | pk `(page_key, locale)` |
| meta_title | text | |
| meta_description | text | |
| og_media_id | uuid null references media | |
| noindex | boolean default false | true for `thank_you` and `not_found` |
| body | jsonb null | used only by `privacy` and `terms` (register item 10) |
| updated_by, updated_at, version | | |

### 4.14 `site_settings`
One row (`id integer pk default 1 check (id = 1)`).
| Column | Type | Notes |
|---|---|---|
| organization_name | text | "Bloodline" (JSON-LD) |
| legal_name | text null | |
| public_email | text | `info@bloodline.agency` |
| opening_hours | jsonb | per locale display text |
| same_as | jsonb | array of profile URLs (LinkedIn) for JSON-LD |
| default_og_media_id | uuid null references media | |
| contact_recipients | jsonb | array of email addresses (register item 11); Admin only |
| submission_retention_months | integer default 24 | open question in the worklog |
| content_version | integer default 1 | incremented on every publish or unpublish; used if an HTML cache is added |
| redirects_version | integer default 1 | incremented on every redirect change |
| updated_by, updated_at | | |

### 4.15 `contact_submissions`
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| created_at | timestamptz | index |
| locale | locale | page language |
| name | text | 1 to 120 |
| email | text | valid address, 3 to 254 |
| company | text null | max 160 |
| topic | text | one of the form option keys (service keys plus `full-service`, `other`) |
| message | text null | max 5000 |
| source_path | text | page the form was on |
| privacy_notice_version | text | version of the privacy notice shown beside the form (strategy CT8) |
| ip_hash | text null | HMAC-SHA-256(`APP_SECRET`, ip) |
| user_agent | text null | first 200 characters |
| status | enum (`new`, `read`, `archived`) | default `new` |
| email_status | enum (`pending`, `sent`, `failed`) | default `pending` |
| email_attempts | integer default 0 | |
| email_last_error | text null | short code only, for example `provider-422` or `timeout` |
| emailed_at | timestamptz null | |

Honeypot and too fast submissions are not stored (see `api-design.md`).
Retention: rows older than `submission_retention_months` are deleted by the daily cleanup.

### 4.16 `redirects`
| Column | Type | Notes |
|---|---|---|
| id | uuid pk | |
| from_path | text unique | normalised: starts with `/`, lower case, trailing slash unless the last segment ends in a file extension (`.xml`, `.txt`), no query or fragment |
| to_path | text | site relative path (may carry `?label=` or `#anchor`) or an absolute `https` URL |
| status_code | integer default 301 | check `in (301, 302, 410)`; 410 needs an empty `to_path` |
| source | enum (`migration`, `slug_change`, `manual`) | |
| note | text null | private |
| hits | integer default 0 | |
| last_hit_at | timestamptz null | |
| created_by, created_at, updated_at | | |

Checks on save (application): no chains (targets resolved to the final destination), no loops, `from_path` is not a live
page.

### 4.17 `audit_log`
`id bigserial pk`, `at timestamptz`, `user_id uuid null references users on delete set null`, `action text` (`create`,
`update`, `publish`, `unpublish`, `archive`, `delete`, `login`, `login_failed`, `logout`, `invite`, `role_change`,
`password_reset`, `export`), `entity_type text null`, `entity_id text null`, `details jsonb` (changed field names, never
values or passwords). Kept 12 months.

## 5. Relationships

```
users 1..* sessions, auth_tokens, audit_log
labels *..* team_members (team_member_labels, restrict on label)
labels *..* services (service_labels)
labels *..* case_studies (case_study_labels)
locations 0..* team_members (optional)
labels *..* locations (location_labels)
services *..* case_studies (case_study_services)
team_members 0..* posts (author, optional)
labels 0..* posts, case_studies 0..* posts (optional)
services 1..* case_studies (primary_service_id)
media 0..* every *_media_id column, case_study_gallery and post_media_refs (all restrict)
every content parent 1..2 *_translations (one per locale)
```

## 6. Ownership and write rules

| Data | Editor | Admin | Public |
|---|---|---|---|
| Case studies, posts, team members, labels, client logos, locations, services, media | create, edit, publish, archive, reorder | same, plus hard delete | read published only |
| Client logo permission fields, team member consent (`consent_recorded_at`) | read | write | never |
| Case study `figures_confirmed_at` (register item 9) | write | write | never (controls whether figures render) |
| Fixed page SEO fields | edit | edit | read |
| Legal page bodies (`privacy`, `terms`) | read | edit | read |
| Redirects | read | full | served as 301 |
| Site settings | read (except recipients) | full | organisation fields in JSON-LD |
| Contact submissions | none | read, mark, export, delete, resend | create only (through the form) |
| Users | own profile and password | full | none |
| Audit log | none | read | none |

## 7. Indexes beyond primary and unique keys

- `(locale, slug)` unique on every translation table that has a slug.
- `status, sort_order` on every content parent.
- `posts (status, published_at desc)`.
- `contact_submissions (created_at desc)`, `(status)`.
- `sessions (user_id)`, `sessions (absolute_expires_at)` for cleanup.
- `audit_log (at desc)`, `(entity_type, entity_id)`.

## 8. Import from WordPress (`scripts/import-wordpress.ts`)

| Source | Target | Notes |
|---|---|---|
| `rest/case-study.json` (7) | `case_studies`, English `case_study_translations` | slug, title, date, `featured_media` to `card_media_id` (all 7 exist in the media export); body sections come from the approved copy, not from the Elementor output |
| `rest/team-member.json` (43) | `team_members` | `title.rendered` to `first_name`; `company` term ids 26, 27, 28 to `team_member_labels` rows for Aspen Digital, Digitl Sky, vandenbusken; `consent_recorded_at` stays empty until the client records consent (Q17), so imported members import as drafts; the `row` taxonomy (ids 29, 30, a layout split) is dropped |
| `rest/company.json` (3) and inventory "The group" (5) | `labels` | five labels, two with no members yet |
| inventory "Locations", "Services", "Client logos" | `locations`, `services`, `client_logos` | names only; text from approved copy |
| `rest/media-*.json` (194) | `media` | only referenced files; `legacy_wp_id`, `legacy_url` kept |
| `rest/agency.json` (5), `rest/pages.json` (9) | none | content captured for copy; URLs go to `redirects` |

The script is idempotent (matches on `legacy_wp_id` or `key`), runs against one target given explicitly, and prints a
count per table with a floor: it exits non zero unless it finds 7 case studies, 43 team members, 5 labels, 6 services and
7 locations after the run.
