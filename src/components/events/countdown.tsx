"use client";

import { DateTime } from "luxon";
import { useEffect, useState } from "react";

import { formatCountdown } from "@/lib/time/deadline";

/**
 * Live countdown text ("3d 4h left"). The server renders it with its own clock (`nowIso`),
 * then the browser refreshes it every 30 seconds. Display only: reminders never use timers.
 */
export function Countdown({ deadline, nowIso }: { deadline: string; nowIso: string }) {
  const [now, setNow] = useState(() => DateTime.fromISO(nowIso, { zone: "utc" }));

  useEffect(() => {
    const tick = () => setNow(DateTime.utc());
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  return <span suppressHydrationWarning>{formatCountdown(deadline, now)}</span>;
}
