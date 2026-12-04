"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { createClient } from "@/lib/supabase/browser";

const DEBOUNCE_MS = 700;

/**
 * 5.5 Live updates (architecture.md §7.12). Listens on the group's PRIVATE Realtime channel
 * (the database lets only members listen). A message is only a "something changed" signal:
 * we never read data from it, we just re-fetch the page through the server (RLS applies).
 * A burst of changes causes one refresh. Catches up after reconnecting or returning to the tab.
 */
export function LiveGroupRefresh({ groupId }: { groupId: string }) {
  const router = useRouter();

  useEffect(() => {
    const supabase = createClient();
    let timer: number | undefined;
    let subscribedOnce = false;
    let cancelled = false;

    const refreshSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => router.refresh(), DEBOUNCE_MS);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshSoon();
    };

    const channel = supabase.channel(`group:${groupId}`, { config: { private: true } });
    channel.on("broadcast", { event: "changed" }, refreshSoon);

    void (async () => {
      // Private channels are authorized with the user's own session token.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      channel.subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        // First join: the page is already fresh. Later joins = reconnect: catch up.
        if (subscribedOnce) refreshSoon();
        subscribedOnce = true;
      });
    })();

    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [groupId, router]);

  return null;
}
