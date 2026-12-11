#!/usr/bin/env node
// Restore a backup made by scripts/db-backup.mjs into an EMPTY database (10.5),
// then check that every table has as many rows as the backup holds.
//
//   RESTORE_DB_URL=postgresql://... npm run db:restore -- backups/<time> --yes
//
// Target: a brand-new Supabase project (Session pooler URL) or a throwaway
// local stack. It refuses the local development database (port 54322) and any
// database that already has tables in public.
//
// psql: used from PATH when installed; otherwise it runs inside the Supabase
// Postgres Docker image (localhost is then reached as host.docker.internal).

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

// A new Supabase database gives anon, authenticated and service_role ALL on
// every new table/function in public by default. A dump only re-adds the GRANTs
// the source has, it never revokes these defaults, so a plain restore would
// silently WIDEN access (e.g. anon could read app tables). Start from
// owner-only defaults; schema.sql then applies the exact grants and, at its
// end, the source's own default privileges.
const RESET_DEFAULT_PRIVILEGES = ["TABLES", "SEQUENCES", "FUNCTIONS"]
  .map(
    (kind) =>
      `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON ${kind} FROM anon, authenticated, service_role`,
  )
  .join("; ");

const FILES = [
  "roles.sql",
  "schema.sql",
  "data.sql",
  "history-schema.sql",
  "history-data.sql",
  "extras.sql",
];
const PSQL_IMAGE = process.env.RESTORE_PSQL_IMAGE ?? "public.ecr.aws/supabase/postgres:17.12.0.006";

function fail(message) {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const dirArg = args.find((a) => !a.startsWith("--"));
if (!dirArg) fail("Usage: npm run db:restore -- <backup folder> --yes");
const dir = resolve(dirArg);
for (const file of FILES) {
  if (!existsSync(join(dir, file))) fail(`${file} is missing in ${dir}`);
}

const rawUrl = process.env.RESTORE_DB_URL;
if (!rawUrl) fail("RESTORE_DB_URL is not set (the database to restore INTO).");
let url;
try {
  url = new URL(rawUrl);
} catch {
  fail("RESTORE_DB_URL is not a valid postgresql:// URL.");
}
const isLocalHost = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(url.hostname);
if (isLocalHost && (url.port === "54322" || url.port === "")) {
  fail(
    "Refusing: that is the local development database. Restore into a throwaway stack or a new project.",
  );
}
if (!args.includes("--yes")) fail("Add --yes to confirm the target is a new, empty database.");

const useLocalPsql = spawnSync("psql", ["--version"], { stdio: "ignore" }).status === 0;

/** Runs psql with the given arguments. Errors never echo the URL. */
function psql(psqlArgs, { capture = false, quiet = false } = {}) {
  let command;
  let commandArgs;
  const env = { ...process.env };
  if (useLocalPsql) {
    command = "psql";
    commandArgs = ["-d", rawUrl, ...psqlArgs];
  } else {
    const dockerUrl = new URL(rawUrl);
    if (isLocalHost) dockerUrl.hostname = "host.docker.internal";
    env.RESTORE_DB_URL = dockerUrl.toString();
    command = "docker";
    commandArgs = [
      "run",
      "--rm",
      "-i",
      "-e",
      "RESTORE_DB_URL",
      "-v",
      `${dir}:/backup:ro`,
      "-w",
      "/backup",
      "--entrypoint",
      "sh",
      PSQL_IMAGE,
      "-c",
      'exec psql -d "$RESTORE_DB_URL" "$@"',
      "psql",
      ...psqlArgs,
    ];
  }
  if (useLocalPsql) commandArgs = commandArgs.map((a) => (FILES.includes(a) ? join(dir, a) : a));
  const result = spawnSync(command, commandArgs, {
    env,
    encoding: "utf8",
    stdio: ["ignore", capture ? "pipe" : quiet ? "ignore" : "inherit", "pipe"],
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    fail(
      `psql failed:\n${(result.stderr ?? "").replace(/postgres(ql)?:\/\/\S+/g, "[db-url]").trim()}`,
    );
  }
  return result.stdout ?? "";
}

function query(sql) {
  return psql(["-X", "-A", "-t", "-F", "|", "-c", sql], { capture: true })
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
}

// 1. The target must be empty.
const [publicTables] = query(
  "select count(*) from information_schema.tables where table_schema = 'public'",
);
if (Number(publicTables) > 0)
  fail(`Refusing: the target already has ${publicTables} table(s) in public.`);

// 2. Restore everything in one transaction: all or nothing.
console.log("Restoring roles, schema, data and migration history (one transaction)...");
psql(
  [
    "-X",
    "-q",
    "-v",
    "ON_ERROR_STOP=1",
    "--single-transaction",
    "-f",
    "roles.sql",
    "-c",
    RESET_DEFAULT_PRIVILEGES,
    "-f",
    "schema.sql",
    "-c",
    "SET session_replication_role = replica",
    "-f",
    "data.sql",
    "-f",
    "history-schema.sql",
    "-f",
    "history-data.sql",
    "-c",
    "SET session_replication_role = origin",
    "-f",
    "extras.sql",
  ],
  { quiet: true },
);

// 3. Compare row counts with what the backup files hold.
/** Rows per table from the COPY blocks of a --use-copy dump (one line per row). */
function copyCounts(file) {
  const counts = new Map();
  let table = null;
  for (const line of readFileSync(join(dir, file), "utf8").split("\n")) {
    if (table) {
      if (line === "\\.") table = null;
      else counts.set(table, (counts.get(table) ?? 0) + 1);
      continue;
    }
    const match = /^COPY ("?[\w]+"?\."?[\w]+"?) .*FROM stdin;$/.exec(line);
    if (match) {
      table = match[1].replaceAll('"', "");
      counts.set(table, 0);
    }
  }
  return counts;
}

const expected = new Map([...copyCounts("data.sql"), ...copyCounts("history-data.sql")]);
if (expected.size === 0) fail("No tables found in data.sql: is it a --use-copy dump?");
const tables = [...expected.keys()].sort();
const countSql = tables
  .map((t) => {
    const [schema, name] = t.split(".");
    return `select '${t}', count(*) from "${schema}"."${name}"`;
  })
  .join(" union all ");
const actual = new Map(
  query(countSql).map((row) => {
    const [t, n] = row.split("|");
    return [t, Number(n)];
  }),
);

let mismatches = 0;
for (const t of tables) {
  const want = expected.get(t);
  const got = actual.get(t);
  if (want !== got) {
    mismatches += 1;
    console.error(`  MISMATCH ${t}: backup ${want}, restored ${got}`);
  }
}

// 4. Who may use what: grantees in the target must be exactly those schema.sql grants.
function expectedGrantees() {
  const map = new Map();
  const add = (key, role) => {
    if (!map.has(key)) map.set(key, new Set(["postgres"]));
    if (role) map.get(key).add(role);
  };
  const revokedFromPublic = new Set();
  for (const line of readFileSync(join(dir, "schema.sql"), "utf8").split("\n")) {
    const g = /^GRANT .* ON (TABLE|SEQUENCE|FUNCTION) "public"\."(\w+)".* TO "?(\w+)"?;$/.exec(
      line,
    );
    if (g) add(`${g[1].toLowerCase()} ${g[2]}`, g[3]);
    const rv = /^REVOKE ALL ON FUNCTION "public"\."(\w+)".* FROM PUBLIC;$/.exec(line);
    if (rv) revokedFromPublic.add(rv[1]);
    const c = /^CREATE (?:OR REPLACE )?FUNCTION "public"\."(\w+)"/.exec(line);
    if (c) add(`function ${c[1]}`);
  }
  // Functions keep EXECUTE for PUBLIC unless the dump revokes it.
  for (const [key, roles] of map) {
    const [kind, name] = key.split(" ");
    if (kind === "function" && !revokedFromPublic.has(name)) roles.add("PUBLIC");
  }
  return map;
}
const grantRows = query(`
  with objs as (
    select 'table' as kind, c.relname as name, coalesce(c.relacl, acldefault('r', c.relowner)) as acl
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'v', 'p')
    union all
    select 'table', c.relname, a.attacl
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and a.attacl is not null
    union all
    select 'sequence', c.relname, coalesce(c.relacl, acldefault('s', c.relowner))
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind = 'S'
    union all
    select 'function', p.proname, coalesce(p.proacl, acldefault('f', p.proowner))
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind in ('f', 'p')
  )
  select distinct kind || ' ' || name || '|' ||
         case when x.grantee = 0 then 'PUBLIC' else x.grantee::regrole::text end
    from objs, aclexplode(acl) x`);
const actualGrantees = new Map();
for (const row of grantRows) {
  const [key, role] = row.split("|");
  if (!actualGrantees.has(key)) actualGrantees.set(key, new Set());
  actualGrantees.get(key).add(role);
}
const wantedGrantees = expectedGrantees();
let grantProblems = 0;
for (const [key, roles] of actualGrantees) {
  const want = wantedGrantees.get(key) ?? new Set(["postgres"]);
  const extra = [...roles].filter((r) => !want.has(r));
  const missing = [...want].filter((r) => !roles.has(r));
  if (extra.length || missing.length) {
    grantProblems += 1;
    console.error(
      `  GRANTS ${key}: ${extra.length ? "extra " + extra.join(",") : ""} ${missing.length ? "missing " + missing.join(",") : ""}`,
    );
  }
}
mismatches += grantProblems;

// 5. Our trigger on auth.users and policy on realtime.messages (extras.sql).
const extraObjects = [
  ...readFileSync(join(dir, "extras.sql"), "utf8").matchAll(
    /^CREATE (?:OR REPLACE )?(TRIGGER|POLICY) "([^"]+)".*? ON "(\w+)"\."(\w+)"/gm,
  ),
].map((m) => ({ kind: m[1], name: m[2], table: `${m[3]}.${m[4]}` }));
for (const extra of extraObjects) {
  const name = extra.name.replaceAll("'", "''");
  const sql =
    extra.kind === "TRIGGER"
      ? `select count(*) from pg_trigger where tgname = '${name}' and tgrelid = '${extra.table}'::regclass`
      : `select count(*) from pg_policies where policyname = '${name}' and schemaname || '.' || tablename = '${extra.table}'`;
  if (query(sql)[0] !== "1") {
    console.error(`  MISSING ${extra.kind.toLowerCase()} "${extra.name}" on ${extra.table}`);
    mismatches += 1;
  }
}

// 6. Database objects that RLS and the app depend on.
const [objects] = query(`
  select (select count(*) from pg_policies where schemaname = 'public') || '|' ||
         (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public') || '|' ||
         (select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
            join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal) || '|' ||
         (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity) || '|' ||
         (select count(*) from supabase_migrations.schema_migrations)`);
const [policies, functions, triggers, withoutRls, migrations] = (objects ?? "").split("|");

const rows = tables.reduce((sum, t) => sum + (actual.get(t) ?? 0), 0);
console.log(
  `Tables checked: ${tables.length}, rows restored: ${rows}, objects with wrong grants: ${grantProblems}`,
);
console.log(`extras: ${extraObjects.length} (auth/realtime trigger + policy)`);
console.log(
  `public: ${policies} policies, ${functions} functions, ${triggers} triggers; migrations recorded: ${migrations}`,
);
if (Number(withoutRls) > 0) {
  console.error(`  ${withoutRls} public table(s) have RLS turned OFF after the restore.`);
  mismatches += 1;
}
if (mismatches > 0) fail("Restore check FAILED.");
console.log("Restore check passed.");
