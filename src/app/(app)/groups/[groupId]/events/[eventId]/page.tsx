import { DateTime } from "luxon";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { Countdown } from "@/components/events/countdown";
import { EventForm } from "@/components/events/event-form";
import { EventUpdates, type EventUpdateView } from "@/components/events/event-updates";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { getCurrentUser } from "@/lib/auth/current-user";
import { buildStatus, NUDGE_MESSAGES } from "@/lib/events/status";
import { categoryLabel } from "@/lib/events/templates";
import { canManageEvent } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { getMyTimezone } from "@/lib/profiles/queries";
import { availableSnoozes, SNOOZE_MESSAGES } from "@/lib/reminders/snooze";
import { formatInZone, formatOffset, reminderTime, toLocalInputValue } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { UPDATE_MESSAGES } from "@/lib/updates/text";
import { uuidSchema } from "@/lib/validation/groups";

import { cancelSnooze, deleteEvent, snoozeReminders, updateEvent } from "./actions";
import { StatusPanel } from "./status-panel";
import {
  deleteReply,
  deleteUpdate,
  editReply,
  editUpdate,
  postUpdate,
  reactToReply,
  reactToUpdate,
  replyToUpdate,
} from "./update-actions";

export const metadata: Metadata = { title: "Event · SYNCORA" };

/**
 * Event page: deadline in the viewer's timezone and countdown (4.3), who has finished, done,
 * nudge and assignments (5.1-5.4), reminder rules (4.5), edit/delete (4.4), live updates (5.5),
 * Event Updates (9A).
 */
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
      "id, group_id, title, description, category, deadline_at, created_by, updated_at, groups(name), creator:profiles!events_created_by_fkey(display_name), reminder_rules(offset_minutes, escalation_level)",
    )
    .eq("id", eventId.data)
    .eq("group_id", groupId.data)
    .maybeSingle();
  if (error) throw new Error("Could not load the event.");
  if (!event) notFound();

  const [role, timezone, members, completions, assignments, nudges, snooze, updates] =
    await Promise.all([
      getMyRole(supabase, event.group_id, user.id),
      getMyTimezone(supabase, user.id),
      supabase
        .from("memberships")
        .select("user_id, role, profiles(display_name)")
        .eq("group_id", event.group_id),
      supabase.from("completions").select("user_id, done_at").eq("event_id", event.id),
      supabase.from("event_assignments").select("user_id, note").eq("event_id", event.id),
      // RLS: you only see nudges you sent or received; keep the ones sent to you.
      supabase
        .from("nudges")
        .select("id, created_at, sender:profiles!nudges_from_user_fkey(display_name)")
        .eq("event_id", event.id)
        .eq("to_user", user.id)
        .order("created_at", { ascending: false })
        .limit(3),
      // 9.3 RLS: only your own snooze.
      supabase
        .from("snoozes")
        .select("until")
        .eq("event_id", event.id)
        .eq("user_id", user.id)
        .is("delivered_at", null)
        .maybeSingle(),
      // 9A RLS: members only, and only while the deadline has not passed. Newest first.
      supabase
        .from("event_updates")
        .select(
          "id, author_id, body, created_at, edited_at, author:profiles!event_updates_author_id_fkey(display_name), event_update_replies(id, author_id, body, created_at, edited_at, author:profiles!event_update_replies_author_id_fkey(display_name), event_update_reply_reactions(user_id, reaction)), event_update_reactions(user_id, reaction)",
        )
        .eq("event_id", event.id)
        .order("created_at", { ascending: false })
        .limit(50),
    ]);
  if (!role) notFound();
  const canManage = canManageEvent(role, event.created_by === user.id);

  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";
  const rules = [...event.reminder_rules].sort((a, b) => b.offset_minutes - a.offset_minutes);
  const isPast = DateTime.fromISO(event.deadline_at) <= now;
  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  const nudgeKey = Array.isArray(query.nudge) ? query.nudge[0] : query.nudge;
  const nudgeMessage = nudgeKey ? (NUDGE_MESSAGES[nudgeKey] ?? "Couldn't send the nudge.") : null;
  const snoozeKey = Array.isArray(query.snooze) ? query.snooze[0] : query.snooze;
  const snoozeMessage = snoozeKey ? (SNOOZE_MESSAGES[snoozeKey] ?? null) : null;
  const typeLabel = categoryLabel(event.category);
  const chosenRules = rules.filter((r) => r.escalation_level === 0);
  const escalates = rules.some((r) => r.escalation_level > 0);

  const status = buildStatus(
    (members.data ?? []).map((m) => ({
      user_id: m.user_id,
      name: m.profiles?.display_name || "Unnamed member",
    })),
    completions.data ?? [],
    assignments.data ?? [],
  );
  const meDone = status.rows.some((r) => r.userId === user.id && r.done);
  const myNudges = meDone ? [] : (nudges.data ?? []);
  const mySnooze = snooze.data && DateTime.fromISO(snooze.data.until) > now ? snooze.data : null;
  const snoozeChoices = meDone || isPast ? [] : availableSnoozes(event.deadline_at, timezone, now);

  // 9A Event Updates.
  if (updates.error) throw new Error("Could not load the updates.");
  const roles = Object.fromEntries((members.data ?? []).map((m) => [m.user_id, m.role]));
  const updateKey = Array.isArray(query.update) ? query.update[0] : query.update;
  const updateMessage = updateKey ? (UPDATE_MESSAGES[updateKey] ?? null) : null;
  const updateViews: EventUpdateView[] = (updates.data ?? []).map((u) => ({
    id: u.id,
    authorId: u.author_id,
    authorName: u.author?.display_name || "Former member",
    body: u.body,
    createdAt: u.created_at,
    edited: !!u.edited_at,
    replies: [...u.event_update_replies]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((r) => ({
        id: r.id,
        authorId: r.author_id,
        authorName: r.author?.display_name || "Former member",
        body: r.body,
        createdAt: r.created_at,
        edited: !!r.edited_at,
        reactions: r.event_update_reply_reactions.map((x) => ({
          userId: x.user_id,
          reaction: x.reaction,
        })),
      })),
    reactions: u.event_update_reactions.map((r) => ({ userId: r.user_id, reaction: r.reaction })),
  }));

  return (
    <section className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <LiveGroupRefresh groupId={event.group_id} />
      <div>
        <Link href={`/groups/${event.group_id}`} className="text-sm text-zinc-500 hover:underline">
          ← {event.groups?.name ?? "Group"}
        </Link>
        <h1 className="mt-1 text-2xl font-semibold break-words">{event.title}</h1>
        {typeLabel && (
          <span className="mt-1 inline-block rounded-full bg-sky-100 px-2 py-0.5 text-xs text-sky-900 dark:bg-sky-900 dark:text-sky-100">
            {typeLabel}
          </span>
        )}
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

      {myNudges.length > 0 && (
        <p
          role="status"
          className="rounded-md border border-sky-300 bg-sky-50 p-3 text-sm text-sky-900 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100"
        >
          👋 {myNudges[0]?.sender?.display_name || "Someone"} nudged you{" "}
          {formatRelative(myNudges[0]?.created_at ?? nowIso)}. Mark it done when you&apos;ve
          finished.
        </p>
      )}
      {nudgeMessage && (
        <p role="status" className="text-sm text-zinc-700 dark:text-zinc-300">
          {nudgeMessage}
        </p>
      )}
      {snoozeMessage && (
        <p role="status" className="text-sm text-zinc-700 dark:text-zinc-300">
          {snoozeMessage}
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

      {isPast ? (
        <p className="text-sm text-zinc-500">
          This event is over, so its updates have been removed.
        </p>
      ) : (
        <EventUpdates
          groupId={event.group_id}
          eventId={event.id}
          meId={user.id}
          myRole={role}
          roles={roles}
          updates={updateViews}
          message={updateMessage}
          actions={{
            postUpdate,
            editUpdate,
            deleteUpdate,
            replyToUpdate,
            editReply,
            deleteReply,
            reactToUpdate,
            reactToReply,
          }}
        />
      )}

      <StatusPanel
        groupId={event.group_id}
        eventId={event.id}
        meId={user.id}
        rows={status.rows}
        doneCount={status.doneCount}
        total={status.total}
        canManage={canManage}
        isPast={isPast}
      />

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
                  {r.escalation_level > 0 && (
                    <span className="ml-1 text-amber-700 dark:text-amber-400">
                      {r.escalation_level >= 2 ? "urgent" : "escalation"}
                    </span>
                  )}
                  {at.passed && " (already passed)"}
                </li>
              );
            })}
          </ul>
        )}
        {escalates && (
          <p className="text-xs text-zinc-500">
            Escalation reminders only go to people who haven&apos;t marked it done.
          </p>
        )}

        {mySnooze ? (
          <form action={cancelSnooze} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <input type="hidden" name="groupId" value={event.group_id} />
            <input type="hidden" name="eventId" value={event.id} />
            <span>Your reminders are snoozed until {formatInZone(mySnooze.until, timezone)}.</span>
            <button
              type="submit"
              className="rounded-md border border-zinc-300 px-2 py-0.5 dark:border-zinc-700"
            >
              Cancel snooze
            </button>
          </form>
        ) : (
          snoozeChoices.length > 0 && (
            <form
              action={snoozeReminders}
              className="mt-2 flex flex-wrap items-center gap-2 text-sm"
            >
              <input type="hidden" name="groupId" value={event.group_id} />
              <input type="hidden" name="eventId" value={event.id} />
              <span className="text-zinc-600 dark:text-zinc-400">Snooze my reminders:</span>
              {snoozeChoices.map((c) => (
                <button
                  key={c.option}
                  type="submit"
                  name="option"
                  value={c.option}
                  className="rounded-md border border-zinc-300 px-2 py-0.5 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
                >
                  {c.label}
                </button>
              ))}
            </form>
          )
        )}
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
                  offsets: chosenRules.map((r) => r.offset_minutes),
                  category: event.category,
                  escalate: escalates,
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
