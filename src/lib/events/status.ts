/**
 * 5.2 "Who has finished" for one event. Pure, so it is unit-testable.
 * Only current members count: completions of people who left are removed by the database.
 */
export type MemberStatus = {
  userId: string;
  name: string;
  done: boolean;
  doneAt: string | null;
  assigned: boolean;
  note: string;
};

export function buildStatus(
  members: { user_id: string; name: string }[],
  completions: { user_id: string; done_at: string }[],
  assignments: { user_id: string; note: string }[],
): { rows: MemberStatus[]; doneCount: number; total: number } {
  const doneAt = new Map(completions.map((c) => [c.user_id, c.done_at]));
  const notes = new Map(assignments.map((a) => [a.user_id, a.note]));
  const rows = members
    .map((m) => ({
      userId: m.user_id,
      name: m.name,
      done: doneAt.has(m.user_id),
      doneAt: doneAt.get(m.user_id) ?? null,
      assigned: notes.has(m.user_id),
      note: notes.get(m.user_id) ?? "",
    }))
    // Pending first (that's who needs attention), assigned before unassigned, then by name.
    .sort(
      (a, b) =>
        Number(a.done) - Number(b.done) ||
        Number(b.assigned) - Number(a.assigned) ||
        a.name.localeCompare(b.name),
    );
  const doneCount = rows.filter((r) => r.done).length;
  return { rows, doneCount, total: rows.length };
}

export const NUDGE_MESSAGES: Record<string, string> = {
  sent: "Nudge sent.",
  too_soon: "They were already nudged about this in the last 12 hours.",
  already_done: "They have already finished.",
  closed: "The deadline has passed, so nudges are off.",
  rate_limited: "You've sent a lot of nudges. Please wait a while.",
};
