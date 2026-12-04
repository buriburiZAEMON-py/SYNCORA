import { describe, expect, it } from "vitest";

import {
  canLeaveGroup,
  canManageInvites,
  canRemoveMember,
  type GroupRole,
} from "@/lib/groups/permissions";
import { createGroupSchema, createInviteSchema } from "@/lib/validation/groups";

const ID = "6f1c2e7a-3b4d-4c5e-8f90-1a2b3c4d5e6f";

describe("canRemoveMember (mirrors the RLS policy)", () => {
  const cases: [GroupRole, GroupRole, boolean][] = [
    ["owner", "admin", true],
    ["owner", "member", true],
    ["owner", "owner", false],
    ["admin", "member", true],
    ["admin", "admin", false],
    ["admin", "owner", false],
    ["member", "member", false],
    ["member", "admin", false],
    ["member", "owner", false],
  ];
  it.each(cases)("%s removing %s -> %s", (actor, target, expected) => {
    expect(canRemoveMember(actor, target, false)).toBe(expected);
  });
  it("never removes yourself (that's leaving)", () => {
    expect(canRemoveMember("owner", "member", true)).toBe(false);
  });
});

describe("leave / invites", () => {
  it("only non-owners can leave", () => {
    expect(canLeaveGroup("owner")).toBe(false);
    expect(canLeaveGroup("admin")).toBe(true);
    expect(canLeaveGroup("member")).toBe(true);
  });
  it("only owner and admins manage invites", () => {
    expect(canManageInvites("owner")).toBe(true);
    expect(canManageInvites("admin")).toBe(true);
    expect(canManageInvites("member")).toBe(false);
  });
});

describe("createGroupSchema", () => {
  it("trims and accepts a normal name", () => {
    expect(createGroupSchema.parse({ name: "  Crew  " })).toEqual({
      name: "Crew",
      description: "",
    });
  });
  it.each(["", "   ", "x".repeat(81)])("rejects name %j", (name) => {
    expect(createGroupSchema.safeParse({ name }).success).toBe(false);
  });
  it("rejects a description over 500 chars", () => {
    expect(createGroupSchema.safeParse({ name: "A", description: "x".repeat(501) }).success).toBe(
      false,
    );
  });
});

describe("createInviteSchema", () => {
  it("accepts offered options and maps empty max uses to null", () => {
    expect(createInviteSchema.parse({ groupId: ID, expiresInHours: "168", maxUses: "" })).toEqual({
      groupId: ID,
      expiresInHours: 168,
      maxUses: null,
    });
    expect(
      createInviteSchema.parse({ groupId: ID, expiresInHours: "24", maxUses: "1" }).maxUses,
    ).toBe(1);
  });
  it.each([
    { groupId: "not-a-uuid", expiresInHours: "24", maxUses: "" },
    { groupId: ID, expiresInHours: "5", maxUses: "" },
    { groupId: ID, expiresInHours: "24", maxUses: "7" },
    { groupId: ID, expiresInHours: "24", maxUses: "-1" },
    { groupId: ID, expiresInHours: "abc", maxUses: "" },
  ])("rejects %j", (input) => {
    expect(createInviteSchema.safeParse(input).success).toBe(false);
  });
});
