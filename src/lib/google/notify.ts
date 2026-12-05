import "server-only";

import { googleCalendarSync, inngest } from "@/inngest/client";

/**
 * Ask for a Google Calendar sync of these users (after done/undo, joining or leaving a group,
 * connecting). Users without a connection are skipped by the sync itself. Like
 * notifyEventChanged, a failure here must not break the user's action: the daily sync
 * catches anything missed.
 */
export async function requestGoogleCalendarSync(userIds: string[]): Promise<void> {
  if (userIds.length === 0) return;
  try {
    await inngest.send(userIds.map((userId) => googleCalendarSync.create({ userId })));
  } catch {
    // Intentionally ignored (see above).
  }
}
