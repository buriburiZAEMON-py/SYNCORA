import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { safeNextPath } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/server";

import { LoginButton } from "./login-button";

export const metadata: Metadata = { title: "Log in · SYNCORA" };

const ERROR_MESSAGES = {
  signups_closed: "New signups are closed right now. Existing accounts can still log in.",
  auth_failed: "Sign-in didn't complete. Please try again.",
} as const;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const next = safeNextPath(first(params.next));
  const errorKey = first(params.error);
  const errorMessage =
    errorKey && errorKey in ERROR_MESSAGES
      ? ERROR_MESSAGES[errorKey as keyof typeof ERROR_MESSAGES]
      : null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect(next);

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col items-center justify-center gap-6 p-6 text-center">
      <div>
        <h1 className="text-3xl font-bold tracking-widest">SYNCORA</h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          Never miss an important date, together.
        </p>
      </div>
      {next.startsWith("/join/") && !errorMessage && (
        <p className="w-full rounded-lg border border-zinc-200 p-3 text-sm dark:border-zinc-800">
          Log in to join the group you were invited to.
        </p>
      )}
      {errorMessage && (
        <p
          role="alert"
          className="w-full rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          {errorMessage}
        </p>
      )}
      <LoginButton next={next} />
      <p className="text-xs text-zinc-500">Google login only. No passwords.</p>
    </main>
  );
}
