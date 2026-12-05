"use client";

import { DateTime } from "luxon";
import { useEffect, useState } from "react";

import { formatCountdown, formatCountdownShort, formatDueIn } from "@/lib/time/deadline";

/**
 * Time left until a deadline. More than a day away it reads calmly ("in 3 days"); in the last
 * day it becomes the live countdown ("4h 15m 42s left", "14m 59s left") that ticks every
 * second (declutter pass, owner decision 2026-12-05). The server renders it with its own clock
 * (`nowIso`), then the browser keeps it current. Display only: reminders never use timers.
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

  const calm = formatDueIn(deadline, now);
  const text =
    calm ?? (short ? formatCountdownShort(deadline, now) : formatCountdown(deadline, now));
  const parts = accentSeconds && !calm ? /^(.*?)(\d+s)( left)$/.exec(text) : null;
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
