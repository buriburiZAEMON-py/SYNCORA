import { DateTime } from "luxon";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { Countdown } from "@/components/events/countdown";
import { EventForm } from "@/components/events/event-form";
import { EventUpdates, type EventUpdateView } from "@/components/events/event-updates";
import { FirstTimeHint } from "@/components/events/first-time-hint";
import { TiltCard } from "@/components/events/tilt-card";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { CloseSheetButton, Sheet } from "@/components/ui/sheet";
import { getCurrentUser } from "@/lib/auth/current-user";
import { isDueSoon } from "@/lib/events/due-soon";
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
import { DoneSummary, WHO_SHEET, WhoIsDone } from "./status-panel";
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
 * Event page (9B clean layouts, owner pick "summary rail + chat"; declutter pass): deadline
 * in the viewer's timezone and countdown (4.3), Mark as done as the page's only lime button,
 * "3 of 5 done" opening who has finished, nudge and assignments in a sheet (5.1-5.4), reminder
 * rules folded away (4.5), edit/delete in Event options (4.4), live updates (5.5), Event
 * Updates (9A).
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
  const dueSoon = isDueSoon(event.deadline_at, nowIso);
  const whoKey = Array.isArray(query.who) ? query.who[0] : query.who;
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

  const eventMenu: MoreMenuItem[] = canManage
    ? [
        { label: "Edit event", sheet: "edit-event" },
        { label: "Delete event", sheet: "delete-event", danger: true },
      ]
    : [];

  return (
    <section className="grid items-start gap-8 lg:grid-cols-[21rem_minmax(0,1fr)] lg:gap-0">
      <LiveGroupRefresh groupId={event.group_id} />

      {/* Summary rail: the deadline, your button and the count. On phones the Updates follow. */}
      <aside className="flex min-w-0 flex-col gap-5 lg:border-r lg:border-white/10 lg:pr-8">
        <Link
          href={`/groups/${event.group_id}`}
          className="-my-2.5 inline-flex min-h-10 items-center self-start text-sm text-zinc-400 hover:text-white"
        >
          ‹ {event.groups?.name ?? "Group"}
        </Link>

        <TiltCard className="card relative overflow-hidden bg-[linear-gradient(160deg,rgb(198_255_61/0.07),#1a1a20_45%,rgb(255_79_163/0.06))]! p-5">
          <div className="flex min-h-6 items-start justify-between gap-3">
            <p className="pt-0.5 text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase">
              {[typeLabel, escalates ? "Escalating" : null].filter(Boolean).join(" · ")}
            </p>
            {eventMenu.length > 0 && (
              <div className="-mt-1 -mr-1">
                <MoreMenu label="Event options" items={eventMenu} />
              </div>
            )}
          </div>
          <h1 className="mt-1 text-[1.75rem] leading-tight font-bold tracking-tight break-words">
            {event.title}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-300">
            Due {formatInZone(event.deadline_at, timezone)}
          </p>
          <p className="mt-0.5 text-xs text-zinc-400">
            Added by {event.creator?.display_name || "a former member"}
          </p>
          <p
            className={`mt-5 text-[2rem] leading-none font-bold tracking-tight ${dueSoon ? "text-spray" : ""}`}
          >
            <Countdown deadline={event.deadline_at} nowIso={nowIso} accentSeconds />
          </p>
          {event.description && (
            <p className="mt-4 text-sm whitespace-pre-wrap text-zinc-300">{event.description}</p>
          )}

          <div className="mt-5 flex flex-col gap-2">
            {status.rows.some((r) => r.userId === user.id) && (
              <MarkDoneButton
                groupId={event.group_id}
                eventId={event.id}
                done={meDone}
                markDone={markDone}
                undoDone={undoDone}
              />
            )}
            {!meDone && <FirstTimeHint />}
            {mySnooze ? (
              <form
                action={cancelSnooze}
                className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-zinc-400"
              >
                <input type="hidden" name="groupId" value={event.group_id} />
                <input type="hidden" name="eventId" value={event.id} />
                <span>Reminders snoozed until {formatInZone(mySnooze.until, timezone)}</span>
                <button
                  type="submit"
                  className="min-h-10 font-semibold text-zinc-200 underline-offset-4 hover:underline"
                >
                  Cancel snooze
                </button>
              </form>
            ) : (
              snoozeChoices.length > 0 && (
                <details className="group text-center">
                  <summary className="inline-flex min-h-10 cursor-pointer list-none items-center text-sm text-zinc-400 underline-offset-4 hover:text-white hover:underline group-open:hidden [&::-webkit-details-marker]:hidden">
                    Snooze my reminders
                  </summary>
                  <form
                    action={snoozeReminders}
                    className="flex flex-wrap items-center justify-center gap-2 text-sm text-zinc-400"
                  >
                    <input type="hidden" name="groupId" value={event.group_id} />
                    <input type="hidden" name="eventId" value={event.id} />
                    <span>Snooze for</span>
                    {snoozeChoices.map((c) => (
                      <button
                        key={c.option}
                        type="submit"
                        name="option"
                        value={c.option}
                        className="btn min-h-10 px-3.5 text-sm"
                      >
                        {c.label}
                      </button>
                    ))}
                  </form>
                </details>
              )
            )}
          </div>

          <div className="mt-4 border-t border-white/10 pt-3">
            <DoneSummary doneCount={status.doneCount} total={status.total} />
          </div>
        </TiltCard>

        <details className="group border-b border-white/10 pb-1">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold text-zinc-300 hover:text-white [&::-webkit-details-marker]:hidden">
            Reminders ({rules.length})
            <span aria-hidden="true" className="text-zinc-400 group-open:rotate-180">
              ▾
            </span>
          </summary>
          <div className="flex flex-col gap-2.5 pb-4">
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
                          <span className="ml-1.5 text-xs text-zinc-400">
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
          </div>
        </details>
      </aside>

      {/* Chat column: alerts for you, then the Updates. */}
      <div className="flex min-w-0 flex-col gap-5 lg:pl-8">
        {errorKey === "forbidden" && (
          <p
            role="alert"
            className="rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-sm text-amber-100"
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
        {snoozeMessage && (
          <p
            role="status"
            className="rounded-2xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm"
          >
            {snoozeMessage}
          </p>
        )}

        {isPast ? (
          <p className="text-sm text-zinc-400">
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

      <Sheet
        id={WHO_SHEET}
        title={`${status.doneCount} of ${status.total} done`}
        description={nudgeMessage ? <p role="status">{nudgeMessage}</p> : undefined}
        openOnLoad={whoKey === "1" || !!nudgeMessage}
      >
        <WhoIsDone
          groupId={event.group_id}
          eventId={event.id}
          meId={user.id}
          rows={status.rows}
          avatars={Object.fromEntries(
            status.rows.map((r) => [r.userId, avatarFor(r.userId, avatarKeys.get(r.userId))]),
          )}
          canManage={canManage}
          isPast={isPast}
        />
      </Sheet>

      {canManage && (
        <>
          <Sheet id="edit-event" title="Edit event" wide>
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
          </Sheet>
          <Sheet id="delete-event" title={`Delete "${event.title}"?`}>
            <form action={deleteEvent} className="flex flex-col gap-3">
              <p className="text-zinc-400">
                It disappears for everyone, with its reminders and updates. This can&apos;t be
                undone.
              </p>
              <input type="hidden" name="groupId" value={event.group_id} />
              <input type="hidden" name="eventId" value={event.id} />
              <button
                type="submit"
                className="btn min-h-12 w-full border-transparent bg-[#ff5d5d] font-bold text-[#141418] hover:bg-[#ff7a7a]"
              >
                Delete event
              </button>
              <CloseSheetButton className="btn min-h-11 w-full">Cancel</CloseSheetButton>
            </form>
          </Sheet>
        </>
      )}
    </section>
  );
}
