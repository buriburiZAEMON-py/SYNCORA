"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import "./globals.css";

/**
 * 10.6 Last-resort screen when even the root layout fails. It replaces the whole page, so it
 * brings its own <html> and <body> and keeps to plain styles.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (!error.digest) Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en" className="dark h-full">
      <body className="flex min-h-full flex-col items-center justify-center px-4">
        <main className="panel flex w-full max-w-md flex-col items-center gap-3 p-7 text-center sm:p-9">
          <h1 className="text-2xl font-bold tracking-tight">Something went wrong</h1>
          <p className="text-zinc-400">SYNCORA couldn&apos;t load. Please try again in a moment.</p>
          <button
            type="button"
            onClick={reset}
            className="btn btn-primary mt-2 min-h-10 px-4 text-sm"
          >
            Try again
          </button>
        </main>
      </body>
    </html>
  );
}
