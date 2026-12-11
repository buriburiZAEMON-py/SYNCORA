"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { ProblemCard } from "@/components/app/problem-card";

/**
 * 10.6 Friendly screen for unexpected errors inside the app frame (the header stays, so people
 * can still move around). Server errors are already reported by instrumentation.ts (they carry a
 * digest); only errors that happened in the browser are reported here, so nothing is counted twice.
 */
export default function AppError({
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
    <ProblemCard
      title="Something went wrong"
      body="This page couldn't be loaded. Please try again in a moment."
    >
      <button type="button" onClick={reset} className="btn btn-primary min-h-10 px-4 text-sm">
        Try again
      </button>
    </ProblemCard>
  );
}
