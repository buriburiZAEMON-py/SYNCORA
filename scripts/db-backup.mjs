#!/usr/bin/env node
// Export a full SYNCORA database backup (10.5).
//
//   npm run db:backup                 local database (Supabase CLI stack)
//   npm run db:backup -- --remote     the database in BACKUP_DB_URL
//   npm run db:backup -- --out <dir>  write into <dir> instead of backups/<time>
//
// Files written (restore order):
//   roles.sql       custom roles (Supabase built-in roles are left out)
//   schema.sql      public schema: tables, RLS policies, functions, triggers
//   data.sql        rows of auth + public (COPY format)
//   history-*.sql   supabase_migrations schema + rows, so `migration list`
//                   still knows which migrations are applied
//   extras.sql      our objects that live in Supabase-managed schemas
//                   (trigger on auth.users, policy on realtime.messages):
//                   the schema dump leaves auth and realtime out entirely
//
// The URL is read from the environment, never from the command line, so it
// does not end up in shell history. Backups hold real user data: the
// backups/ folder is gitignored and CI encrypts before uploading.

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const args = process.argv.slice(2);
const remote = args.includes("--remote");
const outIndex = args.indexOf("--out");
const stamp = new Date()
  .toISOString()
  .replace(/[:.]/g, "-")
  .replace(/-\d{3}Z$/, "Z");
const outDir = resolve(
  outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1] : join("backups", stamp),
);

let target = [];
if (remote) {
  const url = process.env.BACKUP_DB_URL;
  if (!url) {
    console.error(
      "BACKUP_DB_URL is not set. Use the Session pooler connection string (port 5432).",
    );
    process.exit(1);
  }
  target = [`--remote=${url}`];
}

const steps = [
  { file: "roles.sql", flags: ["--role-only"] },
  { file: "schema.sql", flags: [] },
  { file: "data.sql", flags: ["--data-only", "--use-copy"] },
  { file: "history-schema.sql", flags: ["-s", "supabase_migrations"] },
  { file: "history-data.sql", flags: ["--data-only", "--use-copy", "-s", "supabase_migrations"] },
  { file: "platform-schema.tmp.sql", flags: ["-s", "auth,realtime"] },
];

mkdirSync(outDir, { recursive: true });
console.log(`Backing up the ${remote ? "remote" : "local"} database into ${outDir}`);

// Run the pinned CLI from node_modules directly (no shell, so the URL is
// passed as one argument and never re-parsed).
const cli = join(
  dirname(createRequire(import.meta.url).resolve("supabase/package.json")),
  "dist",
  "supabase.js",
);
for (const step of steps) {
  const path = join(outDir, step.file);
  const result = spawnSync(
    process.execPath,
    [cli, "db", "dump", ...step.flags, ...target, "-f", path],
    {
      stdio: ["ignore", "ignore", "pipe"],
      encoding: "utf8",
    },
  );
  if (result.status !== 0) {
    // Never print the command: it can contain the database URL.
    const reason = (result.stderr ?? "").replace(/postgres(ql)?:\/\/\S+/g, "[db-url]").trim();
    console.error(`Failed while writing ${step.file}.\n${reason}`);
    process.exit(1);
  }
  const size = statSync(path).size;
  if (step.file === "schema.sql" && size < 1000) {
    console.error(`${step.file} is suspiciously small (${size} bytes). Stopping.`);
    process.exit(1);
  }
  if (!step.file.endsWith(".tmp.sql"))
    console.log(`  ${step.file.padEnd(20)} ${(size / 1024).toFixed(1)} KB`);
}

// From the auth/realtime schema keep only the statements that point at our
// public schema: those are ours; everything else there belongs to Supabase.
const platformPath = join(outDir, "platform-schema.tmp.sql");
const extras = [];
let current = null;
for (const line of readFileSync(platformPath, "utf8").split("\n")) {
  if (!current && /^CREATE (OR REPLACE )?(TRIGGER|POLICY) /.test(line)) current = [];
  if (current) {
    current.push(line);
    if (line.trimEnd().endsWith(";")) {
      const statement = current.join("\n");
      if (statement.includes('"public".')) extras.push(statement);
      current = null;
    }
  }
}
rmSync(platformPath);
writeFileSync(
  join(outDir, "extras.sql"),
  ["-- SYNCORA objects inside Supabase-managed schemas (auth, realtime).", ...extras, ""].join(
    "\n\n",
  ),
);
console.log(`  ${"extras.sql".padEnd(20)} ${extras.length} statement(s)`);
if (extras.length < 2) {
  console.error(
    "Expected at least the auth.users trigger and the realtime.messages policy in extras.sql.",
  );
  process.exit(1);
}

console.log("Done. Keep this folder private: it contains user data.");
