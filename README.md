# SYNCORA

**Never miss an important date, together.**

SYNCORA is a free, open-source shared-deadline app for groups. One person marks a date once, such as a hackathon registration, a birthday or a submission. Every member of the group is reminded together until each of them marks it done, and everyone can see who has finished and who hasn't.

> 🚧 Early development. The app is being built in public, phase by phase.

## Core loop

Create a group → add an event with a deadline → share an invite link → friends join → everyone gets reminders → people mark it done → the group sees who hasn't finished yet.

## Tech stack

| Area          | Choice                                         |
| ------------- | ---------------------------------------------- |
| App           | Next.js (App Router) + TypeScript (strict)     |
| Styling       | Tailwind CSS                                   |
| Database/Auth | Supabase (PostgreSQL + RLS, Google login)      |
| Jobs          | Inngest                                        |
| Reminders     | Web push (PWA) and calendar (.ics) sync        |
| Monitoring    | Sentry                                         |
| CI            | GitHub Actions (lint, type check, secret scan) |

## Run locally

Requires Node.js 24 (LTS), npm, and [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for the local Supabase database).

```bash
git clone https://github.com/buriburiZAEMON-py/SYNCORA.git
cd SYNCORA
npm install

# Local Supabase (Postgres + Auth) in Docker. Applies every migration in supabase/migrations.
cp supabase/.env.example supabase/.env   # add a Google OAuth client to test login
npm run db:start                         # prints API_URL, PUBLISHABLE_KEY and SECRET_KEY

cp .env.example .env.local               # paste the three values printed above
npm run dev                              # http://localhost:3000
```

### Useful scripts

| Command                | What it does                                         |
| ---------------------- | ---------------------------------------------------- |
| `npm run dev`          | Start the dev server                                 |
| `npm run lint`         | ESLint (fails on any warning)                        |
| `npm run typecheck`    | TypeScript type check                                |
| `npm test`             | Unit tests (Vitest)                                  |
| `npm run format`       | Format all files with Prettier                       |
| `npm run format:check` | Check formatting without writing                     |
| `npm run db:start`     | Start the local Supabase stack                       |
| `npm run db:reset`     | Rebuild the local database from migrations           |
| `npm run db:test`      | Database tests (pgTAP): schema, signup switch, RLS   |
| `npm run db:types`     | Regenerate TypeScript types from the database schema |

## Secret scanning

Commits are scanned for secrets by [gitleaks](https://github.com/gitleaks/gitleaks) through a pre-commit hook. Install gitleaks before committing (for example `winget install Gitleaks.Gitleaks`, `brew install gitleaks`, or download a release). Never commit `.env.local` or any real key.

## License

[MIT](LICENSE)
