/**
 * Browser-side push helpers (7.2). Permission is only ever asked from a button click
 * (rules.md §12); nothing here runs on page load.
 */
import { publicEnv } from "@/lib/env";

export type PushSupport =
  | "unsupported" // this browser can't do web push
  | "ios-install-first" // iPhone/iPad: only works from the home-screen app
  | "denied" // the user blocked notifications for this site
  | "ok";

export function isIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac with touch.
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export function isStandalone(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function pushSupport(): PushSupport {
  const capable =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (isIos() && !isStandalone()) return "ios-install-first";
  if (!capable) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return "ok";
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return await navigator.serviceWorker.ready;
  } catch (error) {
    logFailure("service worker", error);
    return null;
  }
}

/** The subscription this browser holds right now (null if none). */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg ? reg.pushManager.getSubscription() : null;
}

function applicationServerKey(): Uint8Array<ArrayBuffer> {
  const base64 = publicEnv.NEXT_PUBLIC_VAPID_PUBLIC_KEY.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export type TurnOnResult =
  | "saved"
  | "denied"
  | "unsupported"
  | "too_many_devices"
  | "rate_limited"
  | "worker_failed" // the service worker could not start
  | "push_service" // the browser's own push service refused or could not be reached
  | "signed_out"
  | "error";

/** Shows the browser's own reason in the console (no keys or endpoints in it). */
function logFailure(step: string, error: unknown) {
  const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  console.warn(`[push] ${step} failed: ${detail}`);
}

/** "Turn on notifications": ask permission, subscribe this browser, save it on the server. */
export async function turnOnPush(): Promise<TurnOnResult> {
  if (pushSupport() === "unsupported" || pushSupport() === "ios-install-first") {
    return "unsupported";
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  const reg = await registerServiceWorker();
  if (!reg) return "worker_failed";
  const options = { userVisibleOnly: true, applicationServerKey: applicationServerKey() };
  let subscription: PushSubscription;
  try {
    subscription = await reg.pushManager.subscribe(options);
  } catch (first) {
    // An old subscription made with a different key blocks a new one: replace it.
    const existing = await reg.pushManager.getSubscription();
    if (!existing) {
      logFailure("subscribe", first);
      return "push_service";
    }
    await existing.unsubscribe();
    try {
      subscription = await reg.pushManager.subscribe(options);
    } catch (second) {
      logFailure("subscribe", second);
      return "push_service";
    }
  }

  const res = await fetch("/api/push", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ mode: "on", subscription: subscription.toJSON() }),
  }).catch((e: unknown) => {
    logFailure("save", e);
    return null;
  });
  if (!res) return "error";
  if (res.status === 401 || res.redirected) return "signed_out";
  const { status } = (await res.json().catch(() => ({}))) as { status?: string };
  if (status === "saved" || status === "too_many_devices" || status === "rate_limited") {
    return status;
  }
  logFailure("save", new Error(`HTTP ${res.status} ${status ?? ""}`.trim()));
  return "error";
}

/**
 * Forget this device: remove it on the server and unsubscribe the browser. Used on log out,
 * so the next person on a shared computer doesn't get your reminders. Never takes longer
 * than `timeoutMs`.
 */
export async function forgetThisDevice(timeoutMs = 3000): Promise<void> {
  const work = (async () => {
    const subscription = await currentSubscription();
    if (!subscription) return;
    await fetch("/api/push", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ endpoint: subscription.endpoint }),
    }).catch(() => null);
    await subscription.unsubscribe().catch(() => false);
  })().catch(() => undefined);
  await Promise.race([work, new Promise((resolve) => setTimeout(resolve, timeoutMs))]);
}
