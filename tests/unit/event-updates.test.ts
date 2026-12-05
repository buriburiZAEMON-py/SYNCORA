import { describe, expect, it } from "vitest";

import { buildPushMessage } from "@/lib/notify/payload";
import { canDeleteMessage, canPostUpdate } from "@/lib/updates/permissions";
import {
  linkify,
  REACTIONS,
  reactReplySchema,
  reactSchema,
  replyBodySchema,
  updateBodySchema,
} from "@/lib/updates/text";

const G = "11111111-2222-4333-8444-555555555555";
const E = "66666666-7777-4888-8999-aaaaaaaaaaaa";
const U = "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff";

describe("9A linkify (text and links only)", () => {
  it("turns http(s) links into links and keeps the rest as text", () => {
    expect(linkify("Register at https://example.org/reg?x=1 today")).toEqual([
      { type: "text", value: "Register at " },
      { type: "link", value: "https://example.org/reg?x=1", href: "https://example.org/reg?x=1" },
      { type: "text", value: " today" },
    ]);
  });
  it("leaves trailing punctuation out of the link", () => {
    expect(linkify("See (https://example.org/a).")).toEqual([
      { type: "text", value: "See (" },
      { type: "link", value: "https://example.org/a", href: "https://example.org/a" },
      { type: "text", value: ")." },
    ]);
  });
  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://example.org/file",
    "<a href='https://evil.example'>x</a>",
    "www.example.org",
  ])("never makes anything but http(s) clickable: %s", (text) => {
    const links = linkify(text).filter((p) => p.type === "link");
    for (const l of links) expect(l.type === "link" && /^https?:\/\//.test(l.href)).toBe(true);
    expect(
      linkify(text)
        .map((p) => p.value)
        .join(""),
    ).toBe(text);
  });
  it("keeps HTML as plain text (React escapes it)", () => {
    expect(linkify("<b>hi</b>")).toEqual([{ type: "text", value: "<b>hi</b>" }]);
  });
  it("handles several links", () => {
    expect(
      linkify("http://a.example and https://b.example").filter((p) => p.type === "link"),
    ).toHaveLength(2);
  });
});

describe("9A limits", () => {
  it("updates: trimmed, 1 to 500 characters, line breaks kept", () => {
    expect(updateBodySchema.parse("  Line 1\nLine 2  ")).toBe("Line 1\nLine 2");
    expect(updateBodySchema.safeParse("   ").success).toBe(false);
    expect(updateBodySchema.safeParse("x".repeat(500)).success).toBe(true);
    expect(updateBodySchema.safeParse("x".repeat(501)).success).toBe(false);
  });
  it("replies: one line, 1 to 100 characters", () => {
    expect(replyBodySchema.parse(" see\n\n you ")).toBe("see you");
    expect(replyBodySchema.safeParse("x".repeat(100)).success).toBe(true);
    expect(replyBodySchema.safeParse("x".repeat(101)).success).toBe(false);
    expect(replyBodySchema.safeParse(" \n ").success).toBe(false);
  });
});

describe("9A reactions", () => {
  it("has exactly the six agreed emoji", () => {
    expect(REACTIONS.map((r) => r.emoji)).toEqual(["👍", "❤️", "😂", "😮", "🙏", "✅"]);
  });
  it("accepts a known key, or empty to remove; nothing else", () => {
    expect(
      reactSchema.parse({ groupId: G, eventId: E, updateId: U, reaction: "like" }).reaction,
    ).toBe("like");
    expect(
      reactSchema.parse({ groupId: G, eventId: E, updateId: U, reaction: "" }).reaction,
    ).toBeNull();
    expect(
      reactSchema.safeParse({ groupId: G, eventId: E, updateId: U, reaction: "🔥" }).success,
    ).toBe(false);
  });
});

describe("9A reactions on replies", () => {
  it("same six, or empty to remove", () => {
    const base = { groupId: G, eventId: E, replyId: U };
    expect(reactReplySchema.parse({ ...base, reaction: "pray" }).reaction).toBe("pray");
    expect(reactReplySchema.parse({ ...base, reaction: "" }).reaction).toBeNull();
    expect(reactReplySchema.safeParse({ ...base, reaction: "heart" }).success).toBe(false);
    expect(reactReplySchema.safeParse({ ...base, replyId: "x", reaction: "like" }).success).toBe(
      false,
    );
  });
});

describe("9A permissions (the database decides; buttons follow)", () => {
  it("only the owner and admins post", () => {
    expect(canPostUpdate("owner")).toBe(true);
    expect(canPostUpdate("admin")).toBe(true);
    expect(canPostUpdate("member")).toBe(false);
  });
  it.each([
    ["member", true, "member", true],
    ["member", false, "member", false],
    ["owner", false, "admin", true],
    ["owner", false, "member", true],
    ["admin", false, "member", true],
    ["admin", false, null, true],
    ["admin", false, "admin", false],
    ["admin", false, "owner", false],
  ] as const)("%s deleting (mine=%s) a message by a %s: %s", (me, mine, author, expected) => {
    expect(canDeleteMessage(me, mine, author)).toBe(expected);
  });
});

describe("9A push", () => {
  it("update pushes have no snooze button; reminder pushes do", () => {
    const base = {
      title: "Update · Hack",
      body: "Deadline extended",
      link: `/groups/${G}/events/${E}`,
      tag: "n-1",
    };
    expect(buildPushMessage(base)).not.toHaveProperty("snooze");
    expect(buildPushMessage({ ...base, snooze: true }).snooze).toBe(true);
  });
});
