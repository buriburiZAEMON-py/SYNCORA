import { randomBytes, randomUUID } from "node:crypto";

import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Simultaneous joins must never exceed an invite's max_uses (rules.md §16, Milestone 3.4).
 *
 * Opens one real Postgres connection per user and fires every join at the same moment.
 * Each connection acts as a signed-in user exactly like the Supabase API does (role
 * `authenticated` + JWT claims), so RLS and the join function run for real.
 *
 * Needs the local database: `npm run db:start`, then `npm run test:integration`.
 */

// Default = the local Supabase dev database (standard local-only credentials, not a secret).
const DB_URL =
  process.env.SUPABASE_DB_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const admin = new pg.Client({ connectionString: DB_URL });
const createdUserIds: string[] = [];
const createdGroupIds: string[] = [];

async function createUser(): Promise<string> {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test.local`]);
  createdUserIds.push(id);
  return id;
}

async function createGroupWithInvite(
  maxUses: number,
): Promise<{ groupId: string; tokenHash: string }> {
  const ownerId = await createUser();
  const groupId = randomUUID();
  const tokenHash = randomBytes(32).toString("hex");
  await admin.query("insert into public.groups (id, name, owner_id) values ($1, 'Race test', $2)", [
    groupId,
    ownerId,
  ]);
  await admin.query(
    "insert into public.memberships (user_id, group_id, role) values ($1, $2, 'owner')",
    [ownerId, groupId],
  );
  await admin.query(
    "insert into public.invites (group_id, token_hash, created_by, expires_at, max_uses) values ($1, $2, $3, now() + interval '1 day', $4)",
    [groupId, tokenHash, ownerId, maxUses],
  );
  createdGroupIds.push(groupId);
  return { groupId, tokenHash };
}

/** Every user tries to join at the same instant, each on their own connection. */
async function raceJoin(tokenHash: string, userCount: number): Promise<string[]> {
  const userIds = await Promise.all(Array.from({ length: userCount }, () => createUser()));
  const clients = userIds.map(() => new pg.Client({ connectionString: DB_URL }));
  await Promise.all(clients.map((c) => c.connect()));
  try {
    // Prepare every connection first, so the joins themselves start together.
    await Promise.all(
      clients.map(async (c, i) => {
        await c.query("begin");
        await c.query("set local role authenticated");
        await c.query("select set_config('request.jwt.claims', $1, true)", [
          JSON.stringify({ sub: userIds[i], role: "authenticated" }),
        ]);
      }),
    );
    const results = await Promise.all(
      clients.map(async (c) => {
        const res = await c.query<{ status: string }>(
          "select status from public.join_group_with_invite($1)",
          [tokenHash],
        );
        await c.query("commit");
        return res.rows[0]?.status ?? "no_result";
      }),
    );
    return results;
  } finally {
    await Promise.all(clients.map((c) => c.end()));
  }
}

async function countUses(tokenHash: string): Promise<number> {
  const res = await admin.query<{ uses: number }>(
    "select uses from public.invites where token_hash = $1",
    [tokenHash],
  );
  return res.rows[0]?.uses ?? -1;
}

async function countMembers(groupId: string): Promise<number> {
  const res = await admin.query<{ n: number }>(
    "select count(*)::int as n from public.memberships where group_id = $1",
    [groupId],
  );
  return res.rows[0]?.n ?? -1;
}

beforeAll(async () => {
  await admin.connect();
});

afterAll(async () => {
  // Groups first (owners can't be deleted while they own a group), then users (cascades).
  if (createdGroupIds.length)
    await admin.query("delete from public.groups where id = any($1)", [createdGroupIds]);
  if (createdUserIds.length)
    await admin.query("delete from auth.users where id = any($1)", [createdUserIds]);
  await admin.end();
});

describe("simultaneous joins through one invite", () => {
  it("a single-use link lets exactly one of 20 simultaneous users in", async () => {
    const { groupId, tokenHash } = await createGroupWithInvite(1);
    const results = await raceJoin(tokenHash, 20);

    expect(results.filter((s) => s === "joined")).toHaveLength(1);
    expect(results.filter((s) => s === "used_up")).toHaveLength(19);
    expect(await countUses(tokenHash)).toBe(1);
    expect(await countMembers(groupId)).toBe(2); // owner + the one winner
  });

  it("a 5-use link lets exactly five of 20 simultaneous users in", async () => {
    const { groupId, tokenHash } = await createGroupWithInvite(5);
    const results = await raceJoin(tokenHash, 20);

    expect(results.filter((s) => s === "joined")).toHaveLength(5);
    expect(results.filter((s) => s === "used_up")).toHaveLength(15);
    expect(await countUses(tokenHash)).toBe(5);
    expect(await countMembers(groupId)).toBe(6);
  });
});
