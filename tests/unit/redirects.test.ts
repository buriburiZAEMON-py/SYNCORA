import { describe, expect, it } from "vitest";

import { DEFAULT_AFTER_LOGIN, isPublicPath, safeNextPath } from "@/lib/auth/redirects";

describe("safeNextPath (open-redirect guard)", () => {
  it("keeps same-site paths, including query strings", () => {
    expect(safeNextPath("/groups")).toBe("/groups");
    expect(safeNextPath("/join/abc?x=1")).toBe("/join/abc?x=1");
  });

  it.each([
    ["missing", undefined],
    ["empty", ""],
    ["absolute URL", "https://evil.com"],
    ["protocol-relative URL", "//evil.com"],
    ["backslash trick", "/\\evil.com"],
    ["relative path", "groups"],
    ["javascript URL", "javascript:alert(1)"],
    ["control characters", "/groups\n/evil"],
    ["overly long", `/${"a".repeat(600)}`],
  ])("falls back to the default for %s", (_label, input) => {
    expect(safeNextPath(input)).toBe(DEFAULT_AFTER_LOGIN);
  });
});

describe("isPublicPath", () => {
  it("allows the login and OAuth callback pages", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/callback")).toBe(true);
  });

  it("allows the Inngest endpoint (signed server-to-server calls) and nothing else under /api", () => {
    expect(isPublicPath("/api/inngest")).toBe(true);
    expect(isPublicPath("/api/inngestx")).toBe(false);
    expect(isPublicPath("/api/calendar/abc")).toBe(true);
    expect(isPublicPath("/api/calendarx")).toBe(false);
    expect(isPublicPath("/api/push")).toBe(false);
    expect(isPublicPath("/privacy")).toBe(true);
    expect(isPublicPath("/terms")).toBe(true);
    expect(isPublicPath("/privacyx")).toBe(false);
  });

  it("protects everything else", () => {
    expect(isPublicPath("/")).toBe(false);
    expect(isPublicPath("/groups")).toBe(false);
    expect(isPublicPath("/loginx")).toBe(false);
    expect(isPublicPath("/auth/callbackx")).toBe(false);
  });
});
