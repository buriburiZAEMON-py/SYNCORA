import { readFileSync } from "node:fs";
import { join } from "node:path";

import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";

import {
  categoryLabel,
  ESCALATION_SCHEDULE,
  EVENT_CATEGORIES,
  EVENT_TEMPLATES,
} from "@/lib/events/templates";
import { buildPushMessage } from "@/lib/notify/payload";
import { availableSnoozes, snoozeOptionSchema, snoozeUntil } from "@/lib/reminders/snooze";
import { REMINDER_OFFSET_OPTIONS } from "@/lib/validation/events";
import { digestSettingsSchema, hourLabel } from "@/lib/validation/digest";

describe("9.1 templates", () => {
  it("one template per category the database accepts", () => {
    expect(EVENT_TEMPLATES.map((t) => t.key)).toEqual([...EVENT_CATEGORIES]);
    const migration = readFileSync(
      join(process.cwd(), "supabase/migrations/20261212100000_enhancements.sql"),
      "utf8",
    );
    for (const c of EVENT_CATEGORIES) expect(migration).toContain(`'${c}'`);
  });
  it("only uses reminder times the form offers", () => {
    for (const t of EVENT_TEMPLATES) {
      for (const o of t.offsets) expect(REMINDER_OFFSET_OPTIONS).toContain(o);
      expect(t.offsets.length).toBeGreaterThan(0);
    }
  });
  it("labels known categories and typed-in ones", () => {
    expect(categoryLabel("exam_week")).toBe("Exam week");
    expect(categoryLabel("party")).toBeNull();
    expect(categoryLabel(null)).toBeNull();
    expect(categoryLabel("custom:Lab report")).toBe("Lab report");
  });
});

describe("9.2 escalation schedule", () => {
  it("matches the database's escalation_schedule()", () => {
    const migration = readFileSync(
      join(process.cwd(), "supabase/migrations/20261212100000_enhancements.sql"),
      "utf8",
    );
    const sql = /values ((?:\(\d+, \d+::smallint\),? ?)+);/.exec(migration)?.[1] ?? "";
    const pairs = [...sql.matchAll(/\((\d+), (\d+)::smallint\)/g)].map((m) => ({
      offsetMinutes: Number(m[1]),
      level: Number(m[2]),
    }));
    expect(pairs).toEqual(ESCALATION_SCHEDULE.map((s) => ({ ...s })));
  });
  it("gets closer and more urgent towards the deadline", () => {
    for (let i = 1; i < ESCALATION_SCHEDULE.length; i++) {
      const prev = ESCALATION_SCHEDULE[i - 1]!;
      const cur = ESCALATION_SCHEDULE[i]!;
      expect(cur.offsetMinutes).toBeLessThan(prev.offsetMinutes);
      expect(cur.level).toBeGreaterThanOrEqual(prev.level);
    }
  });
  it("an urgent push says so; a normal one has no flag", () => {
    const base = { title: "t", body: "b", link: "/groups/g", tag: "x" };
    expect(buildPushMessage({ ...base, urgent: true }).urgent).toBe(true);
    expect(buildPushMessage({ ...base, urgent: false })).not.toHaveProperty("urgent");
    expect(buildPushMessage(base)).not.toHaveProperty("urgent");
  });
});

describe("9.3 snooze options", () => {
  const now = DateTime.fromISO("2026-12-05T20:30:00Z", { zone: "utc" });

  it("1h and 3h are from now", () => {
    expect(snoozeUntil("1h", now, "UTC").toISO()).toBe("2026-12-05T21:30:00.000Z");
    expect(snoozeUntil("3h", now, "UTC").toISO()).toBe("2026-12-05T23:30:00.000Z");
  });
  it("tomorrow is 9 AM in the user's own timezone", () => {
    // 20:30 UTC = 02:00 Dec 6 in Kolkata, so "tomorrow" is Dec 7 09:00 IST = 03:30 UTC.
    expect(snoozeUntil("tomorrow", now, "Asia/Kolkata").toUTC().toISO()).toBe(
      "2026-12-07T03:30:00.000Z",
    );
    expect(snoozeUntil("tomorrow", now, "America/New_York").toUTC().toISO()).toBe(
      "2026-12-06T14:00:00.000Z",
    );
  });
  it("only offers snoozes that end before the deadline", () => {
    const in2h = now.plus({ hours: 2 }).toISO()!;
    expect(availableSnoozes(in2h, "UTC", now).map((o) => o.option)).toEqual(["1h"]);
    const in30m = now.plus({ minutes: 30 }).toISO()!;
    expect(availableSnoozes(in30m, "UTC", now)).toEqual([]);
    const inAWeek = now.plus({ days: 7 }).toISO()!;
    expect(availableSnoozes(inAWeek, "UTC", now).map((o) => o.option)).toEqual([
      "1h",
      "3h",
      "tomorrow",
    ]);
  });
  it("accepts only known option keys (never a time from the browser)", () => {
    expect(snoozeOptionSchema.safeParse("3h").success).toBe(true);
    expect(snoozeOptionSchema.safeParse("2026-12-31T00:00:00Z").success).toBe(false);
    expect(snoozeOptionSchema.safeParse("999h").success).toBe(false);
  });
});

describe("9.4 digest settings", () => {
  it("reads the form", () => {
    expect(digestSettingsSchema.parse({ enabled: "on", day: "7", hour: "18" })).toEqual({
      enabled: true,
      day: 7,
      hour: 18,
    });
    expect(digestSettingsSchema.parse({ enabled: null, day: "1", hour: "9" }).enabled).toBe(false);
  });
  it.each([
    { enabled: "on", day: "0", hour: "9" },
    { enabled: "on", day: "8", hour: "9" },
    { enabled: "on", day: "1", hour: "5" },
    { enabled: "on", day: "1", hour: "23" },
    { enabled: "on", day: "1", hour: "9.5" },
    { enabled: "yes", day: "1", hour: "9" },
  ])("refuses out-of-range values %o", (input) => {
    expect(digestSettingsSchema.safeParse(input).success).toBe(false);
  });
  it("shows hours as 12-hour clock", () => {
    expect(hourLabel(6)).toBe("6 AM");
    expect(hourLabel(12)).toBe("12 PM");
    expect(hourLabel(22)).toBe("10 PM");
  });
});
