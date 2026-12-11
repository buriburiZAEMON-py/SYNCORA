import type { ErrorEvent } from "@sentry/nextjs";
import { afterEach, describe, expect, it, vi } from "vitest";

import { logEvent } from "@/lib/monitoring/log";
import { scrubBreadcrumb, scrubEvent, scrubText, scrubUrl } from "@/lib/monitoring/scrub";
import { baseSentryOptions, parseDsn } from "@/lib/monitoring/sentry-options";
import {
  checkEnvelope,
  MAX_ENVELOPE_BYTES,
  reportSenderKey,
  secondsUntilUtcMidnight,
} from "@/lib/monitoring/tunnel";
import { clientKey } from "@/lib/ics/feed-token";

const DSN = "https://abc123publickey@o4501.ingest.de.sentry.io/4508";
const UUID = "3f2b8c1e-9a4d-4e2f-8b7c-1d2e3f4a5b6c";

describe("scrubText", () => {
  it("masks e-mail addresses", () => {
    expect(scrubText("no profile for ann.lee+x@example.co.uk")).toBe("no profile for [email]");
  });

  it("masks JWTs, Supabase keys and bearer tokens", () => {
    expect(scrubText("jwt eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl")).toBe("jwt [token]");
    expect(scrubText("key sb_secret_AbC-123")).toBe("key [key]");
    expect(scrubText("Authorization: Bearer abc.def")).toBe("Authorization: Bearer [token]");
  });

  it("masks invite and calendar tokens in paths, and drops query strings from URLs", () => {
    expect(scrubText("GET /join/Zx9-secretInvite failed")).toBe("GET /join/[token] failed");
    expect(scrubText("feed /api/calendar/abcdef.ics")).toBe("feed /api/calendar/[token]");
    expect(scrubText("at https://syncora.app/auth/callback?code=s3cret&next=/groups x")).toBe(
      "at https://syncora.app/auth/callback x",
    );
  });

  it("masks Postgres key details and long random strings, but keeps uuids", () => {
    expect(scrubText('duplicate key value violates "x" Key (title)=(Secret plan) exists')).toBe(
      'duplicate key value violates "x" Key (title)=([value]) exists',
    );
    expect(scrubText(`token ${"a1B2".repeat(10)} for ${UUID}`)).toBe(`token [token] for ${UUID}`);
  });

  it("leaves ordinary error text alone", () => {
    expect(scrubText("deliver_reminder_slot failed (57014)")).toBe(
      "deliver_reminder_slot failed (57014)",
    );
  });
});

describe("scrubUrl", () => {
  it("drops query and fragment and masks secret segments", () => {
    expect(scrubUrl("https://x.app/join/tok123?ref=1#a")).toBe("https://x.app/join/[token]");
    expect(scrubUrl(`/groups/${UUID}?new=1`)).toBe(`/groups/${UUID}`);
  });
});

describe("scrubEvent", () => {
  it("removes the user, cookies, headers, bodies, extra and local variables", () => {
    const event = {
      type: undefined,
      user: { id: UUID, email: "a@b.co", ip_address: "1.2.3.4" },
      server_name: "dev-laptop-01",
      extra: { title: "Secret plan" },
      request: {
        method: "POST",
        url: "https://x.app/join/tok123?x=1",
        cookies: { "sb-auth": "secret" },
        headers: { cookie: "sb-auth=secret", "user-agent": "UA" },
        data: { title: "Secret plan" },
        query_string: "token=abc",
      },
      message: "for ann@example.com",
      exception: {
        values: [
          {
            type: "Error",
            value: "Key (title)=(Secret plan) already exists",
            stacktrace: { frames: [{ filename: "a.js", vars: { title: "Secret plan" } }] },
          },
        ],
      },
      breadcrumbs: [
        { category: "console", message: "Secret plan" },
        { category: "navigation", data: { from: "/join/tok?x", to: `/groups/${UUID}` } },
        {
          category: "fetch",
          data: { url: "/api/x?token=1", method: "POST", status_code: 500, body: "x" },
        },
      ],
      contexts: { os: { name: "Windows" }, state: { secret: "x" }, browser: { name: "Chrome" } },
      tags: { path: "/join/tok123" },
    } as unknown as ErrorEvent;

    const out = scrubEvent(event);
    const text = JSON.stringify(out);
    expect(out.user).toBeUndefined();
    expect(out.server_name).toBeUndefined();
    expect(out.extra).toBeUndefined();
    expect(out.request).toEqual({ method: "POST", url: "https://x.app/join/[token]" });
    expect(out.message).toBe("for [email]");
    expect(out.exception?.values?.[0]?.value).toBe("Key (title)=([value]) already exists");
    expect(out.breadcrumbs).toHaveLength(2);
    expect(out.breadcrumbs?.[0]?.data).toEqual({ from: "/join/[token]", to: `/groups/${UUID}` });
    expect(out.breadcrumbs?.[1]?.data).toEqual({ url: "/api/x", method: "POST", status_code: 500 });
    expect(Object.keys(out.contexts ?? {}).sort()).toEqual(["browser", "os"]);
    expect(out.tags?.path).toBe("/join/[token]");
    // Nothing personal survives anywhere in the event.
    for (const secret of [
      "Secret plan",
      "a@b.co",
      "1.2.3.4",
      "sb-auth",
      "tok123",
      "dev-laptop-01",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("drops console breadcrumbs", () => {
    expect(scrubBreadcrumb({ category: "console", message: "hi" })).toBeNull();
  });
});

describe("Sentry options", () => {
  it("are off without a DSN and collect no personal data", () => {
    const options = baseSentryOptions();
    expect(options.enabled).toBe(Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN?.trim()));
    expect(options.tracesSampleRate).toBeUndefined();
    expect(options.dataCollection).toMatchObject({
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    });
  });

  it("parse a DSN into the project's envelope URL", () => {
    expect(parseDsn(DSN)).toEqual({
      envelopeUrl: "https://o4501.ingest.de.sentry.io/api/4508/envelope/",
      publicKey: "abc123publickey",
      projectId: "4508",
    });
    expect(parseDsn("not a dsn")).toBeNull();
    expect(parseDsn("https://o1.ingest.sentry.io/4508")).toBeNull();
    expect(parseDsn(undefined)).toBeNull();
  });
});

describe("checkEnvelope (the /api/monitoring tunnel)", () => {
  const envelope = (dsn: string) => `${JSON.stringify({ dsn })}\n{"type":"event"}\n{}`;

  it("forwards envelopes for our own project only", () => {
    expect(checkEnvelope(envelope(DSN), DSN)).toEqual({
      ok: true,
      envelopeUrl: "https://o4501.ingest.de.sentry.io/api/4508/envelope/",
    });
    expect(checkEnvelope(envelope("https://abc123publickey@evil.example/4508"), DSN)).toEqual({
      ok: false,
      status: 400,
    });
    expect(checkEnvelope(envelope("https://other@o4501.ingest.de.sentry.io/4508"), DSN)).toEqual({
      ok: false,
      status: 400,
    });
  });

  it("refuses garbage, oversized bodies, and everything when Sentry is off", () => {
    expect(checkEnvelope("not json\n", DSN)).toEqual({ ok: false, status: 400 });
    expect(checkEnvelope("x".repeat(MAX_ENVELOPE_BYTES + 1), DSN)).toEqual({
      ok: false,
      status: 413,
    });
    expect(checkEnvelope(envelope(DSN), undefined)).toEqual({ ok: false, status: 404 });
  });
});

describe("logEvent", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes one JSON line with scrubbed strings", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    logEvent("info", "reminder delivery", {
      eventId: UUID,
      sent: 2,
      note: "x@y.io",
      skip: undefined,
    });
    expect(info).toHaveBeenCalledTimes(1);
    const entry = JSON.parse(String(info.mock.calls[0]?.[0]));
    expect(entry).toMatchObject({
      level: "info",
      msg: "reminder delivery",
      eventId: UUID,
      sent: 2,
    });
    expect(entry.note).toBe("[email]");
    expect("skip" in entry).toBe(false);
  });

  it("uses console.error for errors", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    logEvent("error", "reminder failed", {});
    expect(error).toHaveBeenCalledTimes(1);
  });
});

describe("reportSenderKey (10.S: 5 error reports per sender per day)", () => {
  const ip = "203.0.113.7";
  const user = "11111111-1111-4111-8111-111111111111";
  it("is a 32-hex hash that contains neither the IP nor the user id", () => {
    for (const key of [
      reportSenderKey({ userId: null, ip }),
      reportSenderKey({ userId: user, ip }),
    ]) {
      expect(key).toMatch(/^[0-9a-f]{32}$/);
      expect(key).not.toContain(ip);
      expect(key).not.toContain(user.replaceAll("-", ""));
    }
  });
  it("counts a signed-in person by account, wherever they are", () => {
    expect(reportSenderKey({ userId: user, ip })).toBe(
      reportSenderKey({ userId: user, ip: "198.51.100.9" }),
    );
    expect(reportSenderKey({ userId: user, ip })).not.toBe(reportSenderKey({ userId: null, ip }));
  });
  it("counts signed-out visitors by IP, separately from the calendar feed key", () => {
    expect(reportSenderKey({ userId: null, ip })).toBe(reportSenderKey({ userId: null, ip }));
    expect(reportSenderKey({ userId: null, ip })).not.toBe(
      reportSenderKey({ userId: null, ip: "203.0.113.8" }),
    );
    expect(reportSenderKey({ userId: null, ip })).not.toBe(clientKey(ip));
  });
  it("tells the sender when the allowance starts again (next UTC midnight)", () => {
    expect(secondsUntilUtcMidnight(new Date("2026-12-11T23:59:00Z"))).toBe(60);
    expect(secondsUntilUtcMidnight(new Date("2026-12-11T00:00:00Z"))).toBe(86400);
  });
});
