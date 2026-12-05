"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { IosInstallSteps } from "@/components/pwa/install-app";
import {
  currentSubscription,
  pushSupport,
  turnOnPush,
  type PushSupport,
  type TurnOnResult,
} from "@/lib/pwa/push-client";

export type Device = {
  id: string;
  label: string;
  enabled: boolean;
  added: string;
  /** Only used in this browser to recognise "this device"; never shown. */
  endpoint: string;
};

type Props = {
  devices: Device[];
  setDeviceEnabled: (formData: FormData) => Promise<void>;
  removeDevice: (formData: FormData) => Promise<void>;
};

const TURN_ON_ERRORS: Partial<Record<TurnOnResult, string>> = {
  denied:
    "Notifications are blocked for this site. Allow them in your browser's site settings, then try again.",
  unsupported: "This browser can't show notifications.",
  too_many_devices: "You have 20 devices already. Remove one below first.",
  rate_limited: "Too many tries. Please wait a while and try again.",
  worker_failed: "The app's background helper couldn't start. Reload the page and try again.",
  push_service:
    'Your browser couldn\'t reach its notification service. Check your internet, VPN or firewall. In Brave, turn on "Use Google services for push messaging" (brave://settings/privacy).',
  signed_out: "You were signed out. Please log in again.",
  error: "Something went wrong. Please try again.",
};

const button =
  "rounded-md border border-zinc-300 px-3 py-1 text-sm hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-900";

/** 7.2 + 7.4 Notifications on this device, and every device you have turned them on for. */
export function PushSettings({ devices, setDeviceEnabled, removeDevice }: Props) {
  const router = useRouter();
  const [support, setSupport] = useState<PushSupport | "loading">("loading");
  const [thisEndpoint, setThisEndpoint] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    void currentSubscription().then((sub) => {
      if (!active) return;
      setThisEndpoint(sub?.endpoint ?? null);
      setSupport(pushSupport());
    });
    return () => {
      active = false;
    };
  }, [devices]);

  const thisDevice = devices.find((d) => d.endpoint === thisEndpoint) ?? null;

  function turnOn() {
    setMessage(null);
    startTransition(async () => {
      const result = await turnOnPush();
      if (result === "saved") router.refresh();
      else setMessage(TURN_ON_ERRORS[result] ?? TURN_ON_ERRORS.error ?? null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <h3 className="font-medium">This device</h3>
        {support === "loading" ? (
          <p className="text-sm text-zinc-500">Checking…</p>
        ) : support === "ios-install-first" ? (
          <IosInstallSteps />
        ) : support === "unsupported" ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            This browser can&apos;t show notifications. Reminders still appear in your Reminders
            list.
          </p>
        ) : support === "denied" ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{TURN_ON_ERRORS.denied}</p>
        ) : thisDevice?.enabled ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-emerald-700 dark:text-emerald-400">
              Notifications are on for this device.
            </p>
            <form action={setDeviceEnabled}>
              <input type="hidden" name="id" value={thisDevice.id} />
              <input type="hidden" name="enabled" value="false" />
              <button type="submit" className={button}>
                Turn off
              </button>
            </form>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Get a notification on this device when a reminder is due. Reminders always appear in
              your Reminders list too.
            </p>
            <button
              type="button"
              onClick={turnOn}
              disabled={pending}
              className="self-start rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              {pending ? "Turning on…" : "Turn on notifications"}
            </button>
          </div>
        )}
        {message && (
          <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-400">
            {message}
          </p>
        )}
      </div>

      <div>
        <h3 className="font-medium">Your devices</h3>
        {devices.length === 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            No devices yet. Turn on notifications above on each device you use.
          </p>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {devices.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div>
                  <p className="text-sm font-medium">
                    {d.label || "Unknown device"}
                    {d.id === thisDevice?.id && (
                      <span className="ml-2 rounded-full border border-zinc-300 px-2 text-xs dark:border-zinc-700">
                        This device
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-zinc-500">
                    {d.enabled ? "On" : "Off"} · added {d.added}
                  </p>
                </div>
                <div className="flex gap-2">
                  <form action={setDeviceEnabled}>
                    <input type="hidden" name="id" value={d.id} />
                    <input type="hidden" name="enabled" value={d.enabled ? "false" : "true"} />
                    <button type="submit" className={button}>
                      {d.enabled ? "Turn off" : "Turn on"}
                    </button>
                  </form>
                  <form action={removeDevice}>
                    <input type="hidden" name="id" value={d.id} />
                    <ConfirmSubmitButton confirmMessage="Remove this device? It will stop getting notifications.">
                      Remove
                    </ConfirmSubmitButton>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
