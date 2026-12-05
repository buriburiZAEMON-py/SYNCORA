import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";

import { buildAgenda, SOON_KEY } from "@/lib/events/agenda";
import { isDueSoon } from "@/lib/events/due-soon";
import { GROUP_COLORS, groupColor } from "@/lib/groups/colors";
import { inviteTokenFromInput } from "@/lib/invites/link";
import { formatCountdownShort, formatDueIn } from "@/lib/time/deadline";

// Saturday 5 Dec 2026, 12:30 in Kolkata (07:00 UTC).
const NOW = DateTime.fromISO("2026-12-05T07:00:00Z", { zone: "utc" });
const ZONE = "Asia/Kolkata";
const ev = (id: string, deadline_at: string) => ({ id, deadline_at });

describe("buildAgenda (What's due)", () => {
  it("puts the next 24 hours first, then local days, then Later after 7 days", () => {
    const sections = buildAgenda(
      [
        ev("later", "2026-12-20T10:00:00Z"),
        ev("today", "2026-12-05T12:30:00Z"), // 18:00 local, within 24 h
        ev("mon", "2026-12-07T03:30:00Z"), // Mon 09:00 local
        ev("tomorrow", "2026-12-06T04:30:00Z"), // Sun 10:00 local, within 24 h
        ev("sun-late", "2026-12-06T13:30:00Z"), // Sun 19:00 local, 30.5 h away
        ev("edge", "2026-12-11T18:29:00Z"), // Fri 11 Dec 23:59 local, day 6
        ev("next", "2026-12-11T18:31:00Z"), // Sat 12 Dec 00:01 local, day 7 -> Later
      ],
      ZONE,
      NOW,
    );
    expect(sections.map((s) => s.title)).toEqual([
      "Due in the next 24 hours",
      "Tomorrow",
      "Monday",
      "Friday",
      "Later",
    ]);
    expect(sections[0]).toMatchObject({ key: SOON_KEY, subtitle: "" });
    expect(sections[0]?.items.map((i) => [i.item.id, i.when])).toEqual([
      ["today", "18:00"],
      ["tomorrow", "10:00"],
    ]);
    expect(sections[1]).toMatchObject({ subtitle: "Sun 6 Dec", items: [{ when: "19:00" }] });
    expect(sections[2]?.items[0]?.when).toBe("09:00");
    const later = sections.at(-1);
    expect(later?.subtitle).toBe("");
    expect(later?.items.map((i) => [i.item.id, i.when])).toEqual([
      ["next", "12 Dec"],
      ["later", "20 Dec"],
    ]);
  });

  it("uses the viewer's zone for the day boundary", () => {
    // 20:00 UTC on the 6th (37 h away) is already the 7th in Kolkata.
    const [first] = buildAgenda([ev("a", "2026-12-06T20:00:00Z")], ZONE, NOW);
    expect(first?.title).toBe("Monday");
    const [utc] = buildAgenda([ev("a", "2026-12-06T20:00:00Z")], "UTC", NOW);
    expect(utc?.title).toBe("Tomorrow");
  });

  it("is empty for no events", () => {
    expect(buildAgenda([], ZONE, NOW)).toEqual([]);
  });
});

describe("groupColor", () => {
  it("is stable and from the palette", () => {
    const id = "6f1f2a52-1c1e-4c4b-9a35-0d6a0f3f4e21";
    expect(groupColor(id)).toBe(groupColor(id));
    expect(GROUP_COLORS).toContain(groupColor(id));
  });
});

describe("inviteTokenFromInput", () => {
  const token = "A".repeat(20) + "b_-" + "9".repeat(20);
  it("accepts a full link or the bare token", () => {
    expect(inviteTokenFromInput(`https://syncora.app/join/${token}`)).toBe(token);
    expect(inviteTokenFromInput(`  http://localhost:3000/join/${token}?x=1 `)).toBe(token);
    expect(inviteTokenFromInput(token)).toBe(token);
  });
  it("refuses anything else", () => {
    expect(inviteTokenFromInput("")).toBeNull();
    expect(inviteTokenFromInput("https://example.com/")).toBeNull();
    expect(inviteTokenFromInput(`https://x/join/${token}extra`)).toBeNull();
    expect(inviteTokenFromInput(`https://x/join/${token.slice(1)}`)).toBeNull();
  });
});

describe("isDueSoon", () => {
  it("is true only under 24 hours ahead", () => {
    const now = "2026-12-05T07:00:00Z";
    expect(isDueSoon("2026-12-06T06:59:00Z", now)).toBe(true);
    expect(isDueSoon("2026-12-06T07:01:00Z", now)).toBe(false);
    expect(isDueSoon("2026-12-05T06:00:00Z", now)).toBe(false);
  });
});

describe("formatCountdownShort", () => {
  const at = (s: number) => NOW.plus({ seconds: s }).toISO() ?? "";
  it("keeps the two largest units", () => {
    expect(formatCountdownShort(at(9 * 86400 + 23 * 3600 + 59 * 60 + 5), NOW)).toBe("9d 23h");
    expect(formatCountdownShort(at(4 * 3600 + 58 * 60 + 49), NOW)).toBe("4h 58m");
    expect(formatCountdownShort(at(14 * 60 + 59), NOW)).toBe("14m 59s");
    expect(formatCountdownShort(at(42), NOW)).toBe("42s");
    expect(formatCountdownShort(at(86400), NOW)).toBe("1d 0h");
  });
  it("says Ended once passed", () => {
    expect(formatCountdownShort(at(0), NOW)).toBe("Ended");
    expect(formatCountdownShort(at(-5), NOW)).toBe("Ended");
  });
});

describe("formatDueIn (calm text until the last day)", () => {
  const at = (s: number) => NOW.plus({ seconds: s }).toISO() ?? "";
  it("reads whole days, rounded down", () => {
    expect(formatDueIn(at(86400), NOW)).toBe("in 1 day");
    expect(formatDueIn(at(3 * 86400 + 23 * 3600), NOW)).toBe("in 3 days");
  });
  it("hands over to the live countdown in the last 24 hours", () => {
    expect(formatDueIn(at(86399), NOW)).toBeNull();
    expect(formatDueIn(at(60), NOW)).toBeNull();
    expect(formatDueIn(at(-5), NOW)).toBeNull();
  });
});
