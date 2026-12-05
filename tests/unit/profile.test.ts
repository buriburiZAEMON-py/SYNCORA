import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { AVATAR_KEYS, avatarFor, isAvatarKey } from "@/lib/profiles/avatars";
import { profileSchema } from "@/lib/validation/profile";

describe("avatars", () => {
  it("has the same 10 keys as the database check", () => {
    const sql = readFileSync("supabase/migrations/20261214100000_profile_avatars.sql", "utf8");
    const inList = sql.match(/avatar_key in \(([^)]*)\)/)?.[1] ?? "";
    const keys = [...inList.matchAll(/'([a-z]+)'/g)].map((m) => m[1]);
    expect(keys).toEqual([...AVATAR_KEYS]);
    expect(new Set(AVATAR_KEYS).size).toBe(10);
  });

  it("keeps a picked avatar and gives everyone else a stable one", () => {
    expect(avatarFor("user-1", "ghost")).toBe("ghost");
    expect(avatarFor("user-1", "https://evil.example/x.png")).toBe(avatarFor("user-1", null));
    expect(avatarFor("user-1", null)).toBe(avatarFor("user-1", undefined));
    expect(isAvatarKey(avatarFor("00000000-0000-0000-0000-0000000003a0", null))).toBe(true);
    const spread = new Set(Array.from({ length: 40 }, (_, i) => avatarFor(`user-${i}`, null)));
    expect(spread.size).toBeGreaterThan(5);
  });
});

describe("profile form", () => {
  const ok = (displayName: string) => profileSchema.safeParse({ displayName, avatar: "rocket" });

  it("tidies whitespace", () => {
    const r = ok("  Olga \n  K ");
    expect(r.success && r.data.displayName).toBe("Olga K");
  });

  it("needs 1 to 40 characters", () => {
    expect(ok("   ").success).toBe(false);
    expect(ok("a".repeat(40)).success).toBe(true);
    expect(ok("a".repeat(41)).success).toBe(false);
  });

  it("refuses hidden and direction-changing characters", () => {
    expect(ok("Ol\u0000ga").success).toBe(false);
    expect(ok("Ol\u200bga").success).toBe(false);
    expect(ok("Olga\u202ekcah").success).toBe(false);
  });

  it("only takes the built-in avatars", () => {
    expect(profileSchema.safeParse({ displayName: "Olga", avatar: "unicorn" }).success).toBe(false);
    expect(profileSchema.safeParse({ displayName: "Olga", avatar: "phones" }).success).toBe(true);
  });
});
