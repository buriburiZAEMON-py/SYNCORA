import { randomBytes } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { decodeFlow, encodeFlow, sameState } from "@/lib/google/flow-cookie";
import { buildGoogleEvent, googleEventId } from "@/lib/google/event-body";
import {
  buildAuthUrl,
  createPkce,
  GOOGLE_CALENDAR_SCOPE,
  verifiedEmailFromIdToken,
} from "@/lib/google/oauth";
import { decryptToken, encryptToken } from "@/lib/google/token-crypto";
import type { IcsEvent } from "@/lib/ics/calendar";

// ---- fakes for the sync test (database, secrets, server-only marker) --------------------
const KEY = randomBytes(32).toString("base64url");
const USER = "6f1c2b8e-3c1d-4a5b-9e2f-1a2b3c4d5e6f";
const db = {
  link: null as null | Record<string, unknown>,
  rows: [] as Record<string, unknown>[],
  profile: { timezone: "Asia/Kolkata" },
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env.server", () => ({
  getGoogleEnv: () => ({
    GOOGLE_CLIENT_ID: "123-abc.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "GOCSPX-testsecretvalue123",
    GOOGLE_TOKEN_ENCRYPTION_KEY: KEY,
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => ({
          data: table === "profiles" ? db.profile : db.link,
          error: null,
        }),
        update: (fields: Record<string, unknown>) => {
          if (table === "google_calendar_links" && db.link) Object.assign(db.link, fields);
          return { eq: async () => ({ error: null }) };
        },
      };
      return query;
    },
    rpc: async () => ({ data: db.rows, error: null }),
  }),
}));

const event = (over: Partial<IcsEvent> = {}): IcsEvent => ({
  id: "11111111-2222-4333-8444-555555555555",
  groupId: "99999999-2222-4333-8444-555555555555",
  groupName: "Study",
  title: "Essay",
  description: "",
  deadlineAt: "2026-12-10T18:30:00.000Z",
  sequence: 0,
  updatedAt: "2026-12-04T09:15:00.000Z",
  offsets: [60, 1440],
  ...over,
});

describe("stored token encryption (rules.md §13)", () => {
  it("round-trips for the same user and key", () => {
    const sealed = encryptToken("1//refresh-token", USER, KEY);
    expect(sealed).toMatch(/^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    expect(sealed).not.toContain("refresh-token");
    expect(decryptToken(sealed, USER, KEY)).toBe("1//refresh-token");
    expect(encryptToken("1//refresh-token", USER, KEY)).not.toBe(sealed); // fresh IV
  });

  it("refuses another user's row, another key, a changed value or a shortened tag", () => {
    const sealed = encryptToken("1//refresh-token", USER, KEY);
    const other = "00000000-0000-4000-8000-000000000000";
    expect(() => decryptToken(sealed, other, KEY)).toThrow();
    expect(() => decryptToken(sealed, USER, randomBytes(32).toString("base64url"))).toThrow();
    const [v, iv, tag, data] = sealed.split(".") as [string, string, string, string];
    const flipped = Buffer.from(data, "base64url");
    flipped[0] = (flipped[0] ?? 0) ^ 1;
    expect(() =>
      decryptToken([v, iv, tag, flipped.toString("base64url")].join("."), USER, KEY),
    ).toThrow();
    const shortTag = Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url");
    expect(() => decryptToken([v, iv, shortTag, data].join("."), USER, KEY)).toThrow();
  });
});

describe("Google consent link (8.3)", () => {
  it("asks only for SYNCORA's own calendar, offline access, PKCE and the login account", () => {
    const { challenge } = createPkce();
    const url = new URL(
      buildAuthUrl({
        clientId: "123-abc.apps.googleusercontent.com",
        redirectUri: "http://localhost:3000/api/google-calendar/callback",
        state: "s",
        codeChallenge: challenge,
        loginHint: "me@example.com",
      }),
    );
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    const p = url.searchParams;
    expect(p.get("scope")).toBe(`openid email ${GOOGLE_CALENDAR_SCOPE}`);
    expect(p.get("scope")).not.toMatch(/auth\/calendar(\s|$)/); // never full calendar access
    expect(p.get("access_type")).toBe("offline");
    expect(p.get("code_challenge_method")).toBe("S256");
    expect(p.get("code_challenge")).toBe(challenge);
    expect(p.get("login_hint")).toBe("me@example.com");
  });

  it("PKCE challenge is the SHA-256 of the verifier", async () => {
    const { verifier, challenge } = createPkce();
    const { createHash } = await import("node:crypto");
    expect(challenge).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });
});

describe("which Google account came back", () => {
  const CLIENT = "123-abc.apps.googleusercontent.com";
  const idToken = (claims: Record<string, unknown>) =>
    `x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
  const good = {
    iss: "https://accounts.google.com",
    aud: CLIENT,
    email: "Me@Example.com",
    email_verified: true,
  };

  it("reads a verified email for this app", () => {
    expect(verifiedEmailFromIdToken(idToken(good), CLIENT)).toBe("me@example.com");
  });
  it.each([
    ["another app", { ...good, aud: "999-x.apps.googleusercontent.com" }],
    ["another issuer", { ...good, iss: "https://evil.example" }],
    ["an unverified email", { ...good, email_verified: false }],
    ["no email", { ...good, email: undefined }],
  ])("refuses a token for %s", (_, claims) => {
    expect(verifiedEmailFromIdToken(idToken(claims), CLIENT)).toBeNull();
  });
  it("refuses garbage", () => {
    expect(verifiedEmailFromIdToken("not-a-token", CLIENT)).toBeNull();
  });
});

describe("connection cookie (state + PKCE)", () => {
  const flow = {
    state: randomBytes(32).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
    userId: USER,
  };
  it("round-trips and rejects junk", () => {
    expect(decodeFlow(encodeFlow(flow))).toEqual(flow);
    expect(decodeFlow(undefined)).toBeNull();
    expect(decodeFlow("garbage")).toBeNull();
    expect(
      decodeFlow(Buffer.from(JSON.stringify({ ...flow, userId: "x" })).toString("base64url")),
    ).toBeNull();
  });
  it("state must match exactly", () => {
    expect(sameState(flow.state, flow.state)).toBe(true);
    expect(sameState(randomBytes(32).toString("base64url"), flow.state)).toBe(false);
    expect(sameState(null, flow.state)).toBe(false);
    expect(sameState("short", flow.state)).toBe(false);
  });
});

describe("a deadline in Google Calendar", () => {
  it("has a fixed id from the SYNCORA id (no duplicates on retries)", () => {
    expect(googleEventId("11111111-2222-4333-8444-555555555555")).toBe(
      "11111111222243338444555555555555",
    );
    expect(() => googleEventId("not-a-uuid")).toThrow();
  });

  it("is a free, zero-length entry at the deadline with a link back", () => {
    const b = buildGoogleEvent(event(), "http://localhost:3000");
    expect(b.start).toEqual({ dateTime: "2026-12-10T18:30:00.000Z" });
    expect(b.end).toEqual(b.start);
    expect(b.transparency).toBe("transparent");
    expect(b.source.url).toBe(
      "http://localhost:3000/groups/99999999-2222-4333-8444-555555555555/events/11111111-2222-4333-8444-555555555555",
    );
    expect(b.description).toContain("Group: Study");
  });

  it("has popup reminders: at most 5, the ones closest to the deadline, max 4 weeks", () => {
    const b = buildGoogleEvent(
      event({ offsets: [50000, 10080, 1440, 120, 60, 15, 15, 0] }),
      "http://x",
    );
    expect(b.reminders.overrides.map((o) => o.minutes)).toEqual([0, 15, 60, 120, 1440]);
    expect(b.reminders.useDefault).toBe(false);
  });

  it("done: a tick and no reminders", () => {
    const b = buildGoogleEvent(event({ done: true }), "http://x");
    expect(b.summary).toBe("✓ Essay");
    expect(b.reminders.overrides).toEqual([]);
  });

  it("its fingerprint is stable and changes when the content changes", () => {
    const h = (e: IcsEvent) =>
      buildGoogleEvent(e, "http://x").extendedProperties.private.syncoraHash;
    expect(h(event())).toBe(h(event()));
    expect(h(event({ title: "Essay v2" }))).not.toBe(h(event()));
    expect(h(event({ done: true }))).not.toBe(h(event()));
    expect(h(event({ deadlineAt: "2026-12-11T18:30:00.000Z" }))).not.toBe(h(event()));
  });
});

// ---- the sync, against an in-memory fake Google ----------------------------------------
type Fake = {
  calendars: Map<string, Map<string, { body: Record<string, unknown>; deleted: boolean }>>;
  calls: string[];
  tokenError: string | null;
};

function fakeGoogle(): Fake {
  const fake: Fake = { calendars: new Map(), calls: [], tokenError: null };
  let made = 0;
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const method = init.method ?? "GET";
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "content-type": "application/json" },
      });
    if (url.host === "oauth2.googleapis.com") {
      fake.calls.push(`${method} token`);
      return fake.tokenError
        ? json(400, { error: fake.tokenError })
        : json(200, { access_token: "at" });
    }
    const path = decodeURIComponent(url.pathname.replace("/calendar/v3", ""));
    fake.calls.push(`${method} ${path}`);
    if (method === "POST" && path === "/calendars") {
      const id = `cal${++made}@group.calendar.google.com`;
      fake.calendars.set(id, new Map());
      return json(200, { id });
    }
    const m = /^\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(path);
    const cal = m ? fake.calendars.get(m[1] ?? "") : undefined;
    if (!m || !cal) return json(404, { error: { errors: [{ reason: "notFound" }] } });
    const id = m[2];
    const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (method === "GET") {
      const items = [...cal.entries()]
        .filter(([, e]) => !e.deleted)
        .map(([eid, e]) => ({ id: eid, extendedProperties: e.body.extendedProperties }));
      return json(200, { items });
    }
    if (method === "PUT" && id) {
      if (!cal.has(id)) return json(404, { error: { errors: [{ reason: "notFound" }] } });
      cal.set(id, { body, deleted: false });
      return json(200, body);
    }
    if (method === "POST") {
      if (cal.has(String(body.id)))
        return json(409, { error: { errors: [{ reason: "duplicate" }] } });
      cal.set(String(body.id), { body, deleted: false });
      return json(200, body);
    }
    if (method === "DELETE" && id) {
      const e = cal.get(id);
      if (!e || e.deleted) return json(410, { error: { errors: [{ reason: "deleted" }] } });
      e.deleted = true;
      return new Response(null, { status: 204 });
    }
    return json(400, {});
  });
  return fake;
}

const row = (over: Partial<IcsEvent> = {}) => {
  const e = event(over);
  return {
    event_id: e.id,
    group_id: e.groupId,
    group_name: e.groupName,
    title: e.title,
    description: e.description,
    deadline_at: e.deadlineAt,
    ics_sequence: e.sequence,
    updated_at: e.updatedAt,
    offsets: e.offsets,
    done: e.done ?? false,
  };
};

describe("syncing one user's Google Calendar (8.3)", () => {
  let fake: Fake;
  beforeEach(() => {
    fake = fakeGoogle();
    db.link = {
      calendar_id: null,
      refresh_token_encrypted: encryptToken("1//refresh", USER, KEY),
      status: "active",
      app_url: "http://localhost:3000",
      last_error: "old",
    };
    db.rows = [row(), row({ id: "22222222-2222-4333-8444-555555555555", title: "Quiz" })];
  });
  afterEach(() => vi.unstubAllGlobals());

  it("creates the SYNCORA calendar and writes every deadline", async () => {
    const { syncGoogleCalendar } = await import("@/lib/google/sync");
    expect(await syncGoogleCalendar(USER)).toEqual({
      status: "synced",
      written: 2,
      removed: 0,
      unchanged: 0,
    });
    const cal = fake.calendars.get(String(db.link?.calendar_id));
    expect(cal?.size).toBe(2);
    expect(db.link?.last_error).toBeNull();
    expect(db.link?.last_synced_at).toBeTruthy();
  });

  it("a second run changes nothing (no duplicates)", async () => {
    const { syncGoogleCalendar } = await import("@/lib/google/sync");
    await syncGoogleCalendar(USER);
    fake.calls = [];
    expect(await syncGoogleCalendar(USER)).toEqual({
      status: "synced",
      written: 0,
      removed: 0,
      unchanged: 2,
    });
    expect(fake.calls.filter((c) => c.startsWith("PUT /") || c.startsWith("POST /"))).toEqual([]);
  });

  it("updates edited ones, removes ones that are gone, and brings deleted ones back", async () => {
    const { syncGoogleCalendar } = await import("@/lib/google/sync");
    await syncGoogleCalendar(USER);
    db.rows = [row({ title: "Essay final" })]; // Quiz deleted / left the group
    expect(await syncGoogleCalendar(USER)).toEqual({
      status: "synced",
      written: 1,
      removed: 1,
      unchanged: 0,
    });
    const cal = fake.calendars.get(String(db.link?.calendar_id));
    expect(cal?.get("11111111222243338444555555555555")?.body.summary).toBe("Essay final");
    expect(cal?.get("22222222222243338444555555555555")?.deleted).toBe(true);
    db.rows = [
      row({ title: "Essay final" }),
      row({ id: "22222222-2222-4333-8444-555555555555", title: "Quiz" }),
    ];
    expect((await syncGoogleCalendar(USER)).status).toBe("synced");
    expect(cal?.get("22222222222243338444555555555555")?.deleted).toBe(false);
  });

  it("makes a new calendar if the user deleted SYNCORA's calendar in Google", async () => {
    const { syncGoogleCalendar } = await import("@/lib/google/sync");
    await syncGoogleCalendar(USER);
    const first = String(db.link?.calendar_id);
    fake.calendars.delete(first);
    await syncGoogleCalendar(USER);
    expect(db.link?.calendar_id).not.toBe(first);
    expect(fake.calendars.get(String(db.link?.calendar_id))?.size).toBe(2);
  });

  it("access removed in Google: marks 'needs reconnect' and stops (no retry loop)", async () => {
    const { syncGoogleCalendar } = await import("@/lib/google/sync");
    fake.tokenError = "invalid_grant";
    expect(await syncGoogleCalendar(USER)).toEqual({ status: "needs_reconnect" });
    expect(db.link?.status).toBe("needs_reconnect");
    expect(await syncGoogleCalendar(USER)).toEqual({ status: "not_connected" });
  });

  it("a temporary Google error is recorded (no content) and thrown so Inngest retries", async () => {
    const { syncGoogleCalendar } = await import("@/lib/google/sync");
    fake.tokenError = "temporarily_unavailable";
    await expect(syncGoogleCalendar(USER)).rejects.toThrow();
    expect(db.link?.last_error).toBe("google auth temporarily_unavailable");
    expect(db.link?.status).toBe("active");
  });
});
