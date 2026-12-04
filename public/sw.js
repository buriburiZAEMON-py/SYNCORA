/*
 * SYNCORA service worker (rules.md §12): shows push reminders and opens the right page when
 * one is tapped. It caches nothing: every page is per-user and is always loaded fresh.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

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
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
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
