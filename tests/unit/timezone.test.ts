import { describe, expect, it } from "vitest";

import { ianaTimezoneSchema, isValidIanaTimezone } from "@/lib/time/timezone";

describe("isValidIanaTimezone", () => {
  it.each(["UTC", "Asia/Kolkata", "Europe/London", "America/Argentina/Buenos_Aires", "Etc/GMT+5"])(
    "accepts the IANA name %s",
    (tz) => {
      expect(isValidIanaTimezone(tz)).toBe(true);
    },
  );

  it.each(["+05:30", "GMT+5:30", "Mars/Base", "", "Asia/Kolkata; drop table", "../etc/passwd"])(
    "rejects %j",
    (tz) => {
      expect(isValidIanaTimezone(tz)).toBe(false);
    },
  );
});

describe("ianaTimezoneSchema", () => {
  it("parses a valid timezone and rejects null", () => {
    expect(ianaTimezoneSchema.safeParse("Asia/Kolkata").success).toBe(true);
    expect(ianaTimezoneSchema.safeParse(null).success).toBe(false);
  });
});
