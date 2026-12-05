"use client";

import { useState } from "react";

import { createClient } from "@/lib/supabase/browser";

function GoogleMark() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 48 48">
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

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
    <div className="mt-2 flex w-full flex-col gap-2">
      <button
        type="button"
        onClick={signIn}
        disabled={pending}
        className="flex min-h-12 w-full items-center justify-center gap-3 rounded-full bg-white px-5 py-3.5 text-base font-bold text-[#141418] shadow-lg transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_30px_rgba(0,0,0,0.35)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c6ff3d] disabled:translate-y-0 disabled:opacity-70 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <GoogleMark />
        {pending ? "Redirecting to Google…" : "Continue with Google"}
      </button>
      {failed && (
        <p role="alert" className="text-sm text-[#ffb3b3]">
          Couldn&apos;t start Google sign-in. Please try again.
        </p>
      )}
    </div>
  );
}
