import { describe, expect, it } from "vitest";

import { buildStatus } from "@/lib/events/status";
import { assignSchema, nudgeSchema } from "@/lib/validation/events";

const ID = "6f1c2e7a-3b4d-4c5e-8f90-1a2b3c4d5e6f";

describe("buildStatus (5.2 who has finished)", () => {
  const members = [
    { user_id: "a", name: "Asha" },
    { user_id: "b", name: "Ben" },
    { user_id: "c", name: "Cara" },
    { user_id: "d", name: "Dev" },
  ];

  it("counts done members and lists pending (assigned first) before done", () => {
    const s = buildStatus(
      members,
      [
        { user_id: "a", done_at: "2026-12-04T10:00:00Z" },
        { user_id: "c", done_at: "2026-12-04T11:00:00Z" },
      ],
      [{ user_id: "d", note: "Books the cake" }],
    );
    expect(s.doneCount).toBe(2);
    expect(s.total).toBe(4);
    expect(s.rows.map((r) => r.userId)).toEqual(["d", "b", "a", "c"]);
    expect(s.rows[0]).toMatchObject({ assigned: true, note: "Books the cake", done: false });
    expect(s.rows[2]).toMatchObject({ done: true, doneAt: "2026-12-04T10:00:00Z" });
  });

  it("ignores completions from people who are not members", () => {
    const s = buildStatus(members, [{ user_id: "zz", done_at: "2026-12-04T10:00:00Z" }], []);
    expect(s.doneCount).toBe(0);
    expect(s.total).toBe(4);
  });

  it("handles an empty group", () => {
    expect(buildStatus([], [], [])).toEqual({ rows: [], doneCount: 0, total: 0 });
  });
});

describe("nudge and assignment input", () => {
  it("needs real ids", () => {
    expect(nudgeSchema.safeParse({ groupId: ID, eventId: ID, userId: ID }).success).toBe(true);
    expect(nudgeSchema.safeParse({ groupId: ID, eventId: ID, userId: "me" }).success).toBe(false);
  });
  it("trims notes and limits them to 200 characters", () => {
    expect(
      assignSchema.parse({ groupId: ID, eventId: ID, userId: ID, note: "  cake  " }).note,
    ).toBe("cake");
    expect(
      assignSchema.safeParse({ groupId: ID, eventId: ID, userId: ID, note: "x".repeat(201) })
        .success,
    ).toBe(false);
  });
});
