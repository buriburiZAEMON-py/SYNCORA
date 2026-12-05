import { DateTime } from "luxon";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { Countdown } from "@/components/events/countdown";
import { EventForm } from "@/components/events/event-form";
import { EventUpdates, type EventUpdateView } from "@/components/events/event-updates";
import { TiltCard } from "@/components/events/tilt-card";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { getCurrentUser } from "@/lib/auth/current-user";
import { buildStatus, NUDGE_MESSAGES } from "@/lib/events/status";
import { categoryLabel } from "@/lib/events/templates";
import { canManageEvent } from "@/lib/groups/permissions";
import { getMyRole } from "@/lib/groups/queries";
import { avatarFor } from "@/lib/profiles/avatars";
import { getMyTimezone } from "@/lib/profiles/queries";
import { availableSnoozes, SNOOZE_MESSAGES } from "@/lib/reminders/snooze";
import { formatInZone, formatOffset, reminderTime, toLocalInputValue } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { UPDATE_MESSAGES } from "@/lib/updates/text";
import { uuidSchema } from "@/lib/validation/groups";

import {
  cancelSnooze,
  deleteEvent,
  markDone,
  snoozeReminders,
  undoDone,
  updateEvent,
} from "./actions";
import { MarkDoneButton } from "./mark-done-button";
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
  // Ended events are deleted with everything about them (owner decision 2026-12-05). Until
  // the cleanup job runs, send people back to the group instead of showing it.
  if (DateTime.fromISO(event.deadline_at) <= DateTime.utc()) {
    redirect(`/groups/${event.group_id}?error=event_ended`);
  }

  const [role, timezone, members, completions, assignments, nudges, snooze, updates] =
    await Promise.all([
      getMyRole(supabase, event.group_id, user.id),
      getMyTimezone(supabase, user.id),
      supabase
        .from("memberships")
        .select("user_id, role, profiles(display_name, avatar_key)")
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
  const avatarKeys = new Map(
    (members.data ?? []).map((m) => [m.user_id, m.profiles?.avatar_key ?? null]),
  );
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
    <section className="flex flex-col gap-5">
      <LiveGroupRefresh groupId={event.group_id} />
      <Link
        href={`/groups/${event.group_id}`}
        className="-my-2.5 inline-flex min-h-10 items-center self-start text-sm text-zinc-400 hover:text-white"
      >
        ← {event.groups?.name ?? "Group"}
      </Link>

      {errorKey === "forbidden" && (
        <p
          role="alert"
          className="glass rounded-2xl! border-amber-300/40! px-4 py-3 text-sm text-amber-100"
        >
          Only the event&apos;s creator and group admins can change this event.
        </p>
      )}

      {myNudges.length > 0 && (
        <p
          role="status"
          className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-spray/40 bg-spray/14 px-4 py-3 text-[15px]"
        >
          <span className="font-marker text-[#ff8cc4]">psst!</span>
          {myNudges[0]?.sender?.display_name || "Someone"} nudged you{" "}
          {formatRelative(myNudges[0]?.created_at ?? nowIso)}. Mark it done when you&apos;ve
          finished.
        </p>
      )}
      {(nudgeMessage || snoozeMessage) && (
        <p role="status" className="glass rounded-2xl! px-4 py-3 text-sm">
          {nudgeMessage ?? snoozeMessage}
        </p>
      )}

      <TiltCard className="glass p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-7">
          <div className="flex min-w-0 flex-[1_1_22rem] flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-400">
              {typeLabel && (
                <span className="rounded-full bg-white/10 px-2.5 py-1 text-xs text-zinc-300">
                  {typeLabel}
                </span>
              )}
              <span>
                {isPast ? "Was due" : "Due"} {formatInZone(event.deadline_at, timezone)}
              </span>
            </div>
            <h1 className="text-3xl font-bold tracking-tight break-words sm:text-4xl">
              {event.title}
            </h1>
            <p className="text-sm text-zinc-400">
              Added by {event.creator?.display_name || "a former member"} · updated{" "}
              {formatRelative(event.updated_at)}
              {escalates && " · escalating reminders on"}
            </p>
            <p
              className={`mt-2 text-4xl font-bold tracking-tight sm:text-5xl ${isPast ? "text-zinc-400" : ""}`}
            >
              <Countdown deadline={event.deadline_at} nowIso={nowIso} accentSeconds={!isPast} />
            </p>
            {event.description && (
              <p className="mt-2 whitespace-pre-wrap text-zinc-300">{event.description}</p>
            )}
          </div>

          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-[0_1_18.75rem]">
            {status.rows.some((r) => r.userId === user.id) && (
              <MarkDoneButton
                groupId={event.group_id}
                eventId={event.id}
                done={meDone}
                markDone={markDone}
                undoDone={undoDone}
              />
            )}
            {mySnooze ? (
              <form
                action={cancelSnooze}
                className="flex flex-col items-center gap-2 text-center text-sm text-zinc-300"
              >
                <input type="hidden" name="groupId" value={event.group_id} />
                <input type="hidden" name="eventId" value={event.id} />
                <span>
                  Your reminders are snoozed until {formatInZone(mySnooze.until, timezone)}.
                </span>
                <button type="submit" className="btn min-h-9 px-3.5 text-xs">
                  Cancel snooze
                </button>
              </form>
            ) : (
              snoozeChoices.length > 0 && (
                <form
                  action={snoozeReminders}
                  className="flex flex-wrap items-center justify-center gap-2 text-sm text-zinc-400"
                >
                  <input type="hidden" name="groupId" value={event.group_id} />
                  <input type="hidden" name="eventId" value={event.id} />
                  <span>Snooze my reminders:</span>
                  {snoozeChoices.map((c) => (
                    <button
                      key={c.option}
                      type="submit"
                      name="option"
                      value={c.option}
                      className="btn min-h-9 px-3.5 text-xs"
                    >
                      {c.label}
                    </button>
                  ))}
                </form>
              )
            )}
          </div>
        </div>
      </TiltCard>

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_34rem] flex-col gap-4">
          {isPast ? (
            <p className="glass p-5 text-sm text-zinc-400">
              This event is over, so its updates have been removed.
            </p>
          ) : (
            <EventUpdates
              groupId={event.group_id}
              eventId={event.id}
              meId={user.id}
              myRole={role}
              roles={roles}
              avatars={(id) => avatarFor(id, avatarKeys.get(id))}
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
        </div>

        <aside className="flex min-w-0 flex-[1_1_20rem] flex-col gap-5">
          <StatusPanel
            groupId={event.group_id}
            eventId={event.id}
            meId={user.id}
            rows={status.rows}
            avatars={Object.fromEntries(
              status.rows.map((r) => [r.userId, avatarFor(r.userId, avatarKeys.get(r.userId))]),
            )}
            doneCount={status.doneCount}
            total={status.total}
            canManage={canManage}
            isPast={isPast}
          />

          <section className="glass flex flex-col gap-2.5 p-5" aria-labelledby="reminders-heading">
            <h2 id="reminders-heading" className="text-lg font-bold">
              Reminders
            </h2>
            {rules.length === 0 ? (
              <p className="text-sm text-zinc-400">No reminders for this event.</p>
            ) : (
              <ul className="flex flex-col gap-1.5 text-sm">
                {rules.map((r) => {
                  const at = reminderTime(event.deadline_at, r.offset_minutes, now);
                  return (
                    <li
                      key={r.offset_minutes}
                      className={`flex flex-wrap justify-between gap-x-3 ${at.passed ? "text-zinc-500" : "text-zinc-300"}`}
                    >
                      <span>
                        {formatOffset(r.offset_minutes)}
                        {r.escalation_level > 0 && (
                          <span className="ml-1.5 text-xs font-semibold text-spray">
                            {r.escalation_level >= 2 ? "urgent" : "escalation"}
                          </span>
                        )}
                      </span>
                      <span className={at.passed ? undefined : "text-zinc-100"}>
                        {at.passed ? "passed" : formatInZone(at.iso, timezone)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            {escalates && (
              <p className="text-xs text-zinc-400">
                Escalation reminders only go to people who haven&apos;t marked it done.
              </p>
            )}
          </section>

          {canManage && (
            <>
              <details className="glass group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-bold [&::-webkit-details-marker]:hidden">
                  Edit event
                  <svg
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    className="group-open:rotate-180"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </summary>
                <div className="mt-4">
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
              <form action={deleteEvent} className="self-center">
                <input type="hidden" name="groupId" value={event.group_id} />
                <input type="hidden" name="eventId" value={event.id} />
                <ConfirmSubmitButton
                  confirmMessage={`Delete "${event.title}"? This can't be undone.`}
                >
                  Delete event
                </ConfirmSubmitButton>
              </form>
            </>
          )}
        </aside>
      </div>
    </section>
  );
}
