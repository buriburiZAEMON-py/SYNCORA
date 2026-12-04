import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

/**
 * public/sw.js runs in the browser. Here it runs in a sandbox with a fake `self`, so the
 * push and click handlers are tested without a browser.
 */
type Listener = (event: Record<string, unknown>) => void;

function loadWorker(windows: { url: string; navigated?: string; focused?: boolean }[] = []) {
  const listeners = new Map<string, Listener>();
  const shown: { title: string; options: Record<string, unknown> }[] = [];
  const opened: string[] = [];
  const self = {
    location: { origin: "https://syncora.example" },
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: () => undefined,
    registration: {
      showNotification: (title: string, options: Record<string, unknown>) => {
        shown.push({ title, options });
        return Promise.resolve();
      },
    },
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () =>
        Promise.resolve(
          windows.map((w) => ({
            url: w.url,
            focus: () => {
              w.focused = true;
              return Promise.resolve();
            },
            navigate: (u: string) => {
              w.navigated = u;
              return Promise.resolve();
            },
          })),
        ),
      openWindow: (u: string) => {
        opened.push(u);
        return Promise.resolve();
      },
    },
  };
  const code = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
  runInNewContext(code, { self, URL, JSON, fetch: () => Promise.reject(new Error("offline")) });

  async function fire(type: string, event: Record<string, unknown>) {
    let work: Promise<unknown> = Promise.resolve();
    listeners.get(type)?.({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
  }
  return { fire, shown, opened, windows };
}

const pushEvent = (data: unknown) => ({
  data: {
    json: () => {
      if (typeof data === "string") throw new Error("not json");
      return data;
    },
  },
});

describe("service worker: push (7.3)", () => {
  it("shows the reminder with title, text, icon, tag and the event link", async () => {
    const sw = loadWorker();
    await sw.fire(
      "push",
      pushEvent({
        title: "Submit report",
        body: "Due in 15 minutes",
        url: "/groups/g/events/e",
        tag: "reminder-1",
      }),
    );
    expect(sw.shown).toEqual([
      {
        title: "Submit report",
        options: {
          body: "Due in 15 minutes",
          icon: "/icons/icon-192.png",
          badge: "/icons/badge-96.png",
          data: { url: "/groups/g/events/e" },
          tag: "reminder-1",
        },
      },
    ]);
  });

  it.each(["https://evil.example/x", "//evil.example", "javascript:alert(1)", 42])(
    "never keeps an outside link (%s): opens the reminder list instead",
    async (url) => {
      const sw = loadWorker();
      await sw.fire("push", pushEvent({ title: "x", url }));
      expect(sw.shown[0]?.options.data).toEqual({ url: "/notifications" });
    },
  );

  it("still shows something sensible for a broken message", async () => {
    const sw = loadWorker();
    await sw.fire("push", pushEvent("garbage"));
    expect(sw.shown[0]?.title).toBe("SYNCORA");
  });
});

describe("service worker: tapping a notification (7.3)", () => {
  const click = (url: string) => ({
    notification: { data: { url }, close: () => undefined },
  });

  it("opens the event in a new window when the app isn't open", async () => {
    const sw = loadWorker();
    await sw.fire("notificationclick", click("/groups/g/events/e"));
    expect(sw.opened).toEqual(["https://syncora.example/groups/g/events/e"]);
  });

  it("reuses an open SYNCORA window and goes to the event", async () => {
    const sw = loadWorker([{ url: "https://syncora.example/groups" }]);
    await sw.fire("notificationclick", click("/groups/g/events/e"));
    expect(sw.windows[0]?.focused).toBe(true);
    expect(sw.windows[0]?.navigated).toBe("https://syncora.example/groups/g/events/e");
    expect(sw.opened).toEqual([]);
  });

  it("ignores windows of other sites", async () => {
    const sw = loadWorker([{ url: "https://other.example/" }]);
    await sw.fire("notificationclick", click("/groups/g/events/e"));
    expect(sw.windows[0]?.navigated).toBeUndefined();
    expect(sw.opened).toEqual(["https://syncora.example/groups/g/events/e"]);
  });
});
