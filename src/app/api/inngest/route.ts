import { serve } from "inngest/next";

import { inngest } from "@/inngest/client";
import { pingFunction } from "@/inngest/functions/ping";
import { googleCalendarFunctions } from "@/inngest/functions/google-calendar";
import { reminderFunctions } from "@/inngest/functions/reminders";
import { deliverSnoozedReminder } from "@/inngest/functions/snooze";
import { digestFunctions } from "@/inngest/functions/weekly-digest";
import { eventUpdateFunctions } from "@/inngest/functions/event-updates";
import { monitoringFunctions } from "@/inngest/functions/monitoring";

/**
 * The single Inngest endpoint (rules.md §11). Inngest calls it to run functions at their
 * scheduled time. Deployed, every request is verified with INNGEST_SIGNING_KEY by the SDK;
 * unsigned requests are rejected. No login cookie is involved (it's server-to-server).
 */
export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    pingFunction,
    ...reminderFunctions,
    ...googleCalendarFunctions,
    deliverSnoozedReminder,
    ...digestFunctions,
    ...eventUpdateFunctions,
    ...monitoringFunctions,
  ],
});
