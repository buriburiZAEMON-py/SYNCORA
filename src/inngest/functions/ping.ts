import { DateTime } from "luxon";

import { inngest, ping } from "@/inngest/client";

/** 6.1 A harmless test function: proves the app and Inngest can reach each other. */
export const pingFunction = inngest.createFunction(
  { id: "test-ping", triggers: [ping], retries: 0 },
  async ({ step }) => {
    const at = await step.run("say-pong", () => DateTime.utc().toISO());
    return { pong: true, at };
  },
);
