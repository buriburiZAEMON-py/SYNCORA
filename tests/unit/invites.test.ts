import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";

import { inviteState } from "@/lib/invites/status";
import { generateInviteToken, hashInviteToken, inviteTokenSchema } from "@/lib/invites/token";

describe("invite tokens", () => {
  it("generates 43-char base64url tokens that pass the schema", () => {
    const { token, tokenHash } = generateInviteToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(inviteTokenSchema.safeParse(token).success).toBe(true);
    expect(tokenHash).toBe(hashInviteToken(token));
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("never repeats a token", () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => generateInviteToken().token));
    expect(tokens.size).toBe(1000);
  });

  it("hashes deterministically and never stores the token itself", () => {
    expect(hashInviteToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it.each([
    "",
    "short",
    "a".repeat(44),
    `${"a".repeat(42)}!`,
    `${"a".repeat(42)}/`,
    "../../etc/passwd",
  ])("rejects malformed token %j", (t) => {
    expect(inviteTokenSchema.safeParse(t).success).toBe(false);
  });
});

describe("inviteState", () => {
  const now = DateTime.fromISO("2026-12-04T12:00:00Z");
  const base = { revoked: false, expires_at: "2026-12-05T12:00:00Z", uses: 0, max_uses: null };

  it("is active when not revoked, not expired, under the limit", () => {
    expect(inviteState(base, now)).toBe("active");
    expect(inviteState({ ...base, uses: 4, max_uses: 5 }, now)).toBe("active");
  });
  it("is revoked first, whatever else is true", () => {
    expect(inviteState({ ...base, revoked: true, expires_at: "2020-01-01T00:00:00Z" }, now)).toBe(
      "revoked",
    );
  });
  it("is expired at or after expires_at", () => {
    expect(inviteState({ ...base, expires_at: "2026-12-04T12:00:00Z" }, now)).toBe("expired");
  });
  it("is used_up when uses reach max_uses", () => {
    expect(inviteState({ ...base, uses: 1, max_uses: 1 }, now)).toBe("used_up");
  });
});
