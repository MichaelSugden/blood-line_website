# Auth and roles | Bloodline | bloodline.agency on Replit

Phase 1 architecture, 2026-12-15. Related: `api-design.md` sections 4 and 5, `data-model.md` sections 4.1 to 4.4.

## 1. Decision: own email and password login, not Replit Auth

| | Replit Auth | Clerk (Replit's other built-in option) | Own session login (chosen) |
|---|---|---|---|
| Who can sign in | Users "sign in with their existing Replit accounts" on a Replit branded page (https://docs.replit.com/learn/projects-and-artifacts/auth.md, read 2026-12-15) | Accounts created inside the app; a dedicated Clerk tenant (same page) | Accounts created by an Admin |
| Fit for label leads and editors | Each would need a Replit account; the docs page does not say how to limit sign in to invited people (not covered, unverified) | Fits, but adds a third party service holding the user list, with its own plan limits and DNS for a branded domain | Fits: invitation by email, no outside account |
| Roles | Not covered on the docs page | Possible through Clerk metadata | Two roles in our own table |
| Dependencies | Replit's identity service | Clerk SDK and account | None beyond Node's `crypto` and PostgreSQL |
| Replit's own advice | "prototypes and internal tools" | "branded, customer-facing, or commercial products" | n/a |

Why: the brief says label leads and editors may not have Replit accounts, and the user base is a handful of people who
are all invited by the developer. An own login keeps the user list in the project's database, needs no third party
account, and is a few hundred lines of well understood code. The cost is that password storage, sessions, CSRF, rate
limits and resets are ours to get right; each is specified below.

## 2. Roles and permission matrix

Two roles, as in the brief: **Admin** (everything, users, submissions) and **Editor** (content only).

| Capability | Editor | Admin |
|---|---|---|
| Sign in, change own password, see and end own sessions | yes | yes |
| Case studies, blog posts, team members, labels, client logos, locations, services: create, edit, publish, unpublish, archive, reorder | yes | yes |
| Hard delete a content record | no | yes |
| Upload, edit alt text, delete unused media | yes | yes |
| Fixed page SEO fields | yes | yes |
| Privacy policy and terms text | no | yes |
| Client logo permission fields (register item 8) and team member consent (strategy Q17) | read only | yes |
| Case study "figures confirmed" (register item 9) | yes | yes |
| Preview drafts on the public site (`?preview=1`) | yes | yes |
| Redirects: view and test | yes | yes |
| Redirects: create, edit, delete, import | no | yes |
| Site settings (organisation data) | read | yes |
| Contact recipients | no | yes |
| Contact submissions: read, mark, resend, delete, export | no | yes |
| Users: invite, change role, disable, delete, issue reset link | no | yes |
| Content export (JSON), audit log | no | yes |

Enforcement: one middleware per route declares the minimum role (`requireRole('editor')` or `requireRole('admin')`), and
field level rules (client logo permission fields, legal page bodies) are checked in the handler. The admin app hides what
a role cannot do, but the server is the only check that counts. A test lists every `/api/admin` route and asserts that an
Editor session gets 403 on each Admin route and a non 403 on each Editor route (known bad: removing the role middleware
from one Admin route must fail the test).

The last active Admin cannot be disabled, demoted or deleted (409).

## 3. Passwords

- Hash: `scrypt` from Node's built in `crypto` (no native dependency), parameters N = 2^17, r = 8, p = 1, 16 byte random
  salt, 64 byte key. These are the scrypt minimums in OWASP's Password Storage Cheat Sheet ("N=2^17 (128 MiB), r=8
  (1024 bytes), p=1", https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html, read
  2026-12-15), which lists scrypt for when Argon2id is not available; Argon2id would need a native package. Stored as
  `scrypt$<N>$<r>$<p>$<salt>$<hash>` so parameters can be raised later; a login with old parameters rehashes. Compare with
  `crypto.timingSafeEqual`. `scrypt` with these parameters needs `maxmem` set to about 256 MB in the call.
- Rules: 12 to 128 characters, any characters, no composition rules; refused if it equals the email or appears in a short
  list of common passwords shipped with the code.
- Unknown email and wrong password give the same 401 message and the same timing (hash a dummy password for unknown
  emails).
- Changing or resetting a password deletes every other session of that user.

## 4. Sessions

- On login: 32 random bytes, base64url, sent as cookie `__Host-bl_session` with `HttpOnly; Secure; SameSite=Strict;
  Path=/`. Only the SHA-256 of the token is stored (`sessions.token_hash`).
- Lifetime: idle 2 hours, absolute 12 hours. `last_seen_at` is written at most once a minute.
- Every `/api/admin` request: look up the hash, check both expiries, check the user is `active` and that
  `password_changed_at` is older than the session; on failure delete the session and answer 401.
- Logout deletes the row and clears the cookie. Users can list and end their own sessions.
- Sessions live in PostgreSQL, so they work across Autoscale instances and survive restarts.
- The site server reads the same cookie only to allow `?preview=1`; it never writes it.
- The spike (check S4 in `stack-decision.md`) confirms `Set-Cookie` with the `__Host-` prefix passes Replit's proxy; the
  fallback name is `bl_session` with the same attributes.

## 5. CSRF

Admin, API and site share one origin (path routing), so the browser sends the session cookie to every path. Defences on
every state changing `/api` request (POST, PUT, PATCH, DELETE):
1. `SameSite=Strict` on the session cookie.
2. `Origin` header must equal `SITE_URL` (or the `*.replit.app` address before cut-over, or the development URL in
   development). Missing or different: 403.
3. Custom header `X-Requested-With: bloodline-admin` required (a cross site form cannot set it).
4. `Content-Type: application/json` required (multipart only on the upload route, which also needs 2 and 3).
The `cors` middleware from Replit's template is removed from the API server (no cross origin caller exists).

The public contact form carries its own signed token (`api-design.md` section 3); it changes no signed in state.

## 6. Rate limiting and lockout

Counters in `rate_limits` (PostgreSQL), so they hold across instances.

| What | Key | Limit | Effect |
|---|---|---|---|
| Failed logins per account | `login:email:<hash>` | 5 in 15 minutes | locked 15 minutes, 429 |
| Failed logins per IP | `login:ip:<hash>` | 20 in 15 minutes | 429 for 15 minutes |
| Reset requests | `reset:email:<hash>` and `reset:ip:<hash>` | 3 per hour per email, 10 per IP | 429 (the reply to the form stays 204 for the email case) |
| Invite token checks | `token:ip:<hash>` | 20 in 15 minutes | 429 |
| Contact form | `contact:ip:<hash>` | 5 in 10 minutes | 429 |

The limits are enforced in our own handlers, not in a library middleware, so they cannot be skipped by calling the
handler logic another way. Client IP: read from `X-Forwarded-For` at the position Replit's proxy is proved to write in
spike check S5 (counted from the right), never the first entry. Until that is proved, the per account and per form token
limits still hold.

## 7. Invitation and password reset

1. An Admin creates a user (email, name, role). The user is `invited` with no password.
2. The server creates an `invite` token (32 random bytes, stored as SHA-256, valid 72 hours) and emails the link
   `/admin/accept-invite?token=...`. The API response also returns the link once, so the Admin can pass it on while
   mail is not yet configured (register item 11).
3. The link opens a form (name, password twice). Only the form's POST (`/api/auth/accept-invite`) uses the token, sets
   the password, marks the user `active`, marks the token used and signs the user in.
4. Password reset works the same way with a `password_reset` token valid 1 hour, requested by the user
   (`/api/auth/request-reset`, always 204) or issued by an Admin as a link.
5. A new token of the same purpose cancels older unused ones.

Account creation happens only in step 1: no endpoint creates a user from a login or token flow.

## 8. Audit

`login`, `login_failed` (with email hash, not the password), `logout`, `invite`, `role_change`, `password_reset`, and every
content, redirect, settings, submission and export action are written to `audit_log` (Admin readable, 12 months).

## 9. Not at launch (recorded so it is a choice, not an omission)

- Two factor authentication. With a handful of invited users and no customer data beyond contact submissions, it is
  proposed as a later addition for Admins (TOTP). Open question N6 in the worklog.
- Single sign on with Google or Microsoft accounts of the labels.
