# Bloodline website

Code for the new bloodline.agency, built on the Replit stack: React and Vite for the pages, Express for the server and
PostgreSQL for content, with an admin at `/admin`.

The site launches in English (at the root) and Dutch (under `/nl/`). The code is added here during the build, from
10 February 2027.

## Build inputs

| Folder | What it holds |
|-|-|
| `docs/architecture/` | Stack, data model, API and login specs |
| `docs/strategy/` | Sitemap, page requirements, user journeys and the old-to-new URL redirects |
| `docs/seo/` | Keyword map, page titles and descriptions, technical SEO requirements |
| `docs/copy/en/` | English copy, one file per page, plus the voice guide. Dutch copy follows in `docs/copy/nl/` |
| `docs/design/mockup.html` | The approved V2 home page mockup (open it in a browser; V2 is the approved variation) |
| `assets/media/` | Images and media from the current site |
| `assets/logos/` | Client logos |

The files in `docs/` and `assets/` are copies kept in step with the approved project files. Edit the project files, not
these copies.

## Run locally

Requirements: Node 22 or later (Replit runs Node 24). pnpm is not installed globally: Corepack runs the version pinned
in `package.json` (with its sha512). Export this once per shell so Corepack does not look up a newer pnpm:

```sh
export COREPACK_DEFAULT_TO_LATEST=0
corepack pnpm install
cp .env.example .env          # then set DATABASE_URL, see below
```

Local database (PGlite behind a PostgreSQL socket, data in `.data/pglite`, git-ignored). Keep it running in its own
terminal:

```sh
corepack pnpm db:local        # listens on 127.0.0.1:5433
```

In `.env`: `DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:5433/postgres` and `DATABASE_POOL_MAX=4`.

Site settings read from the environment:

| Variable | Use |
|-|-|
| `SITE_URL` | Canonical origin, for example `https://bloodline.agency` (no trailing slash). Canonical, Open Graph and JSON-LD URLs use it, never the request host. Unset, the server falls back to `http://localhost:<PORT>` and logs a warning |
| `SITE_INDEXABLE` | `true` only on production after cut-over. Anything else: `noindex, nofollow` in the robots meta and the `X-Robots-Tag` header on every response, and `[CONFIRM]` values highlighted |
| `GTM_ID` | Google Tag Manager container (`GTM-XXXXXXX`). Unset or malformed: no tag code at all. Set (on an indexable server): consent defaults (all denied) in the head, the container loads only after a visitor accepts analytics cookies, and the page CSP allows the Google Tag Manager and Analytics hosts |
| `HSTS` | `on` sends `Strict-Transport-Security: max-age=31536000` on every response, only when `SITE_URL` is https. Anything else: no HSTS header |

| Command | What it does |
|-|-|
| `corepack pnpm dev` | Site server with Vite in middleware mode on http://localhost:3000 (applies migrations first); the admin runs from its own Vite middleware at `/admin` with hot reload. Both hot reload sockets use the main port; no other port is opened |
| `corepack pnpm build` | Admin app build (`artifacts/admin/dist/`), then the client build, SSR build and the bundled server in `artifacts/site/dist/`. The production server refuses to start without the admin build |
| `corepack pnpm start` | Production server from the build (applies migrations first; `SKIP_MIGRATIONS=1` skips; `SEED_ON_EMPTY=1` seeds once when every content table is empty). If the database has application tables but an empty migrations journal, the server starts only when the schema matches the latest migration exactly, and records the migrations as applied |
| `corepack pnpm typecheck` | TypeScript project references, all packages |
| `corepack pnpm db:generate --name <name>` | New SQL migration in `lib/db/migrations/` from the Drizzle schema |
| `corepack pnpm db:migrate` | Applies pending migrations to `DATABASE_URL` |
| `corepack pnpm db:check` | Lists the tables and checks them against the data model (32) and that `users` is empty |
| `corepack pnpm seed` | Content seed: migrations, then every content table from `scripts/seed-data/`, `docs/copy/en/` and `docs/copy/nl/`, media into `.data/media/` (first run about 80 s, later runs under 1 s). An unknown option stops the run |
| `corepack pnpm seed -- --expect-no-changes` | Same, and exits 1 if any row changed (idempotency check) |
| `corepack pnpm seed --only team-members` | Only the team members, their label links and their photos; no other row changes. For a database that already has content (first run about a minute); works with `--target prod --skip-migrations` ("Team photos", below) |
| `corepack pnpm check:copy` | Parses the English copy (797 shipping lines) and checks every line is used and the fixed copy catalog is current |
| `corepack pnpm check:copy --locale nl --expect 796` | The same for the Dutch copy (796 shipping lines) and `fixed-copy.nl.json` |
| `corepack pnpm copy:catalog` / `copy:catalog nl` | Rewrites `lib/content/src/generated/fixed-copy.<locale>.json` after a copy change |
| `corepack pnpm check:content` | Reads every template's data from `DATABASE_URL` in both placeholder modes and both languages (needs a seeded database) |
| `corepack pnpm test` | Unit tests: admin form fields against the save schemas, rich text output, the SEO text rule, sign-in return paths and preview links (`artifacts/admin`); copy parser and rich text renderer (`lib/content`), routes, head builder, consent cookie, page data, redirect rules, sitemaps and robots.txt, and the development server (admin pages, exact Replit hosts, hot reload on the main port) (`artifacts/site`), mail headers, Reply-To encoding and the Resend provider (`lib/mail`), form token, client address and secrets (`artifacts/api-server`) |
| `corepack pnpm check:site http://localhost:3000` | Against a running site: every English and Dutch URL from the copy files (cross-checked with `docs/strategy/sitemap.md`), filters and 404s, 72 cases: status, `lang`, title, description and H1 against the copy files, main copy without JavaScript, canonical, Open Graph, JSON-LD, robots meta and header, the language switch target and its accessible name (holds the visible text and equals the line in `global.md`), hreflang, security headers (CSP with a per-response script nonce on every executable script and `frame-ancestors 'none'`, no `unsafe-inline`, Google hosts only with `--gtm`, and with `--gtm` every Tag Manager, GA4 and Google Signals host above in its directive, scripts from Tag Manager only; `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `nosniff`, no HSTS on an http origin), no `style` attributes, no copy template slot such as `{label name}` anywhere in the response, and a text lint (dashes, curly quotes, raw placeholders, braces, formal Dutch "u"/"uw"); plus robots.txt, the sitemaps and the `/media/` route. The URL given must equal the server's `SITE_URL` |
| `corepack pnpm check:site http://localhost:3001 --indexable [--gtm]` | The same against a server with `SITE_INDEXABLE=true` (`--gtm`: and a test container id, `GTM_ID=GTM-TEST000`): expects 23 hreflang pairs, the sitemap index and 24 URLs per language sitemap. Without the flag the check expects noindex everywhere, no hreflang and 404 sitemaps |
| `corepack pnpm check:site <url> [--indexable [--gtm]] --self-test` | Feeds broken copies of real pages, headers and surfaces to the same checks (44 cases, 50 with `--indexable`, 52 with `--indexable --gtm`, among them the fix round 1 CSP without the Signals hosts); each must fail with its own message |
| `corepack pnpm check:redirects <url> [--indexable]` | Every row of the `redirects` table (plus its upper-case and no-slash forms) answers one 301 to its target and the target answers 200; normalisation, the 410 rules and a migrated upload; 21 off-site forms (`//host`, `/\host`, `/%2F%2Fhost`, `/%5Chost`, mixed case, tabs and newlines, `///host`), sent raw, must answer 404 or 400 and never redirect, with two same-origin floors (`/x//evil.example` and `/About-Us` still redirect on site); every stored target must be on site or absolute https; with `--indexable`, the `www.` and `*.replit.app` host fixes |
| `corepack pnpm check:redirects <url> --self-test` | Plants a two-hop chain, a dead target and an off-site target (`//evil.example/`) in the table, requires exactly those to fail and the server to refuse the off-site one with a 404, feeds known-bad answers to the off-site and target judges, then removes the rows (15 cases) |
| `APP_SECRET=<server's> corepack pnpm check:contact <url>` | Contact form against a running site (39 cases): form pages and `?service=`, valid posts in both languages (one row, 303 to the thank-you page, notification sent), refused posts (422 with linked errors and kept values, bad or missing token 400, too fast 400, honeypot answered like a success with nothing stored, repeated or unknown fields 400, JSON body 415), JSON callers, the rate limit (6th post in 10 minutes 429), hostile display names, and the notification job in the check's own process with the log provider and a fake Resend server it starts (success from the returned id, 200 without an id, 500 retried on the backoff steps then `failed`, and the recipient order: the admin setting Contact form recipients first, `CONTACT_TO` only when it is empty). Needs the server's `APP_SECRET` and `DATABASE_URL`; deletes the rows it creates |
| `... check:contact <url> --resend-fake <port>` | The same plus 2 end to end cases, against a server started with `RESEND_API_KEY=<any test value> MAIL_FROM=no-reply@example.com CONTACT_TO=office@example.com RESEND_BASE_URL=http://127.0.0.1:<port>`; the check runs the fake Resend server on that port. No real mail is sent |
| `... check:contact <url> --self-test` | Known-bad inputs and two planted providers for every judge of the check (21 cases); each must fail |
| `APP_SECRET=<server's> corepack pnpm check:admin-api <url> --server-log <file>` | Admin API against a running site (54 cases, bulk actions among them), see "Admin API" below. The server must log at info level to `<file>`; needs the server's `APP_SECRET` and `DATABASE_URL`, and a database with no active Admin (the last-Admin rule needs to be the only one). Deletes everything it creates, also when it stops early or gets SIGINT, SIGTERM or SIGHUP (it then exits 130, 143 or 129 after the clean-up); see "Checks that write to the database" below |
| `... check:admin-api <url> --self-test` | Known-bad inputs for every judge, and four in-process copies of the real router with one guard removed each (24 cases); each must fail |
| `APP_SECRET=<server's> corepack pnpm check:admin-ui <url> --server-log <file> [--engines chromium,webkit,firefox] [--shots <dir>] [--front https://localhost:3443]` | Admin app in real browsers against a production build (19 cases per engine, 21 in Chromium): sign in and out, Editor edits a service in both languages and publishes it, Admin-only navigation hidden and a forced Admin URL refused, invite accepted from the logged link, upload with alt text, attach and publish a case study, draft preview, redirect followed in one hop, submissions CSV, bulk actions on the team list (partial failure, dates, delete, an Editor by keyboard at 375 px), keyboard-only sign-in, edit and ordering with a visible focus ring, no console errors and no CSP violations; in Chromium also axe (WCAG 2.1 AA, no serious or critical issue) on 15 screens and screenshots at 1440 and 390 px. Same server and database rules as `check:admin-api`; deletes what it creates, also when it stops early or is stopped by a signal. WebKit needs `--front` (a TLS front made at run time; start the server with `SITE_URL=https://localhost:3443`). Browsers: see "Admin app" below |
| `... check:admin-ui <url> --self-test [--engines ...]` | Known-bad inputs for every judge, plus planted defects in each real browser (low contrast for axe, an inline style for the CSP listener, a removed focus ring); 34 cases with all three engines, each must fail |
| `corepack pnpm check:launch [url] [--production]` | Launch readiness, read-only, against `DATABASE_URL` and the environment it runs in: `[CONFIRM]` placeholders in published content and fixed copy (both languages), missing or note-like alt text on images published pages show, missing template images (post cover, case study hero, label logo, team photo), published records missing a required language (posts publish per language, so a post needs one published language), published records with an empty required field (the admin publish rules), legal page text, contact recipients (the settings list or, when it is empty, `CONTACT_TO`) and mail provider, `APP_SECRET`, `SITE_URL` https, default share image, draft or hidden team members and logos that published pages refer to. With a URL, `/` and `/nl/` must answer 200; with `--production` also `SITE_INDEXABLE`, robots.txt, the sitemaps and no `noindex` on any sitemap URL. Lists every issue grouped by rule and exits 1 while any remain |
| `corepack pnpm check:launch --self-test` | A launch-ready fixture passes, and one planted defect per rule fails that rule alone (85 cases, with the current alt texts as a floor when a database is reachable) |
| `corepack pnpm check:public-ui <url> --gtm <url> [--engines chromium,webkit,firefox]` | Public site in real browsers (21 cases per engine). `<url>`: a server without `SITE_INDEXABLE`; `--gtm`: one with `SITE_INDEXABLE=true` and a test container id (`GTM_ID=GTM-TEST000`; never the client's container). No request reaches Google: every Google tag, analytics and ads host is answered by a local stub `gtm.js` that only records its loads and the data layer, and the run fails if any Google request is answered by anything else or a container id is not a `GTM-TEST` id. 15 pages hydrate under the page CSP with 0 violations and 0 console errors; no Google request before a choice, one container request after Accept all, none after Reject all, and an old `a0`/`a1` cookie shows the banner again; `generate_lead` once after a real submission with consent (three values, nothing typed), none on reload, on a direct visit or without consent; `click_email`, `click_linkedin` and `click_language_switch` only with consent and GTM; the menu drawer by keyboard at 360, 390, 768 and 1024 px (20 Tab and 20 Shift+Tab stay inside, the page behind is inert, Escape closes it and focus returns to the menu button) and the no-script menu; axe on 4 pages (WCAG 2.1 AA, `label-content-name-mismatch` evaluated); every image drawn at its file's aspect ratio at 1440 and 390 px; the requests a GA4 tag sends with Google Signals on (collect on `region1.google-analytics.com`, `region1.analytics.google.com` and `stats.g.doubleclick.net`, `www.google.com` and `pagead2.googlesyndication.com`, and audience images from `www.google.com` and `www.google.nl`), sent by the stub container, all pass the page CSP and reach the stub; per engine, every Google request answered by the stub (at least 5 container loads). Needs `DATABASE_URL`; deletes the contact rows it creates |
| `... check:public-ui <url> --gtm <url> --self-test [--engines ...]` | Planted defects in each real browser (an inline script under the CSP, a switch name without its text, a stretched logo, a page without scripts, one Google request let past the stub and sent on to the local server, never to Google, and the fix round 1 CSP written over the GTM server's page header, which must refuse the Signals requests) and known-bad inputs for every judge; 42 cases with all three engines, each must fail. The stubbed path and the Signals requests under the live CSP must pass first, or the self-test stops |
| `corepack pnpm admin:create` | First Admin: prompts for email and password (the password is not shown), refuses weak passwords and refuses when an active Admin exists (`--additional` overrides). For scripts: `--email <address>` with the password on standard input |
| `corepack pnpm design-assets` | Rewrites the V2 decoration images and favicons in `artifacts/site/public/design/` from `assets/` (only after a design asset change) |

Checks with planted failures:

```sh
bash scripts/smoke-http.sh http://localhost:3000   # 8 HTTP cases against a running server
bash lib/db/proofs/check-tables.sh                 # table check on a throwaway database (port 5434), 4 cases
bash lib/content/proofs/check-copy.sh              # copy parser, mapping and both catalogs, 11 cases
bash lib/content/proofs/check-tests.sh             # unit tests and two sabotaged renderer copies, 3 cases
bash scripts/proofs/check-extract.sh               # redirect table count and seed-data freshness, 5 cases
bash scripts/proofs/check-seed.sh                  # seed twice, idempotency, admin edits kept (content, alt text, settings, redirects), deleted seed redirect re-inserted, reads, the team members run alone, stopped and repeated, with and without consent (port 5436), 36 cases
bash lib/db/proofs/check-baseline.sh                # start-up baseline: empty, migrated, pre-created matching, 11 pre-created differences (port 5440), 18 cases
bash lib/db/proofs/check-baseline.sh --known-bad    # the same against a copy without the refusal: must fail the 11 differences
bash scripts/proofs/check-launch.sh                 # check:launch on a seeded database (port 5441): one planted change per rule, env plants, sabotaged judges, 25 cases
APP_SECRET=<server's> bash scripts/proofs/check-cleanup.sh <url> <server-log>   # admin checks stopped by SIGTERM and SIGINT (early and mid-way), Ctrl+C through pnpm, a failed API sign-in; two known-bads and the start-up sweep, 12 cases
```

### Checks that write to the database

`check:admin-api` and `check:admin-ui` (and `scripts/proofs/check-cleanup.sh`, which runs them) create accounts and
content and must never be run against production; `check:launch` and `check:site` are the read-only checks for
production. Their clean-up is registered before the first row exists and runs at the end, after an error, and on SIGINT,
SIGTERM or SIGHUP (requests in flight are awaited first). Every test account is
`blcheck-<api|ui>-<process id>-<run>-<name>@example.com`; at start each of the two checks deletes such accounts (and
their redirect rows) whose process is no longer running, so even a run killed with SIGKILL is cleared by the next
one. The package scripts start them with `node --import tsx`, not the `tsx` command, because `tsx` force-kills its
child when that child does not exit within a moment of a signal, which cut the clean-up short on Ctrl+C. Run them one
at a time and not next to other checks on the local PGlite database: with the proof writing at the same time, one page
request of `check:site` failed with a prepared statement bind error (500), which the same run without the parallel
writes does not show.

`scripts/proofs/check-extract.sh` needs the intake folder next to `03-build/` (it regenerates `scripts/seed-data/`); the
seed itself never reads the intake, so it runs on Replit.

Seeded content, in English and Dutch: 5 labels, 7 offices, 6 services, 7 case studies, 3 posts (one in both
languages, one English only, one Dutch only), 11 fixed page SEO rows per language, 64 redirects, 78 media files. Team members (43, first
names only, each with a photo) and client logos (19) are seeded as drafts: they show on the site only once consent or
logo permission is recorded. Placeholders
from the copy (`[CONFIRM: value]`) render highlighted until launch; `launchIssues()` in `lib/content` lists them.

Team photos: each person in `scripts/seed-data/team-members.json` names their photo in `assets/media/`. Both that name
and the consent date come from `scripts/src/extract-intake.ts` (`TEAM_PHOTOS`, `TEAM_CONSENT_RECORDED_AT`). With a
consent date the seed publishes the member in both languages; without one the member stays a draft with a photo. Members
changed in the admin (also by a bulk action) are kept as they are and get no photo from the seed, so run it first. A
member deleted in the admin comes back with the next seed: archive instead.

Fonts and design images: Outfit is self-hosted (`artifacts/site/public/fonts/`, variable woff2 from Fontsource 5.3.1,
SIL Open Font License 1.1 in `OFL.txt` next to it); no request goes to Google Fonts. The V2 decorations, logo and
favicons are in `artifacts/site/public/design/`, made from `assets/` by `design-assets`.

Schema changes always go through `db:generate` and a committed migration; never `drizzle-kit push` against production.

## Languages, redirects and machine surfaces

- English pages sit at the root and Dutch pages under `/nl/` with Dutch slugs. A page or post exists in a language only
  when it has a published translation in that language; there is never a fallback to the other language (for example,
  `/nl/blog/verschil-seo-en-sea/` has no English URL and `/blog/nearshore-vs-offshore-development/` no Dutch one).
- The language switch in the header links to the same page in the other language, or to the other language's home
  when that page does not exist.
- hreflang (`en`, `nl`, `x-default` to the English URL) is printed only when both versions exist and the server runs
  with `SITE_INDEXABLE=true`; the language sitemaps carry the same pairs.
- Redirects run before any page, in one hop: host and protocol (production only), lower case and trailing slash, the
  `redirects` table (hits counted), the 410 rules for old WordPress paths, then the canonical form. Every redirect
  is a 301.
- A path that starts with two slashes, a backslash or an encoded form of either (`//host`, `/\host`, `/%2F%2Fhost`,
  `/%5Chost`) is answered 404 and never redirected, so no Location header can lead off the site. The same rule refuses
  such targets in the admin (create, edit, CSV import: 422 `invalid_target`) and the admin test tool answers 404 for
  them; a stored target is either a site path or an absolute https URL.
- Public pages are gzip compressed when the browser accepts it; the API, the admin and `/media/` files are not.
- Security headers on public pages: a Content-Security-Policy with a new script nonce per response (no
  `unsafe-inline`; styles come from the stylesheet and the one `<noscript>` rule allowed by its hash), `frame-ancestors
  'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` and
  `nosniff`. The Google Tag Manager and Analytics hosts are allowed only when GTM is on. HSTS only with `HSTS=on` and an
  https `SITE_URL`. The admin keeps its own CSP.
- With GTM on, the page CSP follows Google's list for Tag Manager and for GA4 with its ads features, the path Google
  Signals uses (https://developers.google.com/tag-platform/security/guides/csp, read 2026-12-18), plus the GA4 region
  endpoint on `*.analytics.google.com`: scripts from `www.googletagmanager.com` only (with the nonce); `connect-src`
  adds `*.google-analytics.com`, `*.analytics.google.com`, `*.googletagmanager.com`, `*.google.com`, `*.google.nl`,
  `*.g.doubleclick.net` and `pagead2.googlesyndication.com`; `img-src` the same without `*.analytics.google.com` and
  `pagead2.googlesyndication.com`; `frame-src` `www.googletagmanager.com`. Google
  asks for every Google country domain a visitor may use (`www.google.com/supported_domains`); only `google.nl` is
  listed, so audience hits from visitors on another country domain are refused by the browser. Google Ads conversion
  or remarketing tags need more hosts (`www.googleadservices.com`, and `www.google.com` for scripts): if the client's
  container holds one, add them in `artifacts/site/src/server/security.ts` and to `GTM_MUST_ALLOW` in
  `scripts/src/check-site.ts`, then check a page view with consent on production for 0 CSP errors in the console.
- Consent cookie `bl_consent`: URI-encoded JSON `{"v":1,"analytics":true|false,"marketing":false,"at":"<ISO time>"}`,
  kept for 182 days. Any other value (including the old `a0`/`a1`) counts as no choice and the banner shows again.
- Analytics events (only after analytics consent and only when GTM is on): `generate_lead` on the thank-you page once
  after a stored submission (a signed one-time `bl_lead` cookie scoped to the thank-you path, 10 minutes;
  `form_language`, `service_topic`, `source_path`, never what the visitor typed), and `click_email`, `click_linkedin`,
  `click_language_switch` (with `language`).
- `/healthz` answers `{"ok":true}` without touching the database; `/healthz?db=1` also runs `select 1` with a 2 second
  limit and answers 503 when it fails.
- `robots.txt` allows everything off production; on production it blocks `/admin/` and `/api/` and names
  `/sitemap.xml`. `/sitemap.xml`, `/sitemap-en.xml` and `/sitemap-nl.xml` answer 404 off production.

To test the production behaviour locally, build and run a second server:

```sh
corepack pnpm build
SITE_URL=http://localhost:3001 PORT=3001 SITE_INDEXABLE=true NODE_ENV=production node --enable-source-maps artifacts/site/dist/index.mjs
corepack pnpm check:site http://localhost:3001 --indexable
corepack pnpm check:redirects http://localhost:3001 --indexable
```

## Contact form

- `/contact/` and `/nl/contact/` post to themselves (`application/x-www-form-urlencoded`) and work without JavaScript.
  Checks run in this order: honeypot (`website` filled: 303 to the thank-you page, nothing stored), field validation
  (422, the page again with linked errors and the entered values), signed token (missing, forged, other language or
  older than 24 hours: 400), sent within 3 seconds of the token (400), rate limit (more than 5 stored posts per client
  address in 10 minutes: 429 with `Retry-After`), then the row is stored and the answer is 303 to `/thank-you/` or
  `/nl/bedankt/`. With JavaScript the page sends the same post with `Accept: application/json` and renders the same
  errors.
- The notification goes out after the answer. The log provider (default) writes recipient, subject and message id to
  the log at info level and the full message only at debug level; it sends nothing. The Resend provider is used only
  when `RESEND_API_KEY` is set. A send counts only when the provider returns a message id. Failed sends are retried
  2, 10, 30 and 120 minutes after the post (a sweep every 5 minutes, one instance at a time), then the row is marked
  `failed`. The row keeps `email_status`, `email_attempts` and a short error code such as `resend-500` or `timeout`,
  never the provider's reply or key.
- The visitor's address is the Reply-To; the display name is a quoted string when it holds only letters, digits,
  spaces, dots, hyphens and apostrophes, otherwise RFC 2047 encoded words. No confirmation mail goes to the visitor.
- The client address for the rate limit is read from `X-Forwarded-For` at `TRUST_PROXY_HOPS` from the right (default
  1, unverified on Replit until spike S5) and stored only as `HMAC-SHA-256(APP_SECRET, address)`.

## Layout

| Folder | What it holds |
|-|-|
| `artifacts/admin/` | Admin single-page app at `/admin`: React 19, Vite (base `/admin/`), Tailwind 4 with shadcn/ui components, TanStack Query, wouter. `src/screens/` one file per area, `src/components/` form parts, rich text editor (TipTap, limited to the renderer's node types) and media picker, `src/lib/` API client and messages |
| `artifacts/site/` | Express 5 server (`server.ts`: pages, `/media/<key>`, static files, API at `/api`); `src/pages/` templates T01 to T13, `src/components/` header, footer, cookie banner and shared blocks, `src/server/` page loader and head builder, `src/styles.css` the V2 design system on Tailwind 4 |
| `artifacts/api-server/` | JSON API router: `src/auth/` (passwords, sessions, lockout, invite and reset tokens), `src/admin/` (content engine for the seven types, media, pages and settings, redirects, submissions, users, export and audit), `src/guard.ts` (roles and CSRF), `src/jobs.ts` (daily clean-up); and the contact form service (`src/contact/`) |
| `lib/api-zod/` | Shared Zod schemas and limits: the contact form and every admin API body and query (`src/admin/`) |
| `lib/mail/` | Mail adapter: log and Resend providers, header encoding, raw message builder and the header readers the checks use |
| `lib/db/` | Drizzle schema, migrations, pool, migrate runner |
| `lib/i18n/` | Locales (`en` at the root, `nl` under `/nl/`), route helpers, UI string catalogs |
| `lib/content/` | Copy parser, rich text renderer, read functions per template, launch issues |
| `lib/storage/` | Media storage: local folder `.data/media/` in development, Replit App Storage on a deployment or with `STORAGE_BACKEND=replit` (unverified until spike S7) |
| `lib/images/` | Image variants with sharp (AVIF, WebP and the original format, 320 to 1920 px), upload type sniffing from the bytes, SVG sanitiser |
| `scripts/` | Seed, intake extract and check scripts; `scripts/seed-data/` holds the committed seed facts |

## Admin API

The admin app calls a JSON API at `/api/auth` and `/api/admin`.

- Sign-in: email and password, scrypt (N=2^17, r=8, p=1, 16 byte salt, 64 byte key). The session cookie is
  `__Host-bl_session` (HttpOnly, Secure, SameSite=Strict, Path=/); a session ends after 2 hours idle or 12 hours in all,
  and a new one is issued at every sign-in. Five failed sign-ins for an account in 15 minutes lock it for 15 minutes
  (429), as do 20 from one address.
- Every POST, PUT, PATCH and DELETE needs an `Origin` from the allow list (`SITE_URL`, the `REPLIT_DOMAINS` and
  `REPLIT_DEV_DOMAIN` hosts, and `http://localhost:<PORT>` off production), `X-Requested-With: bloodline-admin` and a
  JSON body (multipart only on `POST /api/admin/media` and `POST /api/admin/media/:id/replace`). Every API answer is
  `Cache-Control: no-store`.
- Invitations (72 hours) and reset links (1 hour) are single use and stored as hashes; a new link cancels the older one.
  While mail is the log provider the link is written to the server log at info level (`"event":"auth-link"`), never a
  password.
- Roles: Editors manage content, media, page SEO fields and their own profile; Admins also delete records, edit the legal
  texts, consent and logo permission fields, settings, redirects, submissions, users, exports and the audit log. The
  last active Admin cannot be disabled, demoted or deleted.
- Bulk actions: `POST /api/admin/<type>/bulk/publish`, `/unpublish`, `/archive` and, for Admins, `/delete`, with
  `{"items": [{"id", "version"}]}` (1 to 100, each once). `/show-on-home` exists for case studies and client logos;
  `/confirmed-date` (Admins) sets the consent date of team members and the permission date of client logos. Each item goes
  through the code of the single action, one after another; the answer has one result per item, so a refused item does
  not stop the others.
- Every write adds one `audit_log` row (a bulk action: one per item). Public pages read the database on each request, so an edit shows on the next
  page load.
- A daily clean-up (expired sessions and tokens, old rate-limit rows, submissions past the retention period, audit rows
  over 12 months) runs from admin traffic at most once a day across instances.

## Admin app

- `/admin` and every path below it answer the app's HTML with `noindex`, `Cache-Control: no-store` and a strict
  Content-Security-Policy (`script-src 'self'`, `style-src 'self'`, `frame-ancestors 'none'`); the built files under
  `/admin/assets/` are cached for a year (their names carry a hash). In development the policy also allows the Vite
  refresh script by its hash, inline styles and the hot reload socket.
- Screens: sign in, accept invitation, forgotten and new password, account (name, password, sessions); dashboard
  (counts, launch issues, failed notification emails for Admins); the seven content types with English and Dutch tabs
  that show what each language still needs before it can be published, ordering with Move up and Move down, and bulk
  actions on the rows ticked in a list (publish, move to draft, archive, home page on or off, and for Admins delete and
  the consent or permission date), with a result that names each refused item and why; media
  library (upload with alt text per language or decorative, replace, delete when unused); pages and SEO with live
  character counts (title 48 before " | Bloodline", description 155); redirects with a test tool; and for Admins
  submissions (CSV export, resend), users (invite, role, disable, reset link), settings and the audit log. Editors do
  not see the Admin entries; the API refuses them anyway.
- Preview: an edit screen links `?preview=1` on the public page. With a valid admin session the page shows drafts and
  unpublished languages under a preview bar, with `noindex` and `Cache-Control: private, no-store`; without a session
  the parameter is ignored (a draft answers 404) and the answer is still not cached.
- SEO titles and descriptions refuse dashes used as punctuation, curly quotes and (in titles) the `|` character when a
  page or item is saved live or published (technical SEO section 12).
- Browsers for `check:admin-ui`: `playwright-core` 1.63.0 uses the Playwright browser cache
  (`~/Library/Caches/ms-playwright`, or `PLAYWRIGHT_BROWSERS_PATH`): WebKit build 2359 and Firefox build 1543, and for
  Chromium the newest `chromium_headless_shell-*` build there, or `PLAYWRIGHT_CHROMIUM_PATH`. Install with
  `npx playwright@1.63.0 install webkit firefox chromium-headless-shell` if they are missing.
- The session cookie `__Host-bl_session` is `Secure`. Chromium and Firefox keep it on `http://localhost`; WebKit
  (Safari) drops it there, so sign-in loops back to the sign-in screen. Test Safari over https, for example through
  `check:admin-ui --front`. Replit serves https, so deployments are not affected.

## Run on Replit

The repository is imported into Replit from GitHub. `.replit` and `replit.md` are committed; read `replit.md` first.
Replit facts below were read in Replit's documentation on 2026-12-18 (https://docs.replit.com/replit-app/configuration,
https://docs.replit.com/replit-workspace/ports.md, https://docs.replit.com/help/networking-and-app-errors.md,
https://docs.replit.com/features/data-and-storage/development-and-production.md). The import, the
workspace build and the development database were tested on Replit on 2026-12-21; the first private publish went live on
2026-12-24. The table at the end lists what stays unverified until the spikes and how to check each one.

What `.replit` sets:

| Key | Value | Source |
|-|-|-|
| `modules` | `["nodejs-24", "postgresql-16"]` | Both names work: Node v24.24.0 and psql 16.16 on 2026-12-21 (S1). The import replaces them, see step 1 |
| `[nix]` | `channel = "stable-25_05"` | Written by Replit at import on 2026-12-21 |
| `run` (workspace) | `sh scripts/replit.sh dev`: install with the pinned pnpm, then the development server | docs: `run` is a string or an array |
| `[[ports]]` | `localPort = 3000`, `externalPort = 80` | docs example; Autoscale exposes a single port, never bound to localhost. Remove any other `[[ports]]` entry: the development server listens on this port only |
| `[deployment]` | `deploymentTarget = "autoscale"`, `build = "sh scripts/replit.sh build"`, `run = "sh scripts/replit.sh start"` | docs: targets `autoscale`, `vm`, `static`, `scheduled` |
| `[objectStorage]` | `defaultBucketID` | Written by Replit when the bucket was made on 2026-12-22. Keep it: without it the app has no default bucket |
| `[deployment.database]` | `replitManagedMigrations = false` | docs: "If `false`, Publish doesn't change your Replit-managed production database's schema or copy development data to it." |

`scripts/replit.sh` exports `COREPACK_DEFAULT_TO_LATEST=0` and `COREPACK_ENABLE_DOWNLOAD_PROMPT=0` and runs
`corepack pnpm install --frozen-lockfile --prod=false` (dev dependencies are needed to build, whatever `NODE_ENV` is)
before `dev` and `build`; `start` runs only `corepack pnpm start`. The server reads `PORT` (Replit passes the port in
it) and binds `0.0.0.0` (`HOST`).

`.npmrc` sets `manage-package-manager-versions=false`. Replit's Packager runs its own pnpm (10.26.1) when Run is
pressed; without this line that pnpm tries to switch to the version pinned in `package.json` and starts itself without
end. The pin still applies to everything the project runs, because Corepack reads it.

In the workspace the development server answers on `REPLIT_DEV_DOMAIN` and the `REPLIT_DOMAINS` names only (any other
host gets 403), and public pages may be framed by `replit.com`, its subdomains and the development domain, so the
Preview pane works. This applies only in development with `REPLIT_DEV_DOMAIN` set. The admin and the API are never
framable: open `/admin/` in its own browser tab.

### Steps, in order

1. **Import.** In Replit, create an app with Import from GitHub and pick `MichaelSugden/blood-line_website` (private:
   Replit asks for access to the GitHub account). The import rewrites `.replit`: on 2026-12-21 it set `modules`
   to `["nodejs-20", "web", "bash"]` and dropped the comments. Restore the committed file in the Shell and restart the
   workspace:

   ```sh
   git checkout .replit
   kill 1
   ```

   After the restart `node -v` shows v24 and `psql --version` shows 16. If `git diff .replit` later shows more
   `[[ports]]` entries than the one for port 3000, remove them (or run `git checkout .replit` again): Autoscale allows
   a single external port.
2. **Database.** Open the Database tool. Every Replit app includes a development database; Replit sets
   `DATABASE_URL` for the workspace. Do not add a `DATABASE_URL` secret yourself: the published app gets its own
   `DATABASE_URL` for the production database from Replit.
3. **App Storage.** On a new app, create the bucket only after the deployment geography is fixed (step 6): a bucket made
   earlier sits in the workspace's region and locks the publish to it. The app's bucket is `bloodline-media-eu`; Replit
   writes its id to `.replit` as `defaultBucketID`. Without `REPLIT_BUCKET_ID` the client uses that default bucket; set it
   only to pick another one. The workspace and the published app share the bucket: media keys start with `dev/` in the
   workspace and `prod/` in the published app.
4. **Secrets** (Tools, Secrets). Set each variable below in the workspace; the published app's values are under
   Publishing, Adjust settings, Production app secrets. Generate `APP_SECRET` with `openssl rand -hex 32` in the Shell
   (64 hex characters; at least 32 characters are required) and use a different value from any local `.env`.
5. **Workspace run.** Press Run: dependencies install, migrations apply to the development database, the site answers
   on the preview. Seed the development database once with `corepack pnpm seed` in the Shell (export
   `COREPACK_DEFAULT_TO_LATEST=0` first). Do this before the first publish: the Publish page says a production
   database is only created when the development database holds data. Until the seed has run, `/` answers 500.
6. **First publish.** Go through the Publish page in this order before pressing Publish (labels read on Replit on
   2026-12-21):
   - **Deployment geography** (Advanced settings): the default is North America, and the choice is **locked at the
     first publish**, together with the production database and Object Storage. Changing it later needs a remix of
     the app. Set **Europe (EU)** first (decided 2026-12-21).
   - **Machines** (Advanced settings, Resource usage, Edit): the page showed "2 vCPUs / 4 GiB RAM / 3 max". Set the
     maximum to 1 for the first publish and keep it there until spike S15 passes in full, then allow scaling.
   - **Suggested add-ons**: turn "Enable analytics" off (it is on by default; visitor statistics on this site run only
     after consent). Leave the feedback widget and the "Made with Replit" badge off.
   - **Who can access your app**: Public, Password protected, Workspace only or Invite only. The first publish uses
     Invite only (the default here). The `curl` checks of spikes S2 to S6 and `check:launch` with a URL (steps 8 and
     9) need an address that answers without a Replit sign-in, so they wait until access is Public. The site sends
     `noindex, nofollow` until cut-over.
   - **Create production database**: offered only when the development database holds data, so finish step 5 first.
   - **Secrets**: a deployment secret `SESSION_SECRET` was already present. The site does not use it.

   In the production secrets set `SITE_URL` to the `https://<app>.replit.app` address Replit shows,
   `SITE_INDEXABLE=false`, `TRUST_PROXY_HOPS` and the mail settings. `APP_SECRET` comes from Tools, Secrets. Set everything
   and publish in one visit: unpublished settings are lost when the page is left. **If the Publish flow offers to apply
   schema changes to the production database or to copy development data, decline** (see `replit.md`).

   Do not use `SEED_ON_EMPTY=1` on Replit: the seed takes longer than the 55 seconds or so Replit waits for the port
   (measured 2026-12-22). A first publish on an empty database creates the database and applies the migrations, but may
   be marked as failed because `/` answers 500 until content exists. Then seed from the workspace Shell. The command asks
   for the production connection string (Database tool, Production Database, Settings), hides it, and stops unless that
   database is empty:

   ```sh
   read -rsp 'Paste the production connection string, then Enter: ' PROD; echo; if [ "$(psql "$PROD" -Atc 'select count(*) from services')" = 0 ]; then DATABASE_URL="$PROD" STORAGE_BACKEND=replit COREPACK_DEFAULT_TO_LATEST=0 corepack pnpm seed --target prod --skip-migrations; else echo 'STOPPED: not the empty production database'; fi; unset PROD
   ```

   Wait for `PASS | seed`, publish again, and check `/`, `/nl/` and `/api/healthz` on the published address.
   **Team photos** (a production database that already has content): publish the current code, then run this single line
   in the workspace Shell. It writes the team members and their photos and nothing else, and can be repeated after an
   interruption:

   ```sh
   read -rsp 'Paste the production connection string, then Enter: ' PROD; echo; case "$PROD" in ''|"$DATABASE_URL") echo 'STOPPED: empty, or the development database';; postgres*) DATABASE_URL="$PROD" STORAGE_BACKEND=replit COREPACK_DEFAULT_TO_LATEST=0 corepack pnpm seed --only team-members --target prod --skip-migrations;; *) echo 'STOPPED: not a connection string';; esac; unset PROD
   ```
7. **First Admin.** Copy the production connection string from the Database tool (Production Database, Settings). Open a
   new Shell tab, paste this single line and press Enter. It asks for the connection string (hidden), then for the
   email and the password, and ends with `PASS | admin:create`:

   ```sh
   read -rsp 'Paste the production connection string, then Enter: ' PROD; echo; case "$PROD" in ''|"$DATABASE_URL") echo 'STOPPED: empty, or the development database';; postgres*) DATABASE_URL="$PROD" COREPACK_DEFAULT_TO_LATEST=0 corepack pnpm admin:create --skip-migrations;; *) echo 'STOPPED: not a connection string';; esac; unset PROD
   ```

   Then sign in at `https://<app>.replit.app/admin/`, set Contact form recipients under Settings (notifications go
   there; `CONTACT_TO` is only the fallback while that list is empty) and invite the Editors from Users.
8. **Before cut-over.** Run `corepack pnpm check:launch https://<app>.replit.app` with the production
   `DATABASE_URL` read as in step 7 and the production secrets exported in that shell (the environment rules read the
   shell's environment). Work through its list with the client.
9. **Cut-over.** Add the custom domain, set `SITE_URL=https://bloodline.agency`, `SITE_INDEXABLE=true`,
   `GTM_ID=GTM-PZGGLWLP` (the client's container) and `HSTS=on`, publish, then run
   `corepack pnpm check:launch https://bloodline.agency --production`; it must end `RESULT PASS` (it fails while
   `GTM_ID` is unset or malformed, while the home page lacks the consent defaults, and on production while HSTS is
   missing).

### Secrets and settings

| Variable | Production | Notes |
|-|-|-|
| `DATABASE_URL` | Set by Replit | Development database in the workspace, production database in the published app |
| `DATABASE_POOL_MAX` | Optional | Connections per instance (default 10); keep instances times pool under the database's connection limit (S6) |
| `PORT` | Set by Replit | The server's port (default 3000) |
| `HOST` | Optional | Bind address, default `0.0.0.0` |
| `LOG_LEVEL` | Optional | pino level, default `info` |
| `SKIP_MIGRATIONS` | Never | Start-up migrations are the only path that changes the production schema |
| `SEED_ON_EMPTY` | Leave unset on Replit | `1` seeds once when every content table is empty; too slow for Replit's start-up limit, seed from the Shell instead (step 6) |
| `APP_SECRET` | **Required** | `openssl rand -hex 32`; the server refuses to start in production without 32 characters or more |
| `TRUST_PROXY_HOPS` | **Required value check** | Default 1; set from spike S5 (how many proxies Replit adds to `X-Forwarded-For`) |
| `LOG_PROXY_COUNT` | Only during spike S5 | `1` adds `forwardedEntries` to each request line in the log: the number of `X-Forwarded-For` entries, never an address. Remove it after the check |
| `SITE_URL` | **Required** | `https://<app>.replit.app` before cut-over, `https://bloodline.agency` after; https, no trailing slash |
| `SITE_INDEXABLE` | **Required** | `false` (or unset) until cut-over, then `true` |
| `GTM_ID` | **Required at cut-over** | Google Tag Manager container (`GTM-PZGGLWLP`); unset means no tag code and `check:launch` fails |
| `HSTS` | **`on` at cut-over** | Sends `Strict-Transport-Security` (one year) when `SITE_URL` is https; leave unset before the custom domain works |
| `MEDIA_ENV` | Leave unset | `prod` on a deployment, `dev` elsewhere |
| `STORAGE_BACKEND` | Leave unset | A deployment always uses App Storage; `local` is refused there |
| `REPLIT_BUCKET_ID` | Optional | App Storage bucket; default is the app's default bucket |
| `MEDIA_LOCAL_ROOT` | Never | Check runs on a local machine only |
| `REPLIT_DOMAINS`, `REPLIT_DEV_DOMAIN` | Set by Replit | Added to the origins the admin API accepts writes from |
| `RESEND_API_KEY` | **Required for mail** | Without it notifications only go to the log (`check:launch` fails) |
| `RESEND_BASE_URL` | Never | Local test server only |
| `MAIL_FROM` | **Required for mail** | Bare address on a domain verified with the provider, for example `no-reply@bloodline.agency` |
| `CONTACT_TO` | Fallback | Recipient address or addresses, comma separated (register item 11). The admin setting Contact form recipients (Settings) is used first; `CONTACT_TO` only when that list is empty. `check:launch` fails when both are empty |

### Unverified until the spikes

Stack-decision section 10 lists spikes S1 to S9 (the S2 and S3 fallbacks are already built: one process serves the
site, the API and the admin). S10 to S16 are added by this hand-off.

| # | Unverified | How to check on Replit | If it fails |
|-|-|-|-|
| S1 | **Passed 2026-12-21** (Node v24.24.0, psql 16.16, build exit 0 in 12 s with the committed `modules`). `nodejs-24` and `postgresql-16` module names; Corepack and the sha512 pin on Replit's Node 24 | After import and step 1, `node -v` shows v24, and `sh scripts/replit.sh build` in the Shell ends with the build line `build-server: dist/index.mjs written` | Use the module Replit offers for Node 24 (or `nodejs-22`); without Corepack, use Replit's pnpm 10 |
| S2 | **Passed in part 2026-12-24** (signed-in browser, private site: 48 pages answer 200 with one H1 each). The deployment serves server rendered HTML from the single process | `curl -s https://<app>.replit.app/ \| grep -c '<h1'` is 1, and the page title and JSON-LD are in the HTML | Check the deployment logs for the run command |
| S3 | **Passed 2026-12-24** (signed-in browser). `/admin/`, `/` and `/api/healthz` from the same process behind Replit's router | `curl -sI` each: 200; `/api/healthz` answers `{"status":"ok"}` | Check `[[ports]]` holds a single entry on 3000 |
| S4 | Headers pass through Replit's proxy | `curl -sI https://<app>.replit.app/agency/aspen-digital/` (one 301 with `Location: .../about-us/#aspen-digital`), `curl -sI .../` (`Cache-Control`, `X-Robots-Tag: noindex, nofollow` while not indexable), the sign-in answer's `Set-Cookie: __Host-bl_session` | Adjust the header strategy before cut-over |
| S5 | **Measured 2026-12-24 on the private site: 4 (B = A + 2, twice). Repeat with Public access before setting `TRUST_PROXY_HOPS`**, the sign-in layer may add entries. How many proxies append to `X-Forwarded-For` | See "Spike S5" below the table | Rate limit per session and per form token only |
| S6 | Cold start after 20 minutes idle, and connections per instance | `curl -w '%{time_starttransfer}'` on `/` after 20 idle minutes: under 3 s; Database tool Monitoring shows the connection count under load | Reserved VM deployment; lower `DATABASE_POOL_MAX` |
| S7 | **Passed 2026-12-24** (122 `/media/` files answer 200; the bucket is shared with the workspace). App Storage from the published app; whether the bucket is shared with the workspace | After the first publish, open an image URL from a page (`/media/prod/media/...`, 200); list the bucket in the Object Storage tool and check the `prod/` keys | Adjust the environment prefix guard (`lib/storage`) |
| S8 | Request body limit for a 20 MB upload | Upload a 19 MB image in the admin media library | Lower the limit or upload straight to App Storage with a signed URL |
| S9 | Outbound HTTPS to the mail provider | Send the contact form on the published app with `RESEND_API_KEY` set; the provider's log shows one accepted message to a project-owned test inbox | Use Replit's connector for the provider |
| S10 | **Passed 2026-12-22** (`applied: 3`, no schema review). `replitManagedMigrations = false` is honoured, and Replit still creates the production database with it set | First publish: no schema review in the Publish pane, the server log shows `database migrations applied` with `applied: 3` and then `content seeded into the empty database` | Remove the line, decline the review in the Publish pane; the start-up baseline accepts tables made by Replit only when they match the migrations exactly |
| S11 | **Failed 2026-12-22** (port not open after about 55 s); the Shell seed in step 6 replaces it. The first start, including the seed on empty (about 40 s locally, longer with App Storage), fits the time Replit waits for the port | The first published start reaches `site listening` and the address answers | Publish once without `SEED_ON_EMPTY`, then run `corepack pnpm seed --target prod --skip-migrations` from the Shell with the production `DATABASE_URL` read as in step 7 and `STORAGE_BACKEND=replit` |
| S12 | Corepack's pnpm download from the build step is still cached when the deployment runs `start` | Deployment log of a cold start: no pnpm download lines before `site listening` | Set the deployment `run` to `node --enable-source-maps artifacts/site/dist/index.mjs` with `NODE_ENV=production` (what `pnpm start` runs) |
| S13 | **Passed 2026-12-24** (production seed run from the Shell). The production database accepts connections from the workspace Shell | Step 7 connects | Create the first Admin from a one-off publish with a temporary start-up script |
| S14 | **Passed 2026-12-24** (port 3000, listening about 1 s after the start). Replit sets `PORT` to the `localPort` (3000) in the deployment | Deployment log line `site listening` shows the port | Set `localPort` to the logged port |
| S15 | **Lock passed 2026-12-21** (PostgreSQL 16.10 development database: the second connection gets `f` while the lock is held, `t` after release). Still open: two instances starting together. Advisory locks serialise two instances starting at once (migrations and the seed on empty); the local PGlite database shares one session across connections, so it cannot show this. The machine cap is under Publishing, Advanced settings, Resource usage, Edit (the page showed "3 max" on 2026-12-21; the edit dialog itself was not opened) | Two Shell tabs on the development database: `psql "$DATABASE_URL" -c 'select pg_advisory_lock(42), pg_sleep(30)'` in one, `psql "$DATABASE_URL" -c 'select pg_try_advisory_lock(42)'` in the other answers `f` | Keep the deployment at one machine (step 6) |
| S16 | Background work while Autoscale is idle | 2026-12-24: the contact mail sweep lost its database connection while the app was idle (`contact notification sweep failed`, one time). Before launch, send the contact form with the real mail provider, leave the site idle, and check that the notification arrives and a failed one is retried | Reserved VM deployment |

#### Spike S5: how many proxies

Addresses are redacted in the log, so the check works with counts. Run it against the published app, not the workspace
(the proxies in front of the two may differ), with Public access.

1. Set `LOG_PROXY_COUNT=1` in the production secrets (`LOG_LEVEL` unset or `info`) and publish.
2. Send one request without the header and one with a made-up value that holds two entries:

   ```sh
   curl -s -o /dev/null 'https://<app>.replit.app/robots.txt?s5=without'
   curl -s -o /dev/null -H 'X-Forwarded-For: 192.0.2.1, 192.0.2.2' 'https://<app>.replit.app/robots.txt?s5=with'
   ```

3. In the deployment log find both lines (search `s5=`) and read `forwardedEntries`: A without the header, B with it.

   | Result | Meaning | `TRUST_PROXY_HOPS` |
   |-|-|-|
   | A is 1 or more, B = A + 2 | The proxies add to what the visitor sends; the visitor's address is the Ath entry from the right | A |
   | A is 1 or more, B = A | The proxies throw away what the visitor sends and write their own entries | A |
   | A = 0, or any other B | The header cannot be trusted (for example B = A + 1: a proxy keeps a value it is given instead of adding to it) | Stop and use the fallback in the table |

4. Send both requests again to see the same counts twice, then remove `LOG_PROXY_COUNT` and publish.

Two entries, not one: with a single made-up entry, a proxy that replaces the value and a proxy that keeps it give the
same count.

## Test accounts

No account and no password is stored in this repository. To create the first Admin on a local database:

```sh
corepack pnpm admin:create                 # asks for email and password
```

Then sign in at http://localhost:3000/admin/ and invite an Editor from Users. The invitation link shows on screen and
is in the server log while mail is the log provider (`"event":"auth-link"`); open it in another browser profile to set
the Editor's name and password. For a fixed local test account, keep its email and password in a git-ignored
`.env.test.local`. `check:admin-api` and `check:admin-ui` make their own Admin and Editor with passwords generated at
run time and delete them at the end.
