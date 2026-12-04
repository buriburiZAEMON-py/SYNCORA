import { describe, expect, it } from "vitest";

import {
  buildCalendar,
  dueInLabel,
  eventUid,
  icsFilename,
  type IcsEvent,
} from "@/lib/ics/calendar";
import {
  clientIp,
  clientKey,
  feedTokenSchema,
  generateFeedToken,
  hashFeedToken,
} from "@/lib/ics/feed-token";

const ORIGIN = "https://syncora.example";
const base: IcsEvent = {
  id: "6f1c2b8e-3c1d-4a5b-9e2f-1a2b3c4d5e6f",
  groupId: "11111111-2222-4333-8444-555555555555",
  groupName: "Study group",
  title: "Submit report",
  description: "",
  deadlineAt: "2026-12-10T18:30:00.000Z",
  sequence: 3,
  updatedAt: "2026-12-04T09:15:00.000Z",
  offsets: [15, 1440],
};

const build = (over: Partial<IcsEvent> = {}, feed = false) =>
  buildCalendar({ origin: ORIGIN, events: [{ ...base, ...over }], feed });

/** RFC 5545 unfolding: a CRLF followed by one space joins two lines. */
const unfold = (ics: string) => ics.replace(/\r\n /g, "").split("\r\n");
const prop = (ics: string, name: string) =>
  unfold(ics).filter((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`));

describe(".ics structure (8.1, rules.md §13)", () => {
  it("uses CRLF line endings only, ending with CRLF", () => {
    const ics = build({ description: "line one\nline two" });
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("folds lines at 75 octets, counting UTF-8 bytes (not characters)", () => {
    const ics = build({ title: "é".repeat(100), description: "word ".repeat(200) });
    for (const line of ics.split("\r\n")) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(prop(ics, "SUMMARY")[0]).toBe(`SUMMARY:${"é".repeat(100)}`);
  });

  it("escapes commas, semicolons, backslashes and newlines in text", () => {
    const ics = build({ title: "A, B; C \\ D", description: "x\ny" });
    expect(prop(ics, "SUMMARY")[0]).toBe("SUMMARY:A\\, B\\; C \\\\ D");
    expect(prop(ics, "DESCRIPTION")[0]).toMatch(/^DESCRIPTION:x\\ny\\n\\nGroup: Study group/);
  });

  it("a title cannot inject extra calendar lines", () => {
    const ics = build({ title: "Hi\r\nBEGIN:VALARM\r\nATTENDEE:evil" });
    expect(unfold(ics).filter((l) => l === "ATTENDEE:evil")).toEqual([]);
    expect(unfold(ics).filter((l) => l === "BEGIN:VEVENT")).toHaveLength(1);
  });

  it("has a stable UID, the SEQUENCE, DTSTAMP and UTC times with Z", () => {
    const ics = build();
    expect(prop(ics, "UID")).toEqual([`UID:${eventUid(base.id)}`]);
    expect(build()).toBe(ics); // same data, same file
    expect(prop(ics, "SEQUENCE")).toEqual(["SEQUENCE:3"]);
    expect(prop(ics, "DTSTAMP")).toEqual(["DTSTAMP:20261204T091500Z"]);
    expect(prop(ics, "DTSTART")).toEqual(["DTSTART:20261210T183000Z"]);
  });

  it("a deadline is a moment: no end time, and it doesn't block the schedule", () => {
    const ics = build();
    expect(prop(ics, "DTEND")).toEqual([]);
    expect(prop(ics, "DURATION")).toEqual([]);
    expect(prop(ics, "TRANSP")).toEqual(["TRANSP:TRANSPARENT"]);
  });

  it("links back to the event in SYNCORA", () => {
    const url = `${ORIGIN}/groups/${base.groupId}/events/${base.id}`;
    expect(prop(build(), "URL")[0]).toMatch(new RegExp(`:${url.replace(/[.]/g, "\\.")}$`));
  });
});

describe("alarms from the reminder times", () => {
  it("one display alarm per reminder time, earliest first", () => {
    const ics = build();
    expect(prop(ics, "TRIGGER")).toEqual(["TRIGGER:-P1D", "TRIGGER:-PT15M"]);
    expect(prop(ics, "ACTION")).toEqual(["ACTION:DISPLAY", "ACTION:DISPLAY"]);
  });

  it("an alarm at the deadline itself", () => {
    expect(prop(build({ offsets: [0] }), "TRIGGER")[0]).toMatch(/^TRIGGER:-?PT0S$/);
  });

  it("ignores duplicates and invalid values, and caps at 10", () => {
    expect(prop(build({ offsets: [15, 15, -5, 1.5] }), "TRIGGER")).toEqual(["TRIGGER:-PT15M"]);
    const many = Array.from({ length: 15 }, (_, i) => (i + 1) * 10);
    expect(prop(build({ offsets: many }), "TRIGGER")).toHaveLength(10);
  });

  it("in the feed, an event you finished shows a tick and no alarms", () => {
    const ics = build({ done: true }, true);
    expect(prop(ics, "SUMMARY")[0]).toBe("SUMMARY:✓ Submit report");
    expect(prop(ics, "TRIGGER")).toEqual([]);
  });

  it("labels", () => {
    expect(dueInLabel(15)).toBe("Due in 15 minutes");
    expect(dueInLabel(1440)).toBe("Due in 1 day");
    expect(dueInLabel(0)).toBe("Due now");
  });
});

describe("feed calendar (8.2)", () => {
  it("has a name and a refresh hint; the one-off file doesn't", () => {
    const feed = build({}, true);
    expect(prop(feed, "X-WR-CALNAME")).toEqual(["X-WR-CALNAME:SYNCORA deadlines"]);
    expect(prop(feed, "REFRESH-INTERVAL")).toEqual(["REFRESH-INTERVAL;VALUE=DURATION:PT1H"]);
    expect(prop(build(), "X-WR-CALNAME")).toEqual([]);
  });

  it("an empty feed is still a valid calendar", () => {
    const ics = buildCalendar({ origin: ORIGIN, events: [], feed: true });
    expect(unfold(ics)[0]).toBe("BEGIN:VCALENDAR");
    expect(ics).toContain("END:VCALENDAR\r\n");
  });
});

describe("download file name", () => {
  it.each([
    ["Submit report", "syncora-submit-report.ics"],
    ["Café: résumé!!", "syncora-cafe-resume.ics"],
    ['../../etc/passwd" x', "syncora-etc-passwd-x.ics"],
    ["日本語", "syncora.ics"],
    ["a".repeat(80), `syncora-${"a".repeat(50)}.ics`],
  ])("%s -> %s", (title, name) => {
    expect(icsFilename(title)).toBe(name);
  });
});

describe("feed token (rules.md §8)", () => {
  it("is 43 URL-safe characters and only its SHA-256 hash is stored", () => {
    const { token, tokenHash } = generateFeedToken();
    expect(feedTokenSchema.safeParse(token).success).toBe(true);
    expect(tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(hashFeedToken(token)).toBe(tokenHash);
    expect(generateFeedToken().token).not.toBe(token);
  });

  it("rejects anything else", () => {
    for (const bad of ["", "short", `${"a".repeat(43)}x`, `${"a".repeat(42)}/`]) {
      expect(feedTokenSchema.safeParse(bad).success).toBe(false);
    }
  });

  it("rate-limit key is a hash of the IP, never the IP itself", () => {
    const key = clientKey("203.0.113.9");
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    expect(key).not.toContain("203");
    expect(clientKey("203.0.113.9")).toBe(key);
  });

  it("uses the first forwarded address", () => {
    const h = (v: Record<string, string>) => ({ get: (n: string) => v[n] ?? null });
    expect(clientIp(h({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(h({ "x-real-ip": "198.51.100.2" }))).toBe("198.51.100.2");
    expect(clientIp(h({}))).toBe("unknown");
  });
});
