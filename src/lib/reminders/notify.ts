import "server-only";

import { eventChanged, inngest } from "@/inngest/client";

/**
 * Tell the reminder engine that an event was created, edited or deleted (ids only).
 *
 * Never fails the user's action: the event is already saved. If Inngest can't be reached,
 * the daily planner still schedules the new reminders, and every reminder re-checks the
 * database at send time, so nothing stale is ever delivered.
 */
export async function notifyEventChanged(eventId: string, groupId: string): Promise<void> {
  try {
    await inngest.send(eventChanged.create({ eventId, groupId }));
  } catch {
    // Intentionally ignored (see above). Monitoring is added in Phase 10.
  }
}
