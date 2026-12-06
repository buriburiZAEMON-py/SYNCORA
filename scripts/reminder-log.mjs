// 10.3 Show the reminder log (rules.md §17): every step of every reminder, newest first.
//
//   npm run reminders:log                 last 50 lines
//   npm run reminders:log -- --failed     only failed reminders (last 30 days)
//   npm run reminders:log -- --event <id> one event's reminders
//   npm run reminders:log -- --limit 200
//
// Reads NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY from the environment or
// .env.local (the log is readable by the service role only). Ids, times and counts only.
import { readFileSync } from "node:fs";

import { createClient } from "@supabase/supabase-js";

function fromEnvFile(name) {
  try {
    const line = readFileSync(".env.local", "utf8")
      .split(/\r?\n/)
      .find((l) => l.startsWith(`${name}=`));
    return line?.slice(name.length + 1).trim() || undefined;
  } catch {
    return undefined;
  }
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? fromEnvFile("NEXT_PUBLIC_SUPABASE_URL");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? fromEnvFile("SUPABASE_SERVICE_ROLE_KEY");
if (!url || !key) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or run from the repo).",
  );
  process.exit(1);
}

const args = process.argv.slice(2);
const arg = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const failedOnly = args.includes("--failed");
const eventId = arg("--event");
const limit = Math.min(Math.max(Number(arg("--limit") ?? 50) || 50, 1), 1000);

const supabase = createClient(url, key, { auth: { persistSession: false } });
let query = supabase
  .from("reminder_log")
  .select("logged_at, stage, attempt, sent, skipped, detail, event_id, rule_id, send_at")
  .order("logged_at", { ascending: false })
  .limit(limit);
if (failedOnly) query = query.eq("stage", "failed");
if (eventId) query = query.eq("event_id", eventId);

const { data, error } = await query;
if (error) {
  console.error(`Could not read reminder_log (${error.code ?? "error"}).`);
  process.exit(1);
}
if (data.length === 0) {
  console.log(failedOnly ? "No failed reminders. " : "The reminder log is empty.");
  process.exit(0);
}

const short = (id) => (id ? id.slice(0, 8) : "-");
const time = (t) => new Date(t).toISOString().replace("T", " ").slice(0, 19);
console.table(
  data.map((r) => ({
    logged: time(r.logged_at),
    stage: r.stage,
    try: r.attempt,
    sent: r.sent,
    skipped: r.skipped,
    detail: r.detail ?? "",
    event: short(r.event_id),
    rule: short(r.rule_id),
    "send at": time(r.send_at),
  })),
);
const failed = data.filter((r) => r.stage === "failed").length;
console.log(`${data.length} line(s), ${failed} failed. Times are UTC.`);
