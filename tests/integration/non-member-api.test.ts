import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * 10.2 checkpoint: one group's data cannot be read by a non-member, tested the way an
 * attacker would try it: through the public Supabase API (PostgREST + Auth), with a real
 * signed-in session for user A and with no session at all. Group B's rows are seeded in
 * every table; A must get none of them back and must not be able to write into B's group.
 *
 * Needs the local API (`npm run db:start` is not enough: run `npx supabase start`).
 * URL and keys come from `supabase status -o env` names (CI) or .env.local (local).
 */

function localEnv(): Record<string, string> {
  if (!existsSync(".env.local")) return {};
  return Object.fromEntries(
    readFileSync(".env.local", "utf8")
      .split(/\r?\n/)
      .filter((l) => l.includes("=") && !l.startsWith("#"))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}
const file = localEnv();
const API_URL = process.env.API_URL ?? file.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321";
const PUBLISHABLE_KEY =
  process.env.PUBLISHABLE_KEY ?? file.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
const SERVICE_KEY = process.env.SERVICE_ROLE_KEY ?? file.SUPABASE_SERVICE_ROLE_KEY ?? "";
const DB_URL =
  process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const db = new pg.Client({ connectionString: DB_URL });
const authAdmin = createClient(API_URL, SERVICE_KEY, { auth: { persistSession: false } });
const ids = { a: "", b: "", group: randomUUID(), event: randomUUID(), update: randomUUID() };
let asA: SupabaseClient;
const asAnon = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false } });
let tables: string[] = [];

async function makeUser(label: string): Promise<string> {
  const email = `${label}-${randomUUID()}@test.local`;
  const { data, error } = await authAdmin.auth.admin.createUser({ email, email_confirm: true });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  return data.user.id;
}

async function signIn(userId: string): Promise<SupabaseClient> {
  const { data: user } = await authAdmin.auth.admin.getUserById(userId);
  const { data, error } = await authAdmin.auth.admin.generateLink({
    type: "magiclink",
    email: user.user?.email ?? "",
  });
  if (error) throw new Error(`generateLink: ${error.message}`);
  const client = createClient(API_URL, PUBLISHABLE_KEY, { auth: { persistSession: false } });
  const verified = await client.auth.verifyOtp({
    token_hash: data.properties.hashed_token,
    type: "magiclink",
  });
  if (verified.error) throw new Error(`verifyOtp: ${verified.error.message}`);
  return client;
}

beforeAll(async () => {
  await db.connect();
  ids.a = await makeUser("outsider");
  ids.b = await makeUser("owner");
  const q = (sql: string, params: unknown[]) => db.query(sql, params);
  await q("insert into public.groups (id, name, owner_id) values ($1, 'Secret group', $2)", [
    ids.group,
    ids.b,
  ]);
  await q("insert into public.memberships (group_id, user_id, role) values ($1, $2, 'owner')", [
    ids.group,
    ids.b,
  ]);
  await q(
    "insert into public.events (id, group_id, title, deadline_at, created_by) values ($1, $2, 'Secret event', now() + interval '2 days', $3)",
    [ids.event, ids.group, ids.b],
  );
  await q("insert into public.reminder_rules (event_id, offset_minutes) values ($1, 60)", [
    ids.event,
  ]);
  await q("insert into public.completions (event_id, user_id) values ($1, $2)", [ids.event, ids.b]);
  await q(
    "insert into public.event_updates (id, event_id, group_id, author_id, body) values ($1, $2, $3, $4, 'Secret update')",
    [ids.update, ids.event, ids.group, ids.b],
  );
  await q(
    "insert into public.invites (group_id, token_hash, created_by, expires_at) values ($1, encode(gen_random_bytes(32), 'hex'), $2, now() + interval '1 day')",
    [ids.group, ids.b],
  );
  await q(
    "insert into public.notifications (user_id, kind, event_id, title) values ($1, 'reminder', $2, 'Secret reminder')",
    [ids.b, ids.event],
  );
  const { rows } = await db.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'public' order by 1",
  );
  tables = rows.map((r) => r.tablename);
  asA = await signIn(ids.a);
});

afterAll(async () => {
  await db.query("delete from public.groups where id = $1", [ids.group]);
  for (const id of [ids.a, ids.b]) if (id) await authAdmin.auth.admin.deleteUser(id);
  await db.end();
});

/** Rows of B's world a client can see in one table (an API error counts as none). */
async function visibleSecretRows(client: SupabaseClient, table: string): Promise<number> {
  const { data, error } = await client.from(table).select("*");
  if (error || !data) return 0;
  const secret = new Set([ids.b, ids.group, ids.event, ids.update]);
  return data.filter((row) => Object.values(row as object).some((v) => secret.has(v as string)))
    .length;
}

describe("a non-member reading another group's data through the API (10.2)", () => {
  it("the test covers every public table", () => {
    expect(tables.length).toBeGreaterThanOrEqual(22);
  });

  it("a signed-in outsider sees none of group B's rows in any table", async () => {
    const leaks: string[] = [];
    for (const t of tables) if ((await visibleSecretRows(asA, t)) > 0) leaks.push(t);
    expect(leaks).toEqual([]);
  });

  it("a signed-out visitor sees none of them either", async () => {
    const leaks: string[] = [];
    for (const t of tables) if ((await visibleSecretRows(asAnon, t)) > 0) leaks.push(t);
    expect(leaks).toEqual([]);
  });

  it("asking for B's rows by id returns nothing", async () => {
    const { data: group } = await asA.from("groups").select("*").eq("id", ids.group);
    const { data: event } = await asA.from("events").select("*").eq("id", ids.event);
    expect(group ?? []).toHaveLength(0);
    expect(event ?? []).toHaveLength(0);
  });

  it("the outsider cannot add themselves to group B or mark B's event done", async () => {
    const join = await asA
      .from("memberships")
      .insert({ group_id: ids.group, user_id: ids.a, role: "owner" });
    const done = await asA.from("completions").insert({ event_id: ids.event, user_id: ids.a });
    expect(join.error).not.toBeNull();
    expect(done.error).not.toBeNull();
    const { rows } = await db.query(
      "select count(*)::int as n from public.memberships where group_id = $1",
      [ids.group],
    );
    expect(rows[0].n).toBe(1);
  });

  it("server-only functions are refused through the API", async () => {
    const purge = await asA.rpc("purge_ended_events");
    const slots = await asA.rpc("due_reminder_slots", {
      p_event_id: ids.event,
      p_horizon_seconds: 3600,
    });
    expect(purge.error).not.toBeNull();
    expect(slots.error).not.toBeNull();
  });
});
