import * as Sentry from "@sentry/nextjs";
import { eventType } from "inngest";
import { z } from "zod";

import { inngest } from "@/inngest/client";
import { logEvent } from "@/lib/monitoring/log";
import { scrubText } from "@/lib/monitoring/scrub";

/**
 * 10.3 Inngest catches errors thrown inside steps and retries them, so they never reach
 * Next.js' error hook. When a function has used up ALL its retries, Inngest sends
 * `inngest/function.failed`; this function reports it to Sentry (one issue per function,
 * ids only) and to the server log. Retries that later succeed are not reported (free tier:
 * about 5,000 errors a month).
 */
const functionFailed = eventType("inngest/function.failed");

const failureData = z.object({
  function_id: z.string(),
  run_id: z.string(),
  error: z.object({ name: z.string().optional(), message: z.string().optional() }).loose(),
});

/** Inngest prefixes function ids with the app id ("syncora-deliver-reminder"). */
export function shortFunctionId(functionId: string): string {
  return functionId.replace(/^syncora-/, "");
}

export const reportFunctionFailure = inngest.createFunction(
  { id: "report-function-failure", triggers: [functionFailed], retries: 2 },
  async ({ event }) => {
    const parsed = failureData.safeParse(event.data);
    if (!parsed.success) return { reported: false };
    const { function_id, run_id, error } = parsed.data;
    const fn = shortFunctionId(function_id);
    // Never report our own failures (that could loop).
    if (fn === "report-function-failure") return { reported: false };

    const message = scrubText(error.message ?? "unknown error").slice(0, 300);
    logEvent("error", "inngest function failed", { function: fn, runId: run_id, error: message });

    const err = new Error(`${fn}: ${message}`);
    err.name = error.name ? scrubText(error.name).slice(0, 80) : "InngestFunctionFailed";
    Sentry.captureException(err, {
      tags: { source: "inngest", inngest_function: fn },
      fingerprint: ["inngest-function-failed", fn, message],
    });
    await Sentry.flush(3000);
    return { reported: true, function: fn };
  },
);

/** 10.3 Checkpoint helper: a deliberate failure that must show up in Sentry. */
export const sentryTest = eventType("syncora/test.sentry");

export const sentryTestFunction = inngest.createFunction(
  { id: "test-sentry-error", triggers: [sentryTest], retries: 0 },
  async () => {
    throw new Error("SYNCORA deliberate test error (Inngest)");
  },
);

export const monitoringFunctions = [reportFunctionFailure, sentryTestFunction];
