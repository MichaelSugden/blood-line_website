# API design | Bloodline | bloodline.agency on Replit

Phase 1 architecture, 2026-12-15. Related: `data-model.md`, `auth-and-roles.md`, `stack-decision.md`.

Three servers share one database (layout in `stack-decision.md` section 4):
- **Site server** (`artifacts/site`, paths `/`): public HTML, the contact form POST, media, sitemap, robots, redirects.
- **API server** (`artifacts/api-server`, paths `/api`): JSON for the admin panel and auth. Described in
  `lib/api-spec/openapi.yaml`; Orval generates the Zod schemas and React Query hooks (Replit's default).
- **Admin app** (`artifacts/admin`, paths `/admin`): static files only; it calls `/api`.

## 1. Common rules

- JSON bodies only on `/api` (`Content-Type: application/json`), except the media upload (`multipart/form-data`). Body
  limit 100 KB for JSON, 20 MB for uploads.
- Every request body and query is parsed with the generated Zod schema; unknown fields are rejected.
- Error shape: `{ "error": { "code": "validation_failed", "message": "...", "fields": { "en.slug": "taken" } } }`.
- Status codes: 400 malformed, 401 no session, 403 role not allowed or Origin check failed, 404 not found, 409 version
  conflict or slug taken, 413 too large, 415 wrong type, 422 publish rules failed, 429 rate limited (with
  `Retry-After`), 500 unexpected (logged with a request id, no detail to the client).
- Auth on `/api/admin/*`: a valid session cookie; role checks per endpoint (matrix in `auth-and-roles.md`). State changing
  methods also need the Origin check and the `X-Requested-With: bloodline-admin` header (CSRF, `auth-and-roles.md`).
- Admin responses send `Cache-Control: no-store`.
- Lists: `?page=1&pageSize=50` (max 100), `?status=`, `?q=` (search on title or name), sorted by `sort_order` unless
  stated. Response `{ items: [...], total, page, pageSize }`.
- Content writes: `PUT` sends the full record with both translations and the `version` read; the server answers 409 with
  the current record when the version moved.
- Every write appends to `audit_log`; every publish, unpublish and reorder increments `site_settings.content_version`.

Content record shape (case study example; other types follow their tables in `data-model.md`):
```json
{
  "id": "uuid",
  "version": 3,
  "status": "draft",
  "clientName": "ForaVida",
  "labelId": "uuid",
  "cardMediaId": "uuid",
  "serviceIds": ["uuid"],
  "publishedAt": "2026-04-15T00:00:00Z",
  "translations": {
    "en": { "slug": "foravida", "title": "...", "subtitle": "...", "metrics": [{ "value": "+38%", "label": "visibility" }], "aboutCompany": {}, "challenge": {}, "strategy": {}, "results": {}, "metaTitle": "...", "metaDescription": "..." },
    "nl": { "slug": "foravida", "title": "..." }
  }
}
```

## 2. Public routes (site server)

All return complete server rendered HTML (title, meta, canonical, hreflang, Open Graph, JSON-LD in the first response).
Route prefixes come from strategy `sitemap.md`; English shown, Dutch per that file.

| Method | Path (EN; NL) | Loader | Errors |
|---|---|---|---|
| GET | `/`; `/nl/` | published labels, locations, client logos with `show_on_home` (permission confirmed), case studies with `show_on_home`, counts of labels, locations and published team members (strategy "Derived figures"), home SEO | |
| GET | `/services/`; `/nl/diensten/` | published services | |
| GET | `/services/:slug/`; `/nl/diensten/:slug/` | service by `(locale, slug)`, its case studies, labels | 404 unknown or unpublished |
| GET | `/about-us/`; `/nl/over-ons/` | labels with translations, locations | |
| GET | `/about-us/meet-the-team/?label=<key>`; `/nl/over-ons/team/?label=<key>` | team members (filtered on the server when `label` is a known key; unknown key shows all) | canonical always without the query |
| GET | `/case-studies/?service=<key>`; `/nl/cases/?service=<key>` | case studies, services for the filter | canonical without the query |
| GET | `/case-study/:slug/`; `/nl/cases/:slug/` | case study by `(locale, slug)`, its services, three related | 404 |
| GET | `/blog/`; `/nl/blog/` | published posts with `published_at <= now()`, 12 per page, `?page=n` | page beyond range 404 |
| GET | `/blog/:slug/`; `/nl/blog/:slug/` | post by `(locale, slug)` | 404, including scheduled posts |
| GET | `/contact/`; `/nl/contact/` | locations, services (form options), form token | |
| POST | `/contact/`; `/nl/contact/` | contact form, see section 3 | |
| GET | `/thank-you/`; `/nl/bedankt/` | none; `noindex` | |
| GET | `/privacy-policy/`, `/terms-of-service/`; `/nl/privacybeleid/`, `/nl/voorwaarden/` | `fixed_page_translations.body` | 404 until the client text exists (register item 10) |
| GET | `/media/*key` | stream from App Storage | 404 unknown key |
| GET | `/sitemap.xml` | every published page in both locales with `lastmod`; `xhtml:link` alternates (`en`, `nl`, `x-default`) only for items published in both languages | |
| GET | `/robots.txt` | production after cut-over: allow all, disallow `/admin/` and `/api/`, sitemap line; on any other host: allow all, no `Disallow` and no sitemap line (a crawler blocked by `robots.txt` never sees the `noindex`) | |
| any | unmatched path | 404 page in the path's locale, HTTP 404 | |

Middleware order on every request: non-production header, canonical host and scheme (after cut-over), trailing slash
301 (skipped for paths ending in a file extension), `redirects` table, WordPress system paths 410, route match, loader,
render.

Non-production header: while `SITE_INDEXABLE` is not `true` (development and the `*.replit.app` address before
cut-over), every response of the site server and the API server (HTML, redirects, media, `robots.txt`, JSON, errors)
carries `X-Robots-Tag: noindex, nofollow`.

Headers on HTML: `Cache-Control: no-cache`, weak `ETag`, `Content-Language`, `X-Robots-Tag: noindex, nofollow` when
`SITE_INDEXABLE` is not `true` (see above), `X-Robots-Tag: noindex` when the page is `noindex`,
`Content-Security-Policy` allowing self, Google Tag Manager and the GTM consent mode hosts,
`Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`,
`Strict-Transport-Security` after cut-over.

Preview: a signed in Admin or Editor can add `?preview=1` to any public URL to see drafts. The response adds
`Cache-Control: private, no-store` and `X-Robots-Tag: noindex`; without a session the parameter is ignored.

JSON-LD per page: `Organization` and `WebSite` on every page (from `site_settings`), `BreadcrumbList` on every page below
home, `Article` on case studies and `BlogPosting` on posts, `Service` on service pages. Exact properties are the SEO
specialist's (Phase 2).

## 3. Contact form

`POST /contact/` (and the Dutch path) with `application/x-www-form-urlencoded`. It works without JavaScript; with
JavaScript the same endpoint is called with `Accept: application/json` and answers JSON.

Fields: `name` (required, 1 to 120), `email` (required, valid), `company` (optional, max 160), `topic` (required, a
service key or `full-service` or `other`), `message` (optional, max 5000), `website` (honeypot, must be empty), `token`
(signed form token: HMAC-SHA-256 over issue time and locale, issued with the page).

Order of checks (lesson: silent success only for a signal a visitor cannot produce):
1. Honeypot filled: answer as success (303 to Thank you), store nothing, log `honeypot`.
2. Validation fails: re-render the form with field errors and the entered values (HTTP 422; JSON: `fields`).
3. Token missing, forged or older than 24 hours: re-render with a "please send again" message, fields kept (HTTP 400).
4. Sent within 3 seconds of the token's issue time: re-render with fields kept and a "please send again" message
   (HTTP 400, log `too_fast`). Never a fake success.
5. Rate limit: more than 5 submissions per IP hash in 10 minutes: re-render with a message (HTTP 429).
6. Insert into `contact_submissions` with `email_status = 'pending'`.
7. Answer 303 to `/thank-you/` (or `/nl/bedankt/`); JSON callers get `{ "ok": true, "redirect": "/thank-you/" }`.
8. After the response: send the notification (section 6 of `stack-decision.md`); success only when the provider reply
   shows the message accepted; update `email_status`, `email_attempts`, `email_last_error`.

A retry sweep (every 5 minutes inside the API server, guarded by a PostgreSQL advisory lock so one instance runs it)
retries `pending` and `failed` rows with fewer than 5 attempts and older than 2 minutes.

## 4. Auth endpoints (`/api/auth`)

| Method | Path | Body | Auth | Result | Errors |
|---|---|---|---|---|---|
| POST | `/api/auth/login` | `{ email, password }` | none | 204, sets session cookie | 401 generic "email or password is wrong"; 429 locked |
| POST | `/api/auth/logout` | none | session | 204, deletes session, clears cookie | |
| GET | `/api/auth/me` | | session | `{ id, email, name, role }` | 401 |
| GET | `/api/auth/token/:token` | | none | `{ purpose, email }` when valid | 404 invalid, used or expired |
| POST | `/api/auth/accept-invite` | `{ token, name, password }` | none | 204, sets session | 404 token; 422 password rules |
| POST | `/api/auth/request-reset` | `{ email }` | none | 204 always (no account enumeration) | 429 |
| POST | `/api/auth/reset-password` | `{ token, password }` | none | 204; all sessions of the user deleted | 404, 422 |
| POST | `/api/auth/change-password` | `{ currentPassword, newPassword }` | session | 204; other sessions deleted | 401, 422 |
| GET | `/api/auth/sessions` | | session | own sessions (created, last seen, browser) | |
| DELETE | `/api/auth/sessions/:id` | | session | 204 (own sessions only) | 404 |

Links in emails open an admin page (`/admin/accept-invite?token=...`, `/admin/reset?token=...`) that shows a form; only
the form's POST changes anything (lesson: no state change on a GET link, mail scanners open links).

## 5. Admin content endpoints (`/api/admin`)

Role column: E = Editor and Admin, A = Admin only.

### 5.1 Generic content types
The same seven routes exist for each type `<type>` in `case-studies`, `posts`, `team-members`, `labels`, `client-logos`,
`locations`, `services`:

| Method | Path | Role | Body | Result | Errors |
|---|---|---|---|---|---|
| GET | `/api/admin/<type>` | E | query: `status`, `q`, `page`, `pageSize`, plus `labelId` for team members | list with both translations' titles and slugs, status, `updatedAt`, `updatedBy` | |
| GET | `/api/admin/<type>/:id` | E | | full record | 404 |
| POST | `/api/admin/<type>` | E | record without `id` and `version`; saved as `draft` | 201 record | 409 slug taken; 400 |
| PUT | `/api/admin/<type>/:id` | E | full record with `version` | record | 409 version or slug; 422 if the record is published and the change breaks a publish rule |
| POST | `/api/admin/<type>/:id/publish` | E | `{ version }` | record with `status: published` | 422 with missing fields per locale |
| POST | `/api/admin/<type>/:id/unpublish` | E | `{ version }` | record with `status: draft` | |
| POST | `/api/admin/<type>/:id/archive` | E | `{ version }` | record with `status: archived` | |
| DELETE | `/api/admin/<type>/:id` | A | | 204 | 409 still referenced (for example a label with team members) |
| PUT | `/api/admin/<type>/order` | E | `{ ids: [uuid, ...] }` (the full ordered list of that type, or of one label for team members) | 204, `sort_order` rewritten in one transaction | 400 when the id set differs from the stored set |
| POST | `/api/admin/<type>/bulk/publish`, `/unpublish`, `/archive` | E | `{ items: [{ id, version }] }`, 1 to 100, each once | `{ results: [{ id, ok, error? }] }` in the order sent; one refused item does not stop the rest | per item, the error of the single action |
| POST | `/api/admin/<type>/bulk/delete` | A | as above | as above | as above |
| POST | `/api/admin/<type>/bulk/show-on-home` | E | `{ items, showOnHome }` (case studies, client logos) | as above | as above |
| POST | `/api/admin/<type>/bulk/confirmed-date` | A | `{ items, date }` (team member consent, client logo permission) | as above | as above |

Type specific rules:
- `case-studies`: `serviceIds` 1 to 4; `primaryServiceId` must be one of them; `metrics` 0 to 4 per locale; metrics render only when `figuresConfirmedAt` is set.
- `posts`: `publishedAt` in the future schedules; body images are checked for alt text; `post_media_refs` rebuilt on save.
- `team-members`: `labelIds` 1 or more (exactly 1 until strategy Q16 says otherwise); publish refused unless `consentRecordedAt` is set; `consentRecordedAt` is writable by Admins only.
- `labels`: `key` is fixed after first publish (it is an anchor and a redirect target); DELETE refused while team members
  point at the label.
- `client-logos`: publish refused unless `permissionConfirmedAt` is set; `permissionConfirmedAt` and `permissionNote` are
  writable by Admins only (ignored with a 403 field error for Editors).
- Slug change on a published translation creates a redirect from the old URL in the same transaction; the response lists
  it (`createdRedirects`).

### 5.2 Media
| Method | Path | Role | Body | Result | Errors |
|---|---|---|---|---|---|
| GET | `/api/admin/media` | E | `q`, `kind`, `page` | list with thumbnail URL, alt per locale, usage count | |
| POST | `/api/admin/media` | E | multipart `file`, `altEn`, `altNl`, `isDecorative` | 201 media row after variants are stored; an existing SHA-256 returns the existing row with 200 | 413, 415 (type read from bytes), 422 missing alt when not decorative |
| GET | `/api/admin/media/:id` | E | | row, translations, list of records that use it | 404 |
| PUT | `/api/admin/media/:id` | E | `{ version, altEn, altNl, captionEn, captionNl, isDecorative, focalX, focalY }` | row | 409 |
| DELETE | `/api/admin/media/:id` | E | | 204, objects deleted from storage | 409 with the list of records still using it |

### 5.3 Fixed pages and settings
| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/admin/pages` | E | all page keys with both locales' SEO fields |
| PUT | `/api/admin/pages/:pageKey` | E for SEO fields; A for `body` of `privacy` and `terms` | `{ version, translations: { en: {...}, nl: {...} } }` |
| GET | `/api/admin/settings` | E (recipients hidden), A (all) | |
| PUT | `/api/admin/settings` | A | `{ version, ... }`; `contactRecipients` 1 to 10 valid addresses |

### 5.4 Redirects
| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/admin/redirects` | E | `q`, `source`, sorted by `from_path`; includes `hits`, `lastHitAt` |
| POST | `/api/admin/redirects` | A | `{ fromPath, toPath, statusCode, note }`; normalised; 409 duplicate; 422 loop, chain left unresolved, or `fromPath` is a live page |
| PUT | `/api/admin/redirects/:id` | A | same checks |
| DELETE | `/api/admin/redirects/:id` | A | 204 |
| POST | `/api/admin/redirects/test` | E | `{ path }` returns what the site would do (status and target) without saving |
| POST | `/api/admin/redirects/import` | A | CSV `from,to,status` (the SEO map); dry run by default, `?apply=true` writes; returns created, updated and rejected rows |

Every change increments `site_settings.redirects_version`.

### 5.5 Submissions (Admin only)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/submissions` | `status`, `emailStatus`, `from`, `to`, `q`, `page` |
| GET | `/api/admin/submissions/:id` | marks `read` on first open |
| PATCH | `/api/admin/submissions/:id` | `{ status }` |
| POST | `/api/admin/submissions/:id/resend` | sends the notification again; 409 if one is in flight |
| DELETE | `/api/admin/submissions/:id` | 204 (a visitor's erasure request) |
| GET | `/api/admin/submissions/export.csv` | `from`, `to`, `status`; UTF-8 with BOM for Excel; cells starting with `=`, `+`, `-`, `@` are prefixed with `'` (formula injection); logged in `audit_log` |

### 5.6 Users (Admin only, except own profile)
| Method | Path | Role | Notes |
|---|---|---|---|
| GET | `/api/admin/users` | A | list with role, status, last login |
| POST | `/api/admin/users` | A | `{ email, name, role }`; creates an `invited` user and an invite token; sends the invite email when mail is configured; the response holds the invite link once so the Admin can pass it on if mail is not yet set up |
| PUT | `/api/admin/users/:id` | A | `{ name, role, status }`; 409 when it would leave no active Admin |
| POST | `/api/admin/users/:id/reset-link` | A | new reset token, link returned once |
| DELETE | `/api/admin/users/:id` | A | only `invited` or `disabled` users; 409 for the last Admin |
| PUT | `/api/admin/profile` | E | own `name` only |

### 5.7 Exports and audit (Admin only)
| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/export/content.json` | every content table with translations, media rows (no files), redirects, settings without recipients; for backups before publishes |
| GET | `/api/admin/audit` | `userId`, `entityType`, `from`, `to`, `page` |

## 6. Health and jobs

| Path or job | Where | Notes |
|---|---|---|
| `GET /api/healthz` | API server | Replit's startup health check (default template); returns 200 with no database call |
| `GET /healthz` | Site server | 200; `?db=1` runs `select 1` with a 2 s timeout |
| Daily cleanup | API server, advisory lock | expired sessions and tokens, `rate_limits` older than a day, submissions past retention, audit rows past 12 months |
| Mail retry sweep | API server, every 5 minutes, advisory lock | section 3 |

On Autoscale an instance may not be running when a timer fires (Replit: work outside a request "can stall or stop",
https://docs.replit.com/references/publishing/autoscale-deployments.md, read 2026-12-15). Each job therefore also runs at
most once per interval at the start of an incoming admin or form request (checked against a `last_run_at` row). Nothing in
these jobs is time critical.

## 7. Feature to endpoint map

| Brief feature | Endpoints | Tables |
|---|---|---|
| Case studies (create, edit, reorder, publish, EN and NL) | 5.1 `case-studies`; public `/case-studies/`, `/case-study/:slug/` | `case_studies`, `case_study_translations`, `case_study_services` |
| Blog posts | 5.1 `posts`; public `/blog/` | `posts`, `post_translations`, `post_media_refs` |
| Team members with photos and label | 5.1 `team-members`, 5.2; public team page | `team_members`, `team_member_translations`, `media` |
| Labels as sections on one page | 5.1 `labels`; public About | `labels`, `label_translations` |
| Client logos | 5.1 `client-logos` | `client_logos` |
| Locations | 5.1 `locations` | `locations`, `location_translations`, `location_labels` |
| Services | 5.1 `services`; public services pages | `services`, `service_translations` |
| Upload images | 5.2 | `media`, `media_translations` |
| Contact form stored, emailed, spam protected, redirect to thank you | section 3; 5.5 | `contact_submissions`, `rate_limits` |
| Read and export submissions | 5.5 | `contact_submissions` |
| Roles Admin and Editor, users | section 4, 5.6 | `users`, `sessions`, `auth_tokens` |
| 301 redirects for old URLs | 5.4; site middleware | `redirects` |
| Per-page meta, canonical, Open Graph, JSON-LD | section 2; 5.3 | `*_translations` meta columns, `fixed_page_translations`, `site_settings` |
| XML sitemap both languages, robots.txt | section 2 | all published content |
| GTM behind consent banner | public pages (client side) | none (consent cookie only) |

GTM and consent: the banner stores the visitor's choice in a first party cookie `bl_consent` (`{ v, analytics, marketing,
at }`, 6 months). The GTM script for `GTM-PZGGLWLP` is not loaded until analytics consent is given; Google consent mode
values are pushed to `dataLayer` before GTM loads. "Cookie settings" in the footer reopens the banner (strategy Q21).
