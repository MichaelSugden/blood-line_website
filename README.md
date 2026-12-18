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

| Command | What it does |
|-|-|
| `corepack pnpm dev` | Site server with Vite in middleware mode on http://localhost:3000 (applies migrations first) |
| `corepack pnpm build` | Client build, SSR build and the bundled server in `artifacts/site/dist/` |
| `corepack pnpm start` | Production server from the build (applies migrations first; `SKIP_MIGRATIONS=1` skips) |
| `corepack pnpm typecheck` | TypeScript project references, all packages |
| `corepack pnpm db:generate --name <name>` | New SQL migration in `lib/db/migrations/` from the Drizzle schema |
| `corepack pnpm db:migrate` | Applies pending migrations to `DATABASE_URL` |
| `corepack pnpm db:check` | Lists the tables and checks them against the data model (32) and that `users` is empty |
| `corepack pnpm seed` | Content seed: migrations, then every content table from `scripts/seed-data/` and `docs/copy/en/`, media into `.data/media/` (first run about 40 s, later runs under 1 s) |
| `corepack pnpm seed -- --expect-no-changes` | Same, and exits 1 if any row changed (idempotency check) |
| `corepack pnpm check:copy` | Parses the English copy (797 shipping lines) and checks every line is used and the fixed copy catalog is current |
| `corepack pnpm copy:catalog` | Rewrites `lib/content/src/generated/fixed-copy.en.json` after a copy change |
| `corepack pnpm check:content` | Reads every template's data from `DATABASE_URL` in both placeholder modes (needs a seeded database) |
| `corepack pnpm test` | Unit tests for the copy parser and the rich text renderer |

Checks with planted failures:

```sh
bash scripts/smoke-http.sh http://localhost:3000   # 8 HTTP cases against a running server
bash lib/db/proofs/check-tables.sh                 # table check on a throwaway database (port 5434), 4 cases
bash lib/content/proofs/check-copy.sh              # copy parser and mapping, 10 cases
bash lib/content/proofs/check-tests.sh             # unit tests and two sabotaged renderer copies, 3 cases
bash scripts/proofs/check-extract.sh               # redirect table count and seed-data freshness, 5 cases
bash scripts/proofs/check-seed.sh                  # seed twice, idempotency, admin edits kept, reads (port 5436), 13 cases
```

`scripts/proofs/check-extract.sh` needs the intake folder next to `03-build/` (it regenerates `scripts/seed-data/`); the
seed itself never reads the intake, so it runs on Replit.

Seeded content (English only; Dutch rows follow the Dutch copy round): 5 labels, 7 offices, 6 services, 7 case
studies, 2 posts, 11 fixed page SEO rows, 64 redirects, 35 media files. Team members (43, first names only) and client
logos (19) are seeded as drafts: they show on the site only once consent or logo permission is recorded. Placeholders
from the copy (`[CONFIRM: value]`) render highlighted until launch; `launchIssues()` in `lib/content` lists them.

Schema changes always go through `db:generate` and a committed migration; never `drizzle-kit push` against production.

## Layout

| Folder | What it holds |
|-|-|
| `artifacts/site/` | Express 5 server (`server.ts`), React SSR entries, pages; mounts the API at `/api` |
| `artifacts/api-server/` | JSON API router (`/api/healthz` so far) |
| `lib/db/` | Drizzle schema, migrations, pool, migrate runner |
| `lib/i18n/` | Locales (`en` at the root, `nl` under `/nl/`), route helpers, UI string catalogs |
| `lib/content/` | Copy parser, rich text renderer, read functions per template, launch issues |
| `lib/storage/` | Media storage (local folder `.data/media/` in development; Replit App Storage follows in B6) |
| `lib/images/` | Image variants with sharp (AVIF, WebP and the original format, 320 to 1920 px) |
| `scripts/` | Seed, intake extract and check scripts; `scripts/seed-data/` holds the committed seed facts |

## Test accounts

None yet. Admin accounts and the first-admin command arrive with the admin batch (B6).
