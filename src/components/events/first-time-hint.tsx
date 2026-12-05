"use client";

import { useEffect, useState } from "react";

const KEY = "syncora.hint.mark-done";

/**
 * A one-time hint under Mark as done on the first event page someone opens (declutter pass):
 * shown once per device, no animation, and it goes away for good when dismissed or once you
 * have seen it.
 */
export function FirstTimeHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(KEY)) return;
    localStorage.setItem(KEY, "1");
    // localStorage only exists in the browser, so decide after mount.
    queueMicrotask(() => setShow(true));
  }, []);

  if (!show) return null;
  return (
    <p
      role="note"
      className="flex items-center justify-between gap-2 rounded-xl bg-white/[0.06] py-1 pr-1 pl-3 text-sm text-zinc-300"
    >
      Tap Mark as done when you&apos;ve finished. Your crew sees it right away.
      <button
        type="button"
        aria-label="Dismiss tip"
        onClick={() => setShow(false)}
        className="flex size-10 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
      >
        ✕
      </button>
    </p>
  );
}
