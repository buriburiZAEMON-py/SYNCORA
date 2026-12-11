# Backups, restore and environments

How SYNCORA's database is backed up, how to get it back, and which databases exist.

## Environments

|                 | Local                                             | Development (hosted)                                                                     | Production (hosted)                                 |
| --------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Database        | Supabase CLI stack in Docker (`npm run db:start`) | its own Supabase project                                                                 | its own Supabase project                            |
| Used for        | daily coding, tests                               | trying the app over HTTPS (real phone push, Google Calendar subscription) before release | real users                                          |
| Gets changes by | `npx supabase migration up`                       | `npx supabase db push` (linked to the dev project)                                       | `npx supabase db push` (linked to the prod project) |

Rules:

- Every schema or RLS change is a migration file in `supabase/migrations/` and goes to each environment the same way. Nobody edits tables in a hosted dashboard.
- Development and production never share keys, users or data. Never copy production data into development.
- The Supabase free plan allows two active projects, which is exactly dev + prod.

## The Supabase free plan: read this

- **No automatic backups.** The free plan has no daily backups or point-in-time recovery. The weekly export below is the only copy.
- **Projects pause when inactive.** A free project with no activity for about 7 days is paused. A paused project serves nothing until someone restores it from the dashboard. Supabase states that paused free projects can be restored for a limited time (90 days at the time of writing). After that, only a data download may be offered. Check the current Supabase documentation before relying on that window.
- The weekly backup job only reads the database. Do not count on it to keep the project awake.
- **GitHub disables scheduled workflows** in a public repository after 60 days without repository activity. If the repository goes quiet, open Actions → Database backup and re-enable it.

## What a backup contains

`npm run db:backup` (or the weekly workflow) writes one folder:

| File                                     | Contents                                                                                                                                                                                  |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `roles.sql`                              | custom database roles (Supabase's own roles are left out)                                                                                                                                 |
| `schema.sql`                             | everything in `public`: tables, RLS policies, functions, triggers, grants                                                                                                                 |
| `data.sql`                               | all rows of `auth` (users, identities, …) and `public`                                                                                                                                    |
| `history-schema.sql`, `history-data.sql` | the migration history, so `supabase migration list` stays correct after a restore                                                                                                         |
| `extras.sql`                             | SYNCORA objects that live in Supabase-managed schemas: the trigger on `auth.users` that creates profiles, and the policy on `realtime.messages` that limits live updates to group members |

**A backup holds real personal data** (names, e-mails, posts). Never commit it (`/backups/` and `*.age` are gitignored) and never share it unencrypted.

## Weekly encrypted backup (Backblaze B2)

**Backups are stored only in a private Backblaze B2 bucket. Never on GitHub:** no workflow artifacts and no files in the repository, not even encrypted and not even while testing.

`.github/workflows/backup.yml` runs on GitHub's computers every Monday at 03:17 UTC, and on demand from Actions → Database backup → Run workflow. It:

1. Exports the production database with the Supabase CLI pinned in `package-lock.json`.
2. Encrypts the folder with [age](https://age-encryption.org) to your public key, then deletes the plain files.
3. Refuses to upload anything that is not an age-encrypted file.
4. Uploads it to the private B2 bucket under `syncora/`. The bucket deletes copies older than 30 days by itself.

Two locks protect each copy: the bucket is private, and the file inside is encrypted. A copy stays unreadable even if the bucket were ever exposed.

Backblaze B2's free tier: the first 10 GB of storage are free, and a SYNCORA backup is well under 1 MB today. Check Backblaze's current pricing page when you sign up.

### One-time setup (owner)

**Encryption key**

1. Install age (free): `winget install FiloSottile.age`.
2. Create a key pair on your own computer, not in the repository folder:
   ```powershell
   age-keygen -o "$HOME\syncora-backup-key.txt"
   ```
   It prints `Public key: age1...`. The file holds the **private** key.
3. Keep the private key file somewhere safe and offline, such as a password manager or a USB stick. **If it is lost, every backup is unreadable. Nobody can recover it.** If it leaks, make a new key pair, replace the variable, and delete the old backups in B2.

**Backblaze B2**

4. Create a free Backblaze account and open **B2 Cloud Storage**.
5. **Buckets → Create a Bucket:**
   - a unique name, such as `syncora-backups-<random letters>`;
   - **Files in Bucket: Private**;
   - **Default Encryption: Enable**.
6. On the bucket, open **Lifecycle Settings → Use custom lifecycle rules**:
   - File path: `syncora/`;
   - Days till hide: `29`;
   - Days till delete: `1`.

   Copies are then deleted 30 days after upload (hidden after 29, deleted a day later).

7. Note the bucket's **Endpoint** shown on the bucket list, for example `s3.us-west-004.backblazeb2.com`.
8. **Application Keys → Add a New Application Key:**
   - Name: `syncora-backup-upload`;
   - Allow access to bucket: **only this bucket**;
   - Type of access: **Write Only**.

   Copy the **keyID** and **applicationKey**: the key is shown only once. With a write-only key, GitHub can add backups but can never read or download them. If the first run fails with "Access Denied", make a new key with **Read and Write** instead.

**GitHub** (Settings → Secrets and variables → Actions)

9. **Secrets:**
   - `BACKUP_DB_URL`: the production **Session pooler** connection string (Supabase dashboard → Connect → Session pooler, port 5432), with the database password filled in. GitHub's runners have no IPv6, and the direct connection is IPv6-only, so the pooler is required.
   - `B2_KEY_ID`: the keyID.
   - `B2_APPLICATION_KEY`: the applicationKey.
10. **Variables:**
    - `BACKUP_AGE_RECIPIENT`: the `age1...` public key.
    - `B2_BUCKET`: the bucket name.
    - `B2_S3_ENDPOINT`: `https://` followed by the endpoint, for example `https://s3.us-west-004.backblazeb2.com`.
11. Run the workflow once by hand. Then check in Backblaze (Browse Files → your bucket → `syncora/`) that a `.tar.age` file appeared.

Until everything is set, the job does nothing and only leaves a notice.

## Making a backup by hand

```powershell
npm run db:backup                      # local database -> backups/<time>/
$env:BACKUP_DB_URL = "<session pooler URL>"
npm run db:backup -- --remote          # hosted database
Remove-Item Env:BACKUP_DB_URL
```

## Restoring

The restore script only restores into an **empty** database. It refuses the local development database (port 54322) and any database that already has tables. It runs in one transaction, so it either restores everything or nothing. Afterwards it checks:

- each table has exactly as many rows as the backup;
- every table, sequence and function has exactly the permissions in the backup. A fresh Supabase project gives broad default permissions, which the script removes first, so a restore never widens access;
- the `extras.sql` trigger and policy exist;
- no table in `public` has RLS turned off.

It needs Docker, or `psql` on the PATH.

### 1. Get the backup

In Backblaze: Browse Files → your bucket → `syncora/` → download the newest `syncora-db-<time>.tar.age`. Then:

```powershell
age -d -i "$HOME\syncora-backup-key.txt" -o backup.tar syncora-db-<time>.tar.age
mkdir backups\restore; tar -xf backup.tar -C backups\restore; Remove-Item backup.tar
```

Use `-o` rather than `>`: PowerShell 5.1 can corrupt binary output that goes through `>`.

### 2a. Into a new Supabase project (disaster recovery)

1. Create a new project in the Supabase dashboard (same region if possible).
2. Copy its Session pooler connection string, then:
   ```powershell
   $env:RESTORE_DB_URL = "<new project's session pooler URL>"
   npm run db:restore -- backups\restore --yes
   Remove-Item Env:RESTORE_DB_URL
   ```
3. Configure the new project to match the old one. These settings are not in the database:
   - the before-user-created hook (Auth → Hooks);
   - the Google provider;
   - redirect URLs.
4. Point the app at the new project by updating the URL and keys in Vercel.
5. Keep the same `GOOGLE_TOKEN_ENCRYPTION_KEY`. The stored Google Calendar tokens can only be decrypted with it. If it is lost, users reconnect Google Calendar.
6. Run `npx supabase migration list` against the new project. Every migration should show as applied.

Not yet tested on a hosted project: restoring `roles.sql` as the hosted `postgres` user. The local drill had no custom roles. Check this the first time it is done (Phase 12).

### 2b. Into a throwaway local database (restore drill)

Use a second CLI stack with its own name and ports, so the development database is never touched:

1. Copy `supabase/config.jsonc` into a temporary folder as `<tmp>/supabase/config.jsonc`, then change:
   - `project_id` to `syncora_restore_drill`;
   - every `543xx` port to `553xx`;
   - turn off the auth hook, Google and the seed.
2. Start, restore, and run the database tests against it:
   ```powershell
   npx supabase start --workdir <tmp> -x realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor
   $env:RESTORE_DB_URL = "postgresql://postgres:postgres@127.0.0.1:55322/postgres"
   npm run db:restore -- backups\restore --yes
   Copy-Item -Recurse supabase\tests <tmp>\supabase\tests
   npx supabase test db --workdir <tmp>
   npx supabase stop --workdir <tmp> --no-backup
   ```
   Always pass `--workdir <tmp>`: without it these commands act on the development stack.
3. Delete `backups\restore` afterwards.

Do a drill at least once every few months, and after any big schema change.

### After any restore

Restoring an older backup brings back everything as it was on that day. That includes accounts that were deleted after the backup was made.

- SYNCORA keeps no list of deleted accounts, because the list itself would be kept data. This is one reason backups are kept for only 30 days.
- If you know of accounts deleted after the backup date, delete them again before reopening the app. Run the same clean-up the app runs, as that user, in the SQL editor:

  ```sql
  begin;
  set local role authenticated;
  select set_config('request.jwt.claims', json_build_object('sub', '<user id>', 'role', 'authenticated')::text, true);
  select public.delete_my_account('DELETE');
  commit;
  ```

  Don't use "Delete user" in the dashboard. It skips the clean-up (login log, group hand-over), and it fails for people who own groups.
