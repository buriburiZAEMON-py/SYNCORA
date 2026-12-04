import { randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Exactly-once delivery under duplicates (Milestone 6.5, rules.md §11).
 *
 * Inngest may run a step more than once (retries, a duplicate run, two runs waking at the
 * same moment). Here 10 connections deliver the SAME reminder at the same instant, acting as
 * the server (service role), exactly like the Inngest function does. Every member must get
 * exactly one notification.
 *
 * Needs the local database: `npm run db:start`, then `npm run test:integration`.
 */

// Default = the local Supabase dev database (standard local-only credentials, not a secret).
const DB_URL =
  process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const admin = new pg.Client({ connectionString: DB_URL });
const groupId = randomUUID();
const eventId = randomUUID();
const ruleId = randomUUID();
const userIds = Array.from({ length: 5 }, () => randomUUID());

beforeAll(async () => {
  await admin.connect();
  for (const id of userIds) {
    await admin.query("insert into auth.users (id, email) values ($1, $2)", [
      id,
      `${id}@test.local`,
    ]);
  }
  await admin.query(
    "insert into public.groups (id, name, owner_id) values ($1, 'Delivery race', $2)",
    [groupId, userIds[0]],
  );
  for (const [i, id] of userIds.entries()) {
    await admin.query(
      "insert into public.memberships (user_id, group_id, role) values ($1, $2, $3)",
      [id, groupId, i === 0 ? "owner" : "member"],
    );
  }
  await admin.query(
    "insert into public.events (id, group_id, title, deadline_at, created_by) values ($1, $2, 'Race', date_trunc('minute', now()) + interval '2 days', $3)",
    [eventId, groupId, userIds[0]],
  );
  await admin.query(
    "insert into public.reminder_rules (id, event_id, offset_minutes) values ($1, $2, 1440)",
    [ruleId, eventId],
  );
});

afterAll(async () => {
  await admin.query("delete from public.groups where id = $1", [groupId]);
  await admin.query("delete from auth.users where id = any($1::uuid[])", [userIds]);
  await admin.end();
});

describe("reminder delivery under duplicate runs", () => {
  it("10 simultaneous deliveries of one reminder -> exactly one notification per member", async () => {
    const {
      rows: [slot],
    } = await admin.query<{ send_at: string }>(
      "select send_at from public.due_reminder_slots($1, 25 * 86400) where rule_id = $2",
      [eventId, ruleId],
    );
    expect(slot).toBeDefined();

    const clients = Array.from({ length: 10 }, () => new pg.Client({ connectionString: DB_URL }));
    await Promise.all(clients.map((c) => c.connect()));
    try {
      await Promise.all(clients.map((c) => c.query("begin; set local role service_role;")));
      const results = await Promise.all(
        clients.map(async (c) => {
          const { rows } = await c.query<{ delivered: number }>(
            "select delivered from public.deliver_reminder_slot($1, $2, $3)",
            [eventId, ruleId, slot?.send_at],
          );
          await c.query("commit");
          return rows[0]?.delivered ?? -1;
        }),
      );

      // One run delivered to all 5 members; the 9 duplicates delivered nothing.
      expect(results.reduce((a, b) => a + b, 0)).toBe(5);
      expect(results.filter((n) => n === 5)).toHaveLength(1);

      const { rows } = await admin.query<{ user_id: string; n: string }>(
        "select user_id, count(*) as n from public.notifications where event_id = $1 group by user_id",
        [eventId],
      );
      expect(rows).toHaveLength(5);
      expect(rows.every((r) => r.n === "1")).toBe(true);
    } finally {
      await Promise.all(clients.map((c) => c.end()));
    }
  });
});
