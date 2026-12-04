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

Requires Node.js 20.9+ (LTS recommended) and npm.

```bash
git clone https://github.com/buriburiZAEMON-py/SYNCORA.git
cd SYNCORA
npm install
cp .env.example .env.local   # then fill in values
npm run dev                  # http://localhost:3000
```

### Useful scripts

| Command                | What it does                     |
| ---------------------- | -------------------------------- |
| `npm run dev`          | Start the dev server             |
| `npm run lint`         | ESLint (fails on any warning)    |
| `npm run typecheck`    | TypeScript type check            |
| `npm run format`       | Format all files with Prettier   |
| `npm run format:check` | Check formatting without writing |

## Secret scanning

Commits are scanned for secrets by [gitleaks](https://github.com/gitleaks/gitleaks) through a pre-commit hook. Install gitleaks before committing (for example `winget install Gitleaks.Gitleaks`, `brew install gitleaks`, or download a release). Never commit `.env.local` or any real key.

## License

[MIT](LICENSE)
