"use client";

import { DateTime } from "luxon";
import { useEffect, useState } from "react";

import { formatCountdown, formatCountdownShort } from "@/lib/time/deadline";

/**
 * Live countdown ("3d 4h 15m 42s left", "14m 59s left"). The server renders it with its own clock (`nowIso`),
 * then the browser updates it every second. Display only: reminders never use timers.
 */
export function Countdown({
  deadline,
  nowIso,
  accentSeconds = false,
  short = false,
}: {
  deadline: string;
  nowIso: string;
  /** Big hero countdown: the ticking seconds are lime. */
  accentSeconds?: boolean;
  /** List rows: "4h 58m" (two units, no "left"). */
  short?: boolean;
}) {
  const [now, setNow] = useState(() => DateTime.fromISO(nowIso, { zone: "utc" }));

  useEffect(() => {
    const tick = () => setNow(DateTime.utc());
    tick();
    const id = window.setInterval(tick, 1_000);
    return () => window.clearInterval(id);
  }, []);

  const text = short ? formatCountdownShort(deadline, now) : formatCountdown(deadline, now);
  const parts = accentSeconds ? /^(.*?)(\d+s)( left)$/.exec(text) : null;
  return (
    <span className="tabular-nums" suppressHydrationWarning>
      {parts ? (
        <>
          {parts[1]}
          <span className="text-accent">{parts[2]}</span>
          {parts[3]}
        </>
      ) : (
        text
      )}
    </span>
  );
}
