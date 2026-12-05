import { WebPushError } from "web-push";
import { describe, expect, it } from "vitest";

import { isSameOrigin } from "@/lib/http/same-origin";
import { deviceLabel } from "@/lib/notify/device-label";
import { classifyPushError } from "@/lib/notify/outcome";
import { buildPushMessage, pushTopic, safeInAppPath } from "@/lib/notify/payload";
import {
  deviceToggleSchema,
  removePushBodySchema,
  savePushBodySchema,
} from "@/lib/notify/subscription";

const P256DH = "B".repeat(87);
const AUTH = "a".repeat(22);
const sub = (over: Record<string, unknown> = {}) => ({
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  expirationTime: null,
  keys: { p256dh: P256DH, auth: AUTH },
  ...over,
});

describe("push subscription input (7.2)", () => {
  it("accepts a normal browser subscription", () => {
    expect(savePushBodySchema.safeParse({ mode: "on", subscription: sub() }).success).toBe(true);
  });

  it("drops '=' padding some browsers add to the keys", () => {
    const parsed = savePushBodySchema.parse({
      mode: "on",
      subscription: sub({ keys: { p256dh: `${P256DH}=`, auth: `${AUTH}==` } }),
    });
    expect(parsed.subscription.keys).toEqual({ p256dh: P256DH, auth: AUTH });
  });

  it.each([
    ["http endpoint", { mode: "on", subscription: sub({ endpoint: "http://push.example/x" }) }],
    [
      "javascript: endpoint",
      { mode: "on", subscription: sub({ endpoint: "javascript:alert(1)" }) },
    ],
    [
      "huge endpoint",
      { mode: "on", subscription: sub({ endpoint: `https://x/${"a".repeat(2100)}` }) },
    ],
    ["bad key", { mode: "on", subscription: sub({ keys: { p256dh: "a b c", auth: AUTH } }) }],
    ["short auth", { mode: "on", subscription: sub({ keys: { p256dh: P256DH, auth: "abc" } }) }],
    ["unknown mode", { mode: "steal", subscription: sub() }],
    ["bad old endpoint", { mode: "refresh", subscription: sub(), oldEndpoint: "ftp://x" }],
  ])("rejects %s", (_, body) => {
    expect(savePushBodySchema.safeParse(body).success).toBe(false);
  });

  it("removing needs an https endpoint", () => {
    expect(removePushBodySchema.safeParse({ endpoint: "https://push.example/x" }).success).toBe(
      true,
    );
    expect(removePushBodySchema.safeParse({ endpoint: "/x" }).success).toBe(false);
  });

  it("device toggle input", () => {
    const id = "6f1c2b8e-3c1d-4a5b-9e2f-1a2b3c4d5e6f";
    expect(deviceToggleSchema.parse({ id, enabled: "false" })).toEqual({ id, enabled: false });
    expect(deviceToggleSchema.safeParse({ id: "x", enabled: "true" }).success).toBe(false);
    expect(deviceToggleSchema.safeParse({ id, enabled: "yes" }).success).toBe(false);
  });
});

describe("device label", () => {
  it.each([
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36",
      "Chrome on Windows",
    ],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0",
      "Edge on Windows",
    ],
    [
      "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36",
      "Chrome on Android",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "Safari on iPhone",
    ],
    [
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:132.0) Gecko/20100101 Firefox/132.0",
      "Firefox on Mac",
    ],
    ["", "Browser"],
    [null, "Browser"],
  ])("%s -> %s", (ua, label) => {
    expect(deviceLabel(ua)).toBe(label);
  });
});

describe("push message (7.3)", () => {
  const reminderId = "6f1c2b8e-3c1d-4a5b-9e2f-1a2b3c4d5e6f";

  it("carries the event title, the 'due in' text, the event link and a tag", () => {
    expect(
      buildPushMessage({
        title: "Submit report",
        body: "Due in 15 minutes",
        link: "/groups/g1/events/e1",
        tag: `reminder-${reminderId}`,
      }),
    ).toEqual({
      title: "Submit report",
      body: "Due in 15 minutes",
      url: "/groups/g1/events/e1",
      tag: `reminder-${reminderId}`,
    });
  });

  it.each(["https://evil.example", "//evil.example", "/x?y=1", "javascript:alert(1)", null])(
    "never links outside the app: %s -> /notifications",
    (link) => {
      expect(safeInAppPath(link)).toBe("/notifications");
    },
  );

  it("keeps the message small", () => {
    const m = buildPushMessage({
      title: "t".repeat(500),
      body: "b".repeat(900),
      link: "/",
      tag: `reminder-${reminderId}`,
    });
    expect(m.title).toHaveLength(120);
    expect(m.body).toHaveLength(240);
  });

  it("topic is 32 URL-safe characters", () => {
    expect(pushTopic(reminderId)).toMatch(/^[A-Za-z0-9]{32}$/);
  });
});

describe("push service answers", () => {
  const err = (status: number) => new WebPushError("x", status, {}, "", "https://push.example/x");
  it.each([
    [404, "gone"],
    [410, "gone"],
    [400, "rejected"],
    [403, "rejected"],
    [413, "rejected"],
    [429, "retry"],
    [500, "retry"],
    [503, "retry"],
  ])("%i -> %s", (status, outcome) => {
    expect(classifyPushError(err(status))).toBe(outcome);
  });
  it("network errors are retried", () => {
    expect(classifyPushError(new Error("ECONNRESET"))).toBe("retry");
  });
});

describe("same-origin check for /api/push", () => {
  it.each([
    [
      { origin: "http://localhost:3000", host: "localhost:3000", secFetchSite: "same-origin" },
      true,
    ],
    [{ origin: "http://localhost:3000", host: "localhost:3000", secFetchSite: null }, true],
    [{ origin: "https://evil.example", host: "localhost:3000", secFetchSite: "cross-site" }, false],
    [{ origin: "https://evil.example", host: "localhost:3000", secFetchSite: null }, false],
    [{ origin: "http://localhost:3000", host: "localhost:3000", secFetchSite: "same-site" }, false],
    [{ origin: null, host: "localhost:3000", secFetchSite: null }, false],
    [{ origin: "null", host: "localhost:3000", secFetchSite: null }, false],
  ])("%j -> %s", (headers, ok) => {
    expect(isSameOrigin(headers)).toBe(ok);
  });
});
