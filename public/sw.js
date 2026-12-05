/*
 * SYNCORA service worker (rules.md §12): shows push reminders and opens the right page when
 * one is tapped. It caches nothing: every page is per-user and is always loaded fresh.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// The event a notification is about, from its in-app link (/groups/<g>/events/<e>).
const EVENT_PATH = /^\/groups\/[0-9a-f-]{36}\/events\/([0-9a-f-]{36})$/;

// Only in-app paths may be opened (never an outside site).
function safePath(path) {
  return typeof path === "string" && /^\/[A-Za-z0-9/_-]*$/.test(path) && !path.startsWith("//")
    ? path
    : "/notifications";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 120) : "SYNCORA";
  const options = {
    body: typeof data.body === "string" ? data.body.slice(0, 240) : "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    data: { url: safePath(data.url) },
  };
  // Same tag = a repeated push replaces the earlier one instead of stacking.
  if (typeof data.tag === "string" && data.tag) options.tag = data.tag.slice(0, 64);
  // 9.2 Escalated reminder: stays on screen and alerts again even if replacing an older one.
  if (data.urgent === true) {
    options.requireInteraction = true;
    if (options.tag) options.renotify = true;
  }
  // 9.3 Reminders about an event can be snoozed straight from the notification.
  if (data.snooze === true && EVENT_PATH.test(options.data.url)) {
    options.actions = [{ action: "snooze-3h", title: "Snooze 3 hours" }];
  }
  event.waitUntil(self.registration.showNotification(title, options));
});

// 9.3 "Snooze 3 hours" button: snooze on the server (signed-in cookie, same origin).
async function snoozeFromNotification(url) {
  const match = EVENT_PATH.exec(url);
  if (!match) return false;
  try {
    const res = await fetch("/api/snooze", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ eventId: match[1], option: "3h" }),
    });
    const body = await res.json().catch(() => ({}));
    return body.status === "snoozed";
  } catch {
    return false;
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  if (event.action === "snooze-3h") {
    const path = safePath(event.notification.data && event.notification.data.url);
    event.waitUntil(
      snoozeFromNotification(path).then((ok) =>
        ok
          ? self.registration.showNotification("Snoozed for 3 hours", {
              body: "You'll get one reminder then, if you haven't finished.",
              icon: "/icons/icon-192.png",
              badge: "/icons/badge-96.png",
              tag: "snooze-confirm",
              data: { url: path },
            })
          : self.clients.openWindow(new URL(path, self.location.origin).href),
      ),
    );
    return;
  }
  const url = new URL(
    safePath(event.notification.data && event.notification.data.url),
    self.location.origin,
  ).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        await client.focus();
        if ("navigate" in client) {
          try {
            await client.navigate(url);
            return;
          } catch {
            // Not controlled by this worker yet: fall through and open a window.
          }
        }
        break;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// The browser replaced this device's subscription: tell the server (updates the existing
// device only; a device the user removed is never re-created).
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      const old = event.oldSubscription || null;
      let fresh = event.newSubscription || null;
      if (!fresh && old && old.options)
        fresh = await self.registration.pushManager.subscribe(old.options);
      if (!fresh) return;
      await fetch("/api/push", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          mode: "refresh",
          subscription: fresh.toJSON(),
          oldEndpoint: old ? old.endpoint : undefined,
        }),
      });
    })().catch(() => {}),
  );
});
