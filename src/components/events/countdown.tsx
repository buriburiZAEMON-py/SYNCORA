"use client";

import { DateTime } from "luxon";
import { useEffect, useState } from "react";

import { formatCountdown } from "@/lib/time/deadline";

/**
 * Live countdown ("3d 4h 15m 42s left", "14m 59s left"). The server renders it with its own clock (`nowIso`),
 * then the browser updates it every second. Display only: reminders never use timers.
 */
export function Countdown({ deadline, nowIso }: { deadline: string; nowIso: string }) {
  const [now, setNow] = useState(() => DateTime.fromISO(nowIso, { zone: "utc" }));

  useEffect(() => {
    const tick = () => setNow(DateTime.utc());
    tick();
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <span className="tabular-nums" suppressHydrationWarning>
      {formatCountdown(deadline, now)}
    </span>
  );
}
