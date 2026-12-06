import { describe, expect, it } from "vitest";

import {
  canDeleteGroup,
  isLastAdmin,
  leaveKind,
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
  it("members and admins with another admin just leave", () => {
    expect(leaveKind("admin", ["owner", "admin", "admin", "member"])).toBe("leave");
    expect(leaveKind("member", ["owner", "admin", "member"])).toBe("leave");
  });
  it("the only admin picks the next admin while plain members stay", () => {
    expect(leaveKind("admin", ["owner", "admin", "member"])).toBe("pick_admin");
  });
  it("the only admin with just the owner left leaves freely", () => {
    expect(leaveKind("admin", ["owner", "admin"])).toBe("leave");
  });
  it("an owner with other members hands the group over first", () => {
    expect(leaveKind("owner", ["owner", "admin"])).toBe("hand_over");
  });
  it("an owner who is the only member deletes the group by leaving", () => {
    expect(leaveKind("owner", ["owner"])).toBe("leave_and_delete");
  });
  it("the last admin can't be demoted", () => {
    expect(isLastAdmin("admin", ["owner", "admin", "member"])).toBe(true);
    expect(isLastAdmin("admin", ["owner", "admin", "admin"])).toBe(false);
    expect(isLastAdmin("member", ["owner", "admin", "member"])).toBe(false);
  });
  it("only the owner deletes a group", () => {
    expect(canDeleteGroup("owner")).toBe(true);
    expect(canDeleteGroup("admin")).toBe(false);
    expect(canDeleteGroup("member")).toBe(false);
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
