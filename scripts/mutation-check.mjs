#!/usr/bin/env node
// 10.1 / rules 16 "a test must be able to fail": break the risky logic on purpose, one
// change at a time, and prove the test suites notice. Every change is undone afterwards,
// even when a step fails. Runs against the LOCAL Supabase stack (Docker) and the source tree.
//
//   npm run test:mutations            all mutations
//   npm run test:mutations -- join    only mutations whose name contains "join"
//
// Database mutations replace text inside a function (CREATE OR REPLACE with the original
// definition read back from Postgres, restored afterwards) or run a break/restore SQL pair.
// Source mutations edit one line of a file and write the original back.
// Never touches table data: only function bodies, one policy and one check constraint.

import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const CONTAINER = process.env.SUPABASE_DB_CONTAINER ?? "supabase_db_SYNCORA";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const npm = process.platform === "win32" ? "npm.cmd" : "npm";

const SUITES = {
  db: [npx, ["supabase", "test", "db"]],
  unit: [npm, ["test", "--silent"]],
  integration: [npm, ["run", "test:integration", "--silent"]],
};

const MUTATIONS = [
  // ---- Timezone conversion (src/lib/time) -------------------------------------------------
  {
    name: "time: accept a wall-clock time that doesn't exist (DST gap)",
    area: "timezone",
    suite: "unit",
    file: "src/lib/time/deadline.ts",
    from: 'if (dt.toFormat(LOCAL_INPUT_FORMAT) !== local) return { ok: false, reason: "nonexistent" };',
    to: "",
  },
  {
    name: "time: countdown rounds instead of flooring",
    area: "timezone",
    suite: "unit",
    file: "src/lib/time/deadline.ts",
    from: '    return `Ended ${deadline.toRelative({ base: now, locale: "en" }) ?? ""}`.trim();\n  }\n  const totalSeconds = Math.floor(ms / 1000);',
    to: '    return `Ended ${deadline.toRelative({ base: now, locale: "en" }) ?? ""}`.trim();\n  }\n  const totalSeconds = Math.round(ms / 1000);',
  },
  {
    name: "time: 'tomorrow 9 AM' snooze ignores the user's time zone",
    area: "timezone",
    suite: "unit",
    file: "src/lib/reminders/snooze.ts",
    from: "  return now\n    .setZone(zone)\n",
    to: "  return now\n",
  },
  // ---- Invite joining --------------------------------------------------------------------
  {
    name: "join: expired and used-up links still let people in",
    area: "invites",
    suite: "db",
    fn: "public.join_group_with_invite(text)",
    from: "if v_status <> 'valid' then",
    to: "if v_status not in ('valid', 'expired', 'used_up') then",
  },
  {
    name: "join: no row lock and no max-uses constraint (simultaneous joins)",
    area: "invites",
    suite: "integration",
    fn: "public.join_group_with_invite(text)",
    from: "where i.token_hash = p_token_hash for update;",
    to: "where i.token_hash = p_token_hash;",
    sql: "alter table public.invites drop constraint invites_check;",
    restore:
      "alter table public.invites add constraint invites_check check (max_uses is null or uses <= max_uses);",
  },
  // ---- Reminder scheduling and skipping --------------------------------------------------
  {
    name: "reminders: planner also schedules slots in the past",
    area: "reminders",
    suite: "db",
    fn: "public.due_reminder_slots(uuid, integer)",
    from: "where e.deadline_at - make_interval(mins => r.offset_minutes) > now()",
    to: "where e.deadline_at - make_interval(mins => r.offset_minutes) > now() - interval '7 days'",
  },
  {
    name: "reminders: people who are done still get reminded",
    area: "reminders",
    suite: "db",
    fn: "public.deliver_reminder_slot(uuid, uuid, timestamp with time zone)",
    from: "and exists (select 1 from public.completions c where c.event_id = p_event_id and c.user_id = rm.user_id)",
    to: "and false and exists (select 1 from public.completions c where c.event_id = p_event_id and c.user_id = rm.user_id)",
  },
  // ---- Exactly-once sending --------------------------------------------------------------
  {
    name: "exactly-once: an already-sent reminder is claimed and sent again",
    area: "exactly-once",
    suite: "db",
    fn: "public.deliver_reminder_slot(uuid, uuid, timestamp with time zone)",
    edits: [
      [
        "and rm.status in ('pending', 'failed')\n    returning rm.id, rm.user_id",
        "and rm.status in ('pending', 'failed', 'sent')\n    returning rm.id, rm.user_id",
      ],
      ["on conflict (reminder_id) do nothing", ""],
    ],
    sql: "alter table public.notifications drop constraint notifications_reminder_id_key;",
    restore:
      "alter table public.notifications add constraint notifications_reminder_id_key unique (reminder_id);",
  },
  // ---- Permission checks -----------------------------------------------------------------
  {
    name: "permissions: any member can change roles",
    area: "permissions",
    suite: "db",
    fn: "public.set_member_role(uuid, uuid, membership_role)",
    from: "where m.group_id = p_group_id and m.user_id = v_uid and m.role = 'owner'",
    to: "where m.group_id = p_group_id and m.user_id = v_uid",
  },
  {
    name: "permissions: RLS lets anyone read every event",
    area: "permissions",
    suite: "db",
    sql: 'alter policy "events: members read" on public.events using (true);',
    restore:
      'alter policy "events: members read" on public.events using (public.is_group_member(group_id));',
  },
  {
    name: "permissions: event updates readable by anyone (through the public API)",
    area: "permissions",
    suite: "integration",
    sql: 'alter policy "event_updates: members read while open" on public.event_updates using (true);',
    restore:
      'alter policy "event_updates: members read while open" on public.event_updates using (public.is_group_member(group_id) and public.event_is_open(event_id));',
  },
  // ---- 10.2 hardening ----------------------------------------------------------------------
  {
    name: "hardening: event writes and done toggles are no longer rate limited",
    area: "rate limits",
    suite: "db",
    fn: "public.limit_client_writes()",
    from: "and not public.rate_limit_check(",
    to: "and false and not public.rate_limit_check(",
  },
  {
    name: "hardening: the page policy lets inline scripts run without a nonce",
    area: "headers",
    suite: "unit",
    file: "src/lib/http/csp.ts",
    from: "      `'nonce-${nonce}'`,\n",
    to: "      \"'unsafe-inline'\",\n",
  },
  {
    name: "permissions: the app lets admins remove other admins",
    area: "permissions",
    suite: "unit",
    file: "src/lib/groups/permissions.ts",
    from: 'if (actorRole === "admin") return targetRole === "member";',
    to: 'if (actorRole === "admin") return targetRole !== "owner";',
  },
  {
    name: "permissions: a group of 2+ can be left without an admin",
    area: "permissions",
    suite: "db",
    fn: "public.ensure_group_admin(uuid)",
    from: "if exists (select 1 from public.memberships m\n              where m.group_id = p_group_id and m.role = 'admin') then",
    to: "if true then",
  },
  {
    name: "monitoring: a reminder that failed early leaves no trace in the log",
    area: "reminder log",
    suite: "db",
    fn: "public.fail_reminder_slot_logged(uuid, uuid, timestamp with time zone, integer, text)",
    from: "perform public.write_reminder_log('failed'",
    to: "perform 1 where false and public.write_reminder_log('failed'",
  },
  {
    name: "privacy: a deleted account's name and e-mail stay in the login log",
    area: "account deletion",
    suite: "db",
    fn: "public.delete_my_account(text)",
    from: "delete from auth.audit_log_entries a\n     where ",
    to: "perform 1 from auth.audit_log_entries a\n     where ",
  },
  {
    name: "monitoring: the public error-report relay has no spam limit",
    area: "rate limiting",
    suite: "db",
    fn: "public.allow_monitoring_report(text)",
    from: "'monitoring_sender:' || p_client_key, 5, 86400)",
    to: "'monitoring_sender:' || p_client_key, 5000, 86400)",
  },
  {
    name: "monitoring: no total cap on error reports from everyone together",
    area: "rate limiting",
    suite: "db",
    fn: "public.allow_monitoring_report(text)",
    from: "'monitoring_all', 100, 3600)",
    to: "'monitoring_all', 100000, 3600)",
  },
  {
    name: "monitoring: e-mail addresses are sent to Sentry",
    area: "monitoring",
    suite: "unit",
    file: "src/lib/monitoring/scrub.ts",
    from: '.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, "[email]")',
    to: '.replace(/(?!)/g, "[email]")',
  },
];

function psql(sql) {
  execFileSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"],
    {
      input: sql,
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
}
function functionDef(signature) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-qAt"],
    { input: `select pg_get_functiondef('${signature}'::regprocedure);`, encoding: "utf8" },
  ).replace(/\n$/, "");
}
function replaceOnce(text, from, to, where) {
  const parts = text.split(from);
  if (parts.length !== 2)
    throw new Error(`${where}: expected the text exactly once, found ${parts.length - 1}`);
  return parts.join(to);
}
function runSuite(suite) {
  const [cmd, args] = SUITES[suite];
  const r = spawnSync(cmd, args, { encoding: "utf8", shell: process.platform === "win32" });
  return r.status === 0;
}

const filter = process.argv[2];
const selected = MUTATIONS.filter((m) => !filter || m.name.includes(filter));
const results = [];

for (const m of selected) {
  let undo;
  try {
    if ("file" in m) {
      const original = readFileSync(m.file, "utf8");
      writeFileSync(m.file, replaceOnce(original, m.from, m.to, m.file));
      undo = () => writeFileSync(m.file, original);
    } else {
      // Optional extra SQL first (e.g. drop a safety constraint), then the function edit.
      const steps = [];
      undo = () => steps.reverse().forEach((step) => step());
      if (m.sql) {
        psql(m.sql);
        steps.push(() => psql(m.restore));
      }
      if (m.fn) {
        const original = functionDef(m.fn);
        const edits = m.edits ?? [[m.from, m.to]];
        const broken = edits.reduce((d, [from, to]) => replaceOnce(d, from, to, m.fn), original);
        psql(broken + ";");
        steps.push(() => psql(original + ";"));
      }
    }
    const passed = runSuite(m.suite);
    results.push({ ...m, caught: !passed });
    console.log(`${passed ? "SURVIVED" : "caught  "}  [${m.suite}] ${m.name}`);
  } catch (error) {
    results.push({ ...m, caught: false, error: String(error.message ?? error).split("\n")[0] });
    console.log(`ERROR     [${m.suite}] ${m.name}: ${results.at(-1).error}`);
  } finally {
    if (undo) undo();
  }
}

// The originals are back: the suites must be green again.
const clean = [...new Set(selected.map((m) => m.suite))].every(runSuite);
console.log(`\nrestored and green again: ${clean ? "yes" : "NO"}`);
const caught = results.filter((r) => r.caught).length;
console.log(`${caught}/${results.length} deliberate breakages were caught by the tests`);
process.exit(caught === results.length && clean ? 0 : 1);
