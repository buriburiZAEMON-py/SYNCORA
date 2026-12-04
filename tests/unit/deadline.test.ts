import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";

import {
  formatCountdown,
  formatInZone,
  formatOffset,
  parseLocalDeadline,
  reminderTime,
  toLocalInputValue,
} from "@/lib/time/deadline";

const utcIso = (r: ReturnType<typeof parseLocalDeadline>) => (r.ok ? r.utc.toISO() : r.reason);

describe("parseLocalDeadline (local input -> UTC)", () => {
  it("converts India time (no DST) to UTC", () => {
    expect(utcIso(parseLocalDeadline("2026-12-12T18:00", "Asia/Kolkata"))).toBe(
      "2026-12-12T12:30:00.000Z",
    );
  });
  it("uses the offset in force on that date (New York winter vs summer)", () => {
    expect(utcIso(parseLocalDeadline("2027-01-15T09:00", "America/New_York"))).toBe(
      "2027-01-15T14:00:00.000Z",
    );
    expect(utcIso(parseLocalDeadline("2027-07-15T09:00", "America/New_York"))).toBe(
      "2027-07-15T13:00:00.000Z",
    );
  });
  it("refuses a time skipped when clocks go forward (New York, 14 Mar 2027 02:30)", () => {
    expect(parseLocalDeadline("2027-03-14T02:30", "America/New_York")).toEqual({
      ok: false,
      reason: "nonexistent",
    });
  });
  it("refuses a skipped time in Europe too (London, 28 Mar 2027 01:30)", () => {
    expect(parseLocalDeadline("2027-03-28T01:30", "Europe/London")).toEqual({
      ok: false,
      reason: "nonexistent",
    });
  });
  it("picks the first occurrence of a repeated time when clocks go back (New York, 7 Nov 2027 01:30)", () => {
    expect(utcIso(parseLocalDeadline("2027-11-07T01:30", "America/New_York"))).toBe(
      "2027-11-07T05:30:00.000Z",
    );
  });
  it.each([
    "",
    "2026-12-12",
    "2026-12-12 18:00",
    "2026-13-01T10:00",
    "2026-02-30T10:00",
    "2026-12-12T25:00",
    "x",
  ])("rejects malformed input %j", (v) => {
    expect(parseLocalDeadline(v, "UTC")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("two users in different timezones see the same deadline differently (4.2)", () => {
  const deadline = "2026-12-12T12:30:00.000Z";
  it("India and New York", () => {
    expect(formatInZone(deadline, "Asia/Kolkata")).toBe("Sat 12 Dec 2026, 18:00 GMT+5:30");
    expect(formatInZone(deadline, "America/New_York")).toBe("Sat 12 Dec 2026, 07:30 GMT-5");
  });
  it("can land on a different calendar day (Tokyo vs Los Angeles)", () => {
    const late = "2026-12-12T20:00:00.000Z";
    expect(formatInZone(late, "Asia/Tokyo")).toBe("Sun 13 Dec 2026, 05:00 GMT+9");
    expect(formatInZone(late, "America/Los_Angeles")).toBe("Sat 12 Dec 2026, 12:00 GMT-8");
  });
  it("round-trips through the edit form value", () => {
    expect(toLocalInputValue(deadline, "Asia/Kolkata")).toBe("2026-12-12T18:00");
    expect(toLocalInputValue(deadline, "America/New_York")).toBe("2026-12-12T07:30");
    const back = parseLocalDeadline(toLocalInputValue(deadline, "Europe/Berlin"), "Europe/Berlin");
    expect(utcIso(back)).toBe(deadline);
  });
});

describe("formatCountdown", () => {
  const now = DateTime.fromISO("2026-12-04T12:00:00Z", { zone: "utc" });
  it.each([
    ["2026-12-07T16:30:00Z", "3d 4h 30m 0s left"],
    // Only LEADING zero units are left out; zeros in the middle stay.
    ["2026-12-06T12:00:05Z", "2d 0h 0m 5s left"],
    ["2026-12-04T14:15:00Z", "2h 15m 0s left"],
    ["2026-12-04T14:00:05Z", "2h 0m 5s left"],
    // A "15 minutes before" reminder fires exactly here.
    ["2026-12-04T12:15:00Z", "15m 0s left"],
    ["2026-12-04T12:14:59Z", "14m 59s left"],
    ["2026-12-04T12:01:00Z", "1m 0s left"],
    ["2026-12-04T12:00:30Z", "30s left"],
    ["2026-12-04T12:00:00.500Z", "0s left"],
    ["2026-12-04T12:00:00Z", "Ended just now"],
    ["2026-12-04T11:59:30Z", "Ended just now"],
    ["2026-12-02T12:00:00Z", "Ended 2 days ago"],
  ])("%s -> %s", (deadline, text) => {
    expect(formatCountdown(deadline, now)).toBe(text);
  });
});

describe("formatOffset", () => {
  it.each([
    [0, "At the deadline"],
    [15, "15 minutes before"],
    [60, "1 hour before"],
    [120, "2 hours before"],
    [1440, "1 day before"],
    [4320, "3 days before"],
    [10080, "1 week before"],
    [90, "90 minutes before"],
  ])("%i -> %s", (m, text) => {
    expect(formatOffset(m)).toBe(text);
  });
});

describe("reminderTime (offsets are UTC durations, rules.md §10)", () => {
  const now = DateTime.fromISO("2026-12-04T12:00:00Z", { zone: "utc" });
  it("subtracts the offset from the UTC deadline", () => {
    expect(reminderTime("2026-12-10T12:00:00Z", 1440, now)).toEqual({
      iso: "2026-12-09T12:00:00.000Z",
      passed: false,
    });
  });
  it("is an exact 24h before even across a DST change", () => {
    expect(reminderTime("2027-03-14T15:00:00Z", 1440, now).iso).toBe("2027-03-13T15:00:00.000Z");
  });
  it("flags reminder times already in the past", () => {
    expect(reminderTime("2026-12-05T00:00:00Z", 4320, now).passed).toBe(true);
  });
});
