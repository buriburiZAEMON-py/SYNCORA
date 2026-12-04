"use client";

import { useSyncExternalStore } from "react";

import { installState, promptInstall, subscribeInstall } from "@/lib/pwa/install";
import { isIos, isStandalone } from "@/lib/pwa/push-client";

const noSubscribe = () => () => {};
const deviceKind = () => (isStandalone() ? "standalone" : isIos() ? "ios" : "other");

/** 7.1 Install SYNCORA as an app: a button where the browser supports it, steps on iPhone. */
export function InstallApp() {
  const state = useSyncExternalStore(subscribeInstall, installState, () => "none" as const);
  // Unknown while rendering on the server; read in the browser.
  const env = useSyncExternalStore(noSubscribe, deviceKind, () => "loading" as const);

  if (env === "loading") return null;
  if (env === "standalone" || state === "installed") {
    return (
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        SYNCORA is installed on this device.
      </p>
    );
  }
  if (env === "ios") return <IosInstallSteps />;
  if (state === "available") {
    return (
      <button
        type="button"
        onClick={() => void promptInstall()}
        className="self-start rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
      >
        Install app
      </button>
    );
  }
  return (
    <p className="text-sm text-zinc-600 dark:text-zinc-400">
      To install, use your browser&apos;s menu: &quot;Install app&quot; or &quot;Add to Home
      screen&quot;.
    </p>
  );
}

export function IosInstallSteps() {
  return (
    <div className="text-sm text-zinc-700 dark:text-zinc-300">
      <p>On iPhone and iPad, add SYNCORA to your Home Screen first (needed for notifications):</p>
      <ol className="mt-1 list-decimal pl-5">
        <li>Open this site in Safari.</li>
        <li>
          Tap the <span className="font-medium">Share</span> button.
        </li>
        <li>
          Choose <span className="font-medium">Add to Home Screen</span>, then open SYNCORA from
          your Home Screen.
        </li>
      </ol>
    </div>
  );
}
