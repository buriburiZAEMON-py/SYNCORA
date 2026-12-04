"use client";

import { useState } from "react";

import { createClient } from "@/lib/supabase/browser";

export function LoginButton({ next }: { next: string }) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setPending(true);
    setFailed(false);
    const callback = new URL("/auth/callback", window.location.origin);
    callback.searchParams.set("next", next);
    // Sent once so the profile starts with the user's real timezone instead of UTC.
    callback.searchParams.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);

    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callback.toString() },
    });
    // On success the browser is already navigating to Google; only errors come back here.
    if (error) {
      setPending(false);
      setFailed(true);
    }
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <button
        type="button"
        onClick={signIn}
        disabled={pending}
        className="w-full rounded-lg border-2 border-zinc-900 px-4 py-3 font-semibold transition-colors hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60 dark:border-zinc-100 dark:hover:bg-zinc-900"
      >
        {pending ? "Redirecting to Google…" : "Continue with Google"}
      </button>
      {failed && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          Couldn&apos;t start Google sign-in. Please try again.
        </p>
      )}
    </div>
  );
}
