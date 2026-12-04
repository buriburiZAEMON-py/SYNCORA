import { DateTime } from "luxon";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { Countdown } from "@/components/events/countdown";
import { EventForm } from "@/components/events/event-form";
import { getCurrentUser } from "@/lib/auth/current-user";
import { canManageEvent } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { getMyTimezone } from "@/lib/profiles/queries";
import { formatInZone, formatOffset, reminderTime, toLocalInputValue } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { uuidSchema } from "@/lib/validation/groups";

import { deleteEvent, updateEvent } from "./actions";

export const metadata: Metadata = { title: "Event · SYNCORA" };

/** 4.3 Event page: deadline in the viewer's timezone, countdown, reminder rules; edit/delete (4.4). */
export default async function EventPage({
  params,
  searchParams,
}: PageProps<"/groups/[groupId]/events/[eventId]">) {
  const { groupId: rawGroupId, eventId: rawEventId } = await params;
  const query = await searchParams;
  const groupId = uuidSchema.safeParse(rawGroupId);
  const eventId = uuidSchema.safeParse(rawEventId);
  if (!groupId.success || !eventId.success) notFound();

  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  // RLS: only members of the event's group can see it.
  const { data: event, error } = await supabase
    .from("events")
    .select(
      "id, group_id, title, description, deadline_at, created_by, updated_at, groups(name), creator:profiles!events_created_by_fkey(display_name), reminder_rules(offset_minutes)",
    )
    .eq("id", eventId.data)
    .eq("group_id", groupId.data)
    .maybeSingle();
  if (error) throw new Error("Could not load the event.");
  if (!event) notFound();

  const [role, timezone] = await Promise.all([
    getMyRole(supabase, event.group_id, user.id),
    getMyTimezone(supabase, user.id),
  ]);
  if (!role) notFound();
  const canManage = canManageEvent(role, event.created_by === user.id);

  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";
  const rules = [...event.reminder_rules].sort((a, b) => b.offset_minutes - a.offset_minutes);
  const isPast = DateTime.fromISO(event.deadline_at) <= now;
  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;

  return (
    <section className="flex flex-col gap-6">
      <div>
        <Link href={`/groups/${event.group_id}`} className="text-sm text-zinc-500 hover:underline">
          ← {event.groups?.name ?? "Group"}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold break-words">{event.title}</h1>
        <p className="text-xs text-zinc-500">
          Added by {event.creator?.display_name || "a former member"} · updated{" "}
          {formatRelative(event.updated_at)}
        </p>
      </div>

      {errorKey === "forbidden" && (
        <p
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          Only the event&apos;s creator and group admins can change this event.
        </p>
      )}

      <div className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <p className="text-sm text-zinc-500">{isPast ? "Deadline was" : "Deadline"}</p>
        <p className="text-lg font-semibold">{formatInZone(event.deadline_at, timezone)}</p>
        <p className="text-xs text-zinc-500">Your timezone: {timezone}</p>
        <p className="mt-2 text-xl font-bold tabular-nums">
          <Countdown deadline={event.deadline_at} nowIso={nowIso} />
        </p>
      </div>

      {event.description && (
        <p className="whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{event.description}</p>
      )}

      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Reminders</h2>
        {rules.length === 0 ? (
          <p className="text-sm text-zinc-500">No reminders for this event.</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {rules.map((r) => {
              const at = reminderTime(event.deadline_at, r.offset_minutes, now);
              return (
                <li key={r.offset_minutes} className={at.passed ? "text-zinc-400" : undefined}>
                  <span className="font-medium">{formatOffset(r.offset_minutes)}</span> ·{" "}
                  {formatInZone(at.iso, timezone)}
                  {at.passed && " (already passed)"}
                </li>
              );
            })}
          </ul>
        )}
        <p className="text-xs text-zinc-500">
          Reminder delivery (push and calendar) is switched on in a later update.
        </p>
      </div>

      {canManage && (
        <>
          <details className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
            <summary className="cursor-pointer font-medium">Edit event</summary>
            <div className="mt-3">
              <EventForm
                action={updateEvent}
                groupId={event.group_id}
                eventId={event.id}
                timezone={timezone}
                defaults={{
                  title: event.title,
                  description: event.description,
                  deadlineLocal: toLocalInputValue(event.deadline_at, timezone),
                  offsets: rules.map((r) => r.offset_minutes),
                }}
                submitLabel="Save changes"
              />
            </div>
          </details>
          <form action={deleteEvent}>
            <input type="hidden" name="groupId" value={event.group_id} />
            <input type="hidden" name="eventId" value={event.id} />
            <ConfirmSubmitButton confirmMessage={`Delete "${event.title}"? This can't be undone.`}>
              Delete event
            </ConfirmSubmitButton>
          </form>
        </>
      )}
    </section>
  );
}
