"use client";

import { useEffect } from "react";

// Loaded here (root layout) so the browser's one-time install offer is captured early.
import "@/lib/pwa/install";
import { registerServiceWorker } from "@/lib/pwa/push-client";

/** 7.1 Registers the service worker on every page. It never asks for any permission. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    void registerServiceWorker();
  }, []);
  return null;
}
