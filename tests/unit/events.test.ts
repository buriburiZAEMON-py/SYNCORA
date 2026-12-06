import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";

import { parseEventForm } from "@/lib/events/form";
import { canChangeRole, canManageEvent, type GroupRole } from "@/lib/groups/permissions";

const G = "6f1c2e7a-3b4d-4c5e-8f90-1a2b3c4d5e6f";
const E = "7f1c2e7a-3b4d-4c5e-8f90-1a2b3c4d5e6f";
const NOW = DateTime.fromISO("2026-12-04T12:00:00Z", { zone: "utc" });

function form(values: Record<string, string | string[]>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(values)) {
    for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item);
  }
  return fd;
}
const base = { groupId: G, title: "Submit", description: "", deadlineLocal: "2026-12-12T18:00" };

describe("parseEventForm", () => {
  it("converts the local deadline with the user's timezone and sorts offsets", () => {
    const r = parseEventForm(
      form({ ...base, offsets: ["120", "4320", "1440", "120"] }),
      "Asia/Kolkata",
      { mode: "create" },
      NOW,
    );
    expect(r).toEqual({
      ok: true,
      data: {
        groupId: G,
        title: "Submit",
        description: "",
        deadlineUtc: "2026-12-12T12:30:00.000Z",
        offsets: [4320, 1440, 120],
        category: null,
        escalate: false,
      },
    });
  });
  it("9.1/9.2 reads the type and the escalation choice", () => {
    const r = parseEventForm(
      form({ ...base, category: "hackathon", escalate: "on" }),
      "UTC",
      { mode: "create" },
      NOW,
    );
    expect(r.ok && r.data.category).toBe("hackathon");
    expect(r.ok && r.data.escalate).toBe(true);
  });
  it("9.1 no type chosen means no category", () => {
    const r = parseEventForm(form({ ...base, category: "" }), "UTC", { mode: "create" }, NOW);
    expect(r.ok && r.data.category).toBeNull();
  });
  it("9.1 refuses a type the app doesn't know", () => {
    const r = parseEventForm(form({ ...base, category: "party" }), "UTC", { mode: "create" }, NOW);
    expect(r.ok).toBe(false);
  });
  it("custom type: stores the typed text, tidied", () => {
    const r = parseEventForm(
      form({ ...base, category: "custom", customCategory: "  Lab   report " }),
      "UTC",
      { mode: "create" },
      NOW,
    );
    expect(r.ok && r.data.category).toBe("custom:Lab report");
  });
  it("custom type: must be typed, at most 30 characters, no hidden characters", () => {
    const parse = (customCategory: string) =>
      parseEventForm(
        form({ ...base, category: "custom", customCategory }),
        "UTC",
        { mode: "create" },
        NOW,
      );
    expect(parse("   ").ok).toBe(false);
    expect(parse("x".repeat(31)).ok).toBe(false);
    expect(parse("x".repeat(30)).ok).toBe(true);
    expect(parse("a\u200bb").ok).toBe(false);
  });
  it("custom type: ignored when another type is picked", () => {
    const r = parseEventForm(
      form({ ...base, category: "meeting", customCategory: "Lab" }),
      "UTC",
      { mode: "create" },
      NOW,
    );
    expect(r.ok && r.data.category).toBe("meeting");
  });
  it("9.2 refuses an odd escalate value", () => {
    const r = parseEventForm(form({ ...base, escalate: "yes" }), "UTC", { mode: "create" }, NOW);
    expect(r.ok).toBe(false);
  });
  it("accepts no reminders at all", () => {
    const r = parseEventForm(form(base), "UTC", { mode: "create" }, NOW);
    expect(r.ok && r.data.offsets).toEqual([]);
  });
  it("rejects offsets that aren't offered", () => {
    const r = parseEventForm(form({ ...base, offsets: ["7"] }), "UTC", { mode: "create" }, NOW);
    expect(r).toEqual({ ok: false, message: "Pick reminder times from the list." });
  });
  it("rejects a past deadline on create", () => {
    const r = parseEventForm(
      form({ ...base, deadlineLocal: "2026-12-01T10:00" }),
      "UTC",
      { mode: "create" },
      NOW,
    );
    expect(r).toEqual({ ok: false, message: "The deadline must be in the future." });
  });
  it("rejects a deadline more than 5 years ahead", () => {
    const r = parseEventForm(
      form({ ...base, deadlineLocal: "2032-01-01T10:00" }),
      "UTC",
      { mode: "create" },
      NOW,
    );
    expect(r.ok).toBe(false);
  });
  it("explains a time skipped by daylight saving", () => {
    const r = parseEventForm(
      form({ ...base, deadlineLocal: "2027-03-14T02:30" }),
      "America/New_York",
      { mode: "create" },
      NOW,
    );
    expect(r.ok ? "" : r.message).toMatch(/doesn't exist in your timezone/);
  });
  it("rejects a blank title", () => {
    const r = parseEventForm(form({ ...base, title: "   " }), "UTC", { mode: "create" }, NOW);
    expect(r).toEqual({ ok: false, message: "Give the event a title." });
  });
  it("on edit, keeps an unchanged past deadline (fixing an old event's text)", () => {
    const r = parseEventForm(
      form({ ...base, eventId: E, deadlineLocal: "2026-12-01T10:00" }),
      "UTC",
      { mode: "update", currentDeadlineUtc: "2026-12-01T10:00:00.000Z" },
      NOW,
    );
    expect(r.ok && r.data.eventId).toBe(E);
  });
  it("on edit, refuses moving the deadline to another past time", () => {
    const r = parseEventForm(
      form({ ...base, eventId: E, deadlineLocal: "2026-11-30T10:00" }),
      "UTC",
      { mode: "update", currentDeadlineUtc: "2026-12-01T10:00:00.000Z" },
      NOW,
    );
    expect(r.ok).toBe(false);
  });
  it("on edit, requires a valid event id", () => {
    const r = parseEventForm(
      form({ ...base, eventId: "nope" }),
      "UTC",
      { mode: "update", currentDeadlineUtc: "2026-12-12T18:00:00Z" },
      NOW,
    );
    expect(r.ok).toBe(false);
  });
});

describe("canManageEvent", () => {
  it.each<[GroupRole, boolean, boolean]>([
    ["member", true, true],
    ["member", false, false],
    ["admin", false, true],
    ["owner", false, true],
  ])("%s (creator: %s) -> %s", (role, isCreator, expected) => {
    expect(canManageEvent(role, isCreator)).toBe(expected);
  });
});

describe("canChangeRole (4.6: owner only, never the owner's row)", () => {
  it.each<[GroupRole, GroupRole, boolean]>([
    ["owner", "member", true],
    ["owner", "admin", true],
    ["owner", "owner", false],
    ["admin", "member", false],
    ["admin", "admin", false],
    ["member", "member", false],
  ])("%s changing %s -> %s", (actor, target, expected) => {
    expect(canChangeRole(actor, target)).toBe(expected);
  });
});
