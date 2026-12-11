# SYNCORA security review (milestone 10.2)

- Date: 2026-12-06
- Scope: the whole app as of `main` after Phase 9B plus this review's fixes: every page, API route and server action, the database (22 tables, 42 RLS policies, every client-callable function), rate limits, input validation, secrets and HTTP security headers.
- Method: read every route and action, queried the live local database catalog (policies, grants, functions), ran gitleaks over the full history, searched the browser bundle for server-only values, and backed each area with automated tests that run in CI and are shown to fail when the protection is removed (`npm run test:mutations`).

Legend: ✅ passes, 🔧 fixed in this review, 📌 accepted or deferred (with the reason and when it is handled).

## 1. Authorization on every route

### Pages

| Route                                | Who       | Check                                                                                                        |
| ------------------------------------ | --------- | ------------------------------------------------------------------------------------------------------------ |
| `/login`                             | public    | ✅ only reads `?error`, `?next` (same-site paths only, `safeNextPath`)                                       |
| `/`                                  | signed in | ✅ redirects to `/groups`                                                                                    |
| `/groups`                            | signed in | ✅ proxy + layout `getUser()`; data through RLS                                                              |
| `/groups/[groupId]`                  | members   | ✅ RLS returns nothing to non-members, page shows 404                                                        |
| `/groups/[groupId]/events/[eventId]` | members   | ✅ RLS; ended events redirect away                                                                           |
| `/join/[token]`                      | signed in | ✅ preview via `get_invite_preview` (rate limited, hash only), `no-referrer`, token kept out of request logs |
| `/notifications`, `/profile`         | signed in | ✅ own rows only (RLS)                                                                                       |
| `/settings`                          | signed in | ✅ redirects to `/profile` (internal path only, no open redirect)                                            |

Two gates everywhere: the proxy (`src/proxy.ts`) sends signed-out visitors to `/login`, and the `(app)` layout checks `getUser()` again on the server.

### API routes

| Route                                           | Check                                                                                                                                           |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /auth/callback`                            | ✅ code exchange by Supabase; `next` limited to same-site paths; timezone validated                                                             |
| `POST/DELETE /api/push`                         | ✅ same-origin check, signed in, 1 KB body, zod; saving through a rate-limited definer function                                                 |
| `POST /api/snooze`                              | ✅ same-origin, signed in, 1 KB body, zod; database checks the rest (30/h)                                                                      |
| `GET /api/calendar/[token]`                     | ✅ token format validated; hash lookup; 120/h per caller and 240/h per feed; same answer for unknown/revoked/malformed; token kept out of logs  |
| `GET /api/google-calendar/connect`, `/callback` | ✅ signed in; OAuth `state` (CSRF) + PKCE in an httpOnly 10-minute cookie; same Google email as the login; token stored encrypted (AES-256-GCM) |
| `/api/inngest`                                  | ✅ signed by Inngest in production (`INNGEST_SIGNING_KEY`); dev mode refused on a deployment                                                    |

### Server actions (39)

✅ Every action reads the user from the session (`getCurrentUser()`), never from the form; validates input with zod (directly or through `parseEventForm` / shared id schemas); checks the role in code (`lib/groups/permissions.ts`), and the database checks it again (RLS or a `security definer` function that uses only `auth.uid()`). Next.js rejects server-action calls from other origins.

## 2. Row-level security and database functions

- ✅ RLS is enabled on all 22 public tables (checked in the catalog; the behaviour is proven table by table in `19_rls_every_table`).
- ✅ Signed-out visitors (`anon`) can read nothing and write nothing (`19_rls_every_table`, `non-member-api`).
- ✅ For every table, a signed-in outsider cannot select, insert, update or delete another group's rows (`19_rls_every_table`, 113 checks; adding a table without covering it makes the test fail).
- ✅ The same holds through the public API with a real session (`tests/integration/non-member-api.test.ts`, the 10.2 checkpoint test).
- ✅ Every `security definer` function sets `search_path = ''`, identifies the caller with `auth.uid()` only, and has execute revoked from `public`/`anon`; server-only functions (reminder delivery, cleanup, digests, Google sync helpers) are callable by the service role only.
- ✅ Writes that need several rows or special rules (joining, roles, leaving, hand-overs, deleting groups and accounts, updates) go only through those functions; direct table writes are limited by policies and column grants.
- 📌 Eight small helpers are executable by `anon`: pure calculations (`escalation_schedule`, `reminder_offset_label`, …) or trigger functions. They read no data. Accepted.

## 3. Rate limiting

✅ Already limited: sign-in (Supabase Auth), group creation 10/h, invite creation 20/h, invite preview 30/10 min, joining 10/10 min, nudges (1 per person per event per 12 h, 20/h), snoozes 30/h, push devices 60/h, calendar feed creation 10/h and use 120/h, updates 20/h, replies 60/h, reactions 120/h, edits 60/h, account deletion 10/h.

🔧 Fixed: creating/editing/deleting events, marking done/undo and assignments had no limit, yet each one refreshes every group member's page and starts background jobs (reminder planning, Google Calendar sync; Inngest free tier is 50k runs a month). Migration `20261219100000_write_rate_limits` adds database triggers: events 60/h, done toggles 120/h, assignments 120/h per user. Server jobs and cascades (deleting a group or an account) are not counted. The app shows "Too many changes in a short time". Test: `20_write_rate_limits`.

📌 Not limited, by design: saving your own name/avatar/settings, leaving a group, changing roles (owner only), deleting a group (owner only). They affect only your own data or need ownership, and fan out to nobody outside the group.

## 4. Input validation

- ✅ zod on every action and route body; bodies size-capped on JSON routes.
- ✅ The database re-validates with check constraints (lengths, formats, known values, hidden characters in names and custom event types, https-only push endpoints, in-app link paths).
- ✅ User text is rendered as text by React (no HTML or Markdown); only http/https links are clickable, with `rel="noopener noreferrer nofollow"`.
- ✅ The only `dangerouslySetInnerHTML` is a fixed inline script with no user data (the start-up portal), and it now carries the CSP nonce.

## 5. Secrets and the browser

- ✅ gitleaks over the full history: no leaks. Pre-commit hook and CI also run it.
- ✅ Only `.env.example` files are tracked; `.env.local`, `supabase/.env` and the planning documents are git-ignored.
- ✅ No server-only value (service role key, VAPID private key, Google client secret, token encryption key) appears in the browser bundle; only the three `NEXT_PUBLIC_` values do, by design.
- ✅ Server-only modules use `import 'server-only'`; the service-role client is used only in Inngest functions and reviewed server code.

## 6. HTTP security headers

🔧 Fixed: rules.md requires security headers, but only the service worker had a CSP. Now every response sends:

- `Content-Security-Policy` with a fresh nonce per request (`src/proxy.ts`, `src/lib/http/csp.ts`): scripts only from our origin or with the nonce (`'strict-dynamic'`, no `'unsafe-inline'` for scripts, no `eval` in production), network only to our origin and Supabase, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `upgrade-insecure-requests` in production.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy` (camera, microphone, geolocation, topics off), and `Strict-Transport-Security` in production.

Verified in the browser: every page and flow (153 browser checks) runs with no CSP violation. Unit test `tests/unit/csp.test.ts`.

📌 `style-src` allows inline styles (React style attributes, fonts). Inline styles can't run code. Accepted.

## 7. Other

- ✅ Logs: tokens in paths (calendar feed, invites) are excluded from request logs; no user text, tokens or push details are logged. Sentry and its scrubbing come in 10.3.
- ✅ 10.3 Sentry: errors only (no tracing, no replay). Every `dataCollection` option is off (user, cookies, headers, bodies, query strings, local variables), and every event and breadcrumb goes through `src/lib/monitoring/scrub.ts` (e-mails, JWTs, keys, invite/calendar tokens, Postgres values, console output removed or masked). Browser reports go through the same-origin `/api/monitoring` tunnel, which only forwards to our own Sentry project, caps the size at 200 KB and refuses other origins. Checked with a local fake Sentry: no personal data or IP addresses arrive.
- ✅ 10.3 Reminder log: `reminder_log` (ids, times, counts, short status words; service role only, no client access, pruned after 30 days).
- 📌 Supabase session cookies are readable by browser JavaScript (standard for `@supabase/ssr`, the browser client needs them). Mitigated by the strict CSP above. Accepted.
- 📌 Production setup (Phase 12): set `INNGEST_SIGNING_KEY`, enable the before-user-created hook in the hosted dashboard, re-check the auth callback behind Vercel, and confirm HSTS and CSP on the deployed domain.

## Result

All six areas pass. Three fixes were made: security headers with a strict nonce-based CSP, rate limits on event writes, done toggles and assignments, and a friendly message when a limit is hit. Every protection here is covered by tests that run in CI, and `npm run test:mutations` shows each test fails when its protection is removed (15 deliberate breakages).

## 10.4 Privacy basics

- ✅ Privacy policy (`/privacy`) and terms (`/terms`): public pages, linked from the login card, the profile page and the Delete account sheet. No contact details of any kind in them.
- 🔧 Fixed: Supabase Auth keeps two things that do not cascade from `auth.users`: the login log (`auth.audit_log_entries`, with the person's name and e-mail) and the sign-in hand-off (`auth.flow_state`, which can hold Google provider tokens). `delete_my_account` now deletes both (and stray refresh tokens) in the same transaction; if a platform refuses access to those tables, that step is skipped rather than blocking the deletion. A one-time clean-up removed the entries left by earlier deletions.
- ✅ Checkpoint test `22_account_deletion_leaves_nothing`: every column that points at a user (found from the foreign keys, so new tables are covered) and a sweep of every row of every table find no trace of the deleted person's id, e-mail or name. Deliberate breakage (login log not cleaned) is caught.
- 📌 Providers' own platform logs (Supabase, Vercel, Sentry, Inngest) are outside the database; the privacy policy says they may keep short-lived security and system logs.

## 10.5 Backups and environments

- ✅ `npm run db:backup` exports roles, the `public` schema, all `auth` + `public` rows, the migration history, and `extras.sql`.
- 🔧 Found in the restore drill: a plain dump misses two SYNCORA objects that live in Supabase-managed schemas: the `auth.users` trigger that creates profiles, and the `realtime.messages` policy that limits live updates to group members. The backup now captures both in `extras.sql`, and the restore checks that they exist.
- 🔧 Found in the restore drill: a fresh Supabase database gives `anon`, `authenticated` and `service_role` full rights on every new table and function in `public`. A dump only re-adds grants and never removes these defaults. Restored naively, every table would be open to signed-out users (99 objects too wide). `npm run db:restore` now resets the default privileges first, then checks that every table, sequence and function has exactly the grantees in the backup. The restore fails otherwise.
- ✅ Restore refuses the local development database and any non-empty target. It runs in one transaction and checks row counts per table.
- ✅ Checkpoint drill: the local database was backed up, encrypted with age, decrypted, and restored into a throwaway second Supabase stack.
  - 51 tables and 2,151 rows identical, 0 permission differences.
  - Table and function permissions, function bodies, RLS policies and default privileges are identical to the source (compared by fingerprint).
  - All 728 database tests pass against the restored copy.
- ✅ Weekly workflow `backup.yml`:
  - stores backups ONLY in a private Backblaze B2 bucket (owner rule: never on GitHub, no artifacts, not even while testing);
  - encrypted with age to a public key before upload (the private key never touches GitHub or Backblaze), plain files deleted first, upload refused unless every file is an age file;
  - B2 key limited to that one bucket and write only, so a leaked key cannot read backups;
  - the bucket's lifecycle rule deletes copies 30 days after upload;
  - read-only GitHub token, actions pinned by SHA, CLI pinned by the lockfile, connection details and bucket name masked;
  - skips with a notice until configured.
- ✅ Backups keep personal data, including that of accounts deleted later, for up to 30 days. The runbook explains how to delete those accounts again after a restore.

## 10.S Phase 10 security check

- ✅ Secrets: the full Git history passes gitleaks. The only tracked env files are the two `.env.example` files. No backups, keys or private planning files are tracked.
- ✅ Browser bundle: a production build was searched for every server-only value (service key, VAPID private key, Google client secret, token encryption key). None are present.
- ✅ Access control: all 23 tables have RLS on, and signed-out visitors have no table access. 736 database tests pass, including the every-table RLS matrix, the restore drill and the deletion sweep. All 19 deliberate breakages are caught, and the 9 tests that attack the API as a non-member pass.
- 🔧 Fixed: the public error-report relay (`/api/monitoring`) had no spam limit. It now allows **5 reports per sender per day** (UTC) and 100 per hour in total. A signed-in person is counted by their account; a signed-out visitor is counted by IP. Only a hash is used, so neither the user id nor the IP is stored. Extra reports get `429`, with `Retry-After` set to the next midnight UTC. If the limiter itself can't be reached, the report still goes through, because error reports matter most when something is broken. Covered by `23_monitoring_report_limit` and a deliberate breakage, and checked live against a local fake Sentry: 5 reports pass, the 6th is refused, other senders are unaffected.
- ✅ Packages: `npm audit` finds no vulnerabilities, and the lockfile is committed.
- ✅ Logs and Sentry: log lines carry only ids, counts and short status words, and every text field goes through the scrubber. Sentry events are scrubbed in the browser and on the server, and the backup workflow masks the connection details.
- 🔧 Fixed: a unit test used a personal first name as its sample computer name. It now uses a neutral one.
