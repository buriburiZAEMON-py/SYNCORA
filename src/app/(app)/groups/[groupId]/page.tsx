import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { notFound, redirect } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { EventForm } from "@/components/events/event-form";
import { Countdown } from "@/components/events/countdown";
import { isDueSoon } from "@/lib/events/due-soon";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { Avatar } from "@/components/ui/avatar";
import { MoreMenu, type MoreMenuItem } from "@/components/ui/more-menu";
import { OpenSheetButton, Sheet } from "@/components/ui/sheet";
import { categoryLabel } from "@/lib/events/templates";
import { getCurrentUser } from "@/lib/auth/current-user";
import {
  canChangeRole,
  canDeleteGroup,
  canManageInvites,
  canRemoveMember,
  leaveKind,
} from "@/lib/groups/permissions";
import { inviteState } from "@/lib/invites/status";
import { avatarFor } from "@/lib/profiles/avatars";
import { getMyTimezone } from "@/lib/profiles/queries";
import { formatInZone, LOCAL_INPUT_FORMAT } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { DEFAULT_REMINDER_OFFSETS } from "@/lib/validation/events";
import { uuidSchema } from "@/lib/validation/groups";

import { deleteGroup, leaveGroup, removeMember, transferOwnershipAndLeave } from "../actions";
import { createEvent, revokeInvite, setMemberRole } from "./actions";
import { CreateInviteForm } from "./create-invite-form";
import { markDone, undoDone } from "./events/[eventId]/actions";
import { MarkDoneButton } from "./events/[eventId]/mark-done-button";
import { DELETE_SHEET, GroupDialogs, LEAVE_SHEET } from "./group-dialogs";

export const metadata: Metadata = { title: "Group · SYNCORA" };

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" } as const;
const YOU_ARE = { owner: "the owner", admin: "an admin", member: "a member" } as const;
const ROLE_ORDER = { owner: 0, admin: 1, member: 2 } as const;
const STATE_LABEL = {
  active: "Active",
  expired: "Expired",
  used_up: "Used up",
  revoked: "Revoked",
} as const;
const ERROR_MESSAGES = {
  cannot_remove: "You can't remove that member.",
  forbidden: "You don't have permission to do that.",
  needs_new_owner: "Pick a new owner before you leave.",
  pick_owner: "Pick who becomes the new owner.",
  name_mismatch: "The name didn't match, so the group was not deleted.",
  leave_failed: "Couldn't leave the group. Please try again.",
  transfer_failed: "Couldn't hand over the group. Please try again.",
  delete_failed: "Couldn't delete the group. Please try again.",
  event_ended: "That event has ended, so it was removed with everything in it.",
} as const;
/** After these errors the matching dialog opens again. */
const REOPEN = {
  needs_new_owner: "leave",
  pick_owner: "leave",
  transfer_failed: "leave",
  name_mismatch: "delete",
} as const;

/**
 * Group page (9B clean layouts, owner pick 2026-12-05 "next deadline spotlight"): one card for
 * the deadline that matters most, the rest as plain rows, the crew as chips. New event,
 * members (3.2, 4.6), invite links (3.3), leave and delete open in sheets.
 */
export default async function GroupPage({ params, searchParams }: PageProps<"/groups/[groupId]">) {
  const { groupId: rawId } = await params;
  const query = await searchParams;
  const groupId = uuidSchema.safeParse(rawId);
  if (!groupId.success) notFound();

  const { supabase, user } = await getCurrentUser();
  if (!user) redirect("/login");

  // RLS returns nothing for groups you don't belong to, so outsiders get a plain 404.
  const { data: group } = await supabase
    .from("groups")
    .select("id, name, description")
    .eq("id", groupId.data)
    .maybeSingle();
  if (!group) notFound();

  const { data: memberRows } = await supabase
    .from("memberships")
    .select("user_id, role, joined_at, profiles(display_name, avatar_key)")
    .eq("group_id", group.id);
  const members = (memberRows ?? [])
    .map((m) => ({
      ...m,
      name: m.profiles?.display_name || "Unnamed member",
      avatar: avatarFor(m.user_id, m.profiles?.avatar_key),
    }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.name.localeCompare(b.name));

  const myRole = members.find((m) => m.user_id === user.id)?.role;
  if (!myRole) notFound();
  const managesInvites = canManageInvites(myRole);

  const { data: invites } = managesInvites
    ? await supabase
        .from("invites")
        .select("id, created_at, expires_at, uses, max_uses, revoked")
        .eq("group_id", group.id)
        .order("created_at", { ascending: false })
        .limit(20)
    : { data: null };

  // Events: upcoming only, soonest first. Ended events are deleted (owner decision 2026-12-05);
  // until the cleanup job runs they are simply not shown.
  const now = DateTime.utc();
  const nowIso = now.toISO() ?? "";
  const [timezone, { data: upcoming }] = await Promise.all([
    getMyTimezone(supabase, user.id),
    supabase
      .from("events")
      .select("id, title, deadline_at, category, completions(user_id)")
      .eq("group_id", group.id)
      .gt("deadline_at", nowIso)
      .order("deadline_at", { ascending: true })
      .limit(100),
  ]);
  const suggestedDeadline = now
    .setZone(timezone)
    .plus({ days: 1 })
    .startOf("hour")
    .toFormat(LOCAL_INPUT_FORMAT);

  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  const errorMessage =
    errorKey && errorKey in ERROR_MESSAGES
      ? ERROR_MESSAGES[errorKey as keyof typeof ERROR_MESSAGES]
      : null;
  const reopen = errorKey && errorKey in REOPEN ? REOPEN[errorKey as keyof typeof REOPEN] : null;
  const openNewEvent = query.new === "1";
  const ownerCandidates = members
    .filter((m) => m.user_id !== user.id)
    .map((m) => ({ id: m.user_id, name: m.name, role: ROLE_LABEL[m.role], avatar: m.avatar }));

  const [spotlight, ...later] = upcoming ?? [];
  const meDoneWith = (e: { completions: { user_id: string }[] }) =>
    e.completions.some((c) => c.user_id === user.id);
  const menu: MoreMenuItem[] = [
    { label: "Members", sheet: "members" },
    ...(managesInvites ? [{ label: "Invite links", sheet: "invites" }] : []),
    { label: "Leave group", sheet: LEAVE_SHEET, danger: true },
    ...(canDeleteGroup(myRole)
      ? [{ label: "Delete group", sheet: DELETE_SHEET, danger: true }]
      : []),
  ];
  const upcomingCount = upcoming?.length ?? 0;

  return (
    <section className="mx-auto flex max-w-3xl flex-col gap-7">
      <LiveGroupRefresh groupId={group.id} />
      <div className="flex flex-col gap-3">
        <Link
          href="/groups"
          className="-my-2.5 inline-flex min-h-10 items-center self-start text-sm text-zinc-400 hover:text-white"
        >
          ← All groups
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-4xl font-bold tracking-tight break-words">{group.name}</h1>
            <p className="mt-1.5 text-zinc-400">
              {members.length} {members.length === 1 ? "member" : "members"} · {upcomingCount}{" "}
              upcoming · you&apos;re {YOU_ARE[myRole]}
            </p>
            {group.description && <p className="mt-2 text-zinc-300">{group.description}</p>}
          </div>
          <div className="flex items-center gap-2.5">
            <OpenSheetButton
              target="new-event"
              className={`btn min-h-11 px-5 ${spotlight ? "" : "btn-primary"}`}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
              New event
            </OpenSheetButton>
            <MoreMenu label="Group options" items={menu} />
          </div>
        </div>
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="rounded-2xl border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-sm text-amber-100"
        >
          {errorMessage}
        </p>
      )}

      {spotlight ? (
        <section
          aria-labelledby="spotlight-title"
          className="glass relative overflow-hidden border-spray/45! p-6 sm:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full bg-spray opacity-[.16] blur-[80px]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-28 -left-16 size-72 rounded-full bg-accent opacity-[.10] blur-[80px]"
          />
          <p className="text-xs font-semibold tracking-[0.12em] text-[#ff8cc4] uppercase">
            Next deadline
          </p>
          <h2 id="spotlight-title" className="mt-2 text-3xl font-bold tracking-tight break-words">
            <Link href={`/groups/${group.id}/events/${spotlight.id}`} className="hover:text-accent">
              {spotlight.title}
            </Link>
          </h2>
          <p className="mt-1.5 text-zinc-400">
            {formatInZone(spotlight.deadline_at, timezone)}
            {categoryLabel(spotlight.category) && ` · ${categoryLabel(spotlight.category)}`}
          </p>
          <div className="mt-6 flex flex-wrap items-end justify-between gap-5">
            <p
              className={`text-4xl font-bold tracking-tight sm:text-5xl ${isDueSoon(spotlight.deadline_at, nowIso) ? "text-spray" : ""}`}
            >
              <Countdown deadline={spotlight.deadline_at} nowIso={nowIso} accentSeconds />
            </p>
            <div className="w-full sm:w-64">
              <MarkDoneButton
                groupId={group.id}
                eventId={spotlight.id}
                done={meDoneWith(spotlight)}
                markDone={markDone}
                undoDone={undoDone}
                back="group"
              />
            </div>
          </div>
          <div className="mt-6 flex items-center gap-3.5">
            <div
              className="h-2 flex-1 overflow-hidden rounded-full bg-white/10"
              role="progressbar"
              aria-label="Members done"
              aria-valuemin={0}
              aria-valuemax={members.length}
              aria-valuenow={spotlight.completions.length}
            >
              <div
                className="h-full rounded-full bg-accent shadow-[0_0_14px_rgb(198_255_61/0.5)]"
                style={{
                  width: `${Math.min(100, Math.round((spotlight.completions.length / members.length) * 100))}%`,
                }}
              />
            </div>
            <span className="text-sm whitespace-nowrap text-zinc-300">
              {spotlight.completions.length} of {members.length} done
            </span>
            <Link
              href={`/groups/${group.id}/events/${spotlight.id}`}
              className="text-sm font-semibold whitespace-nowrap text-accent hover:underline"
            >
              Open ›
            </Link>
          </div>
        </section>
      ) : (
        <div className="border-y border-white/10 py-10 text-center">
          <p className="text-lg font-bold">No upcoming deadlines</p>
          <p className="mt-1 text-zinc-400">
            Add one with New event. Everyone gets reminded until they tick it off.
          </p>
        </div>
      )}

      {later.length > 0 && (
        <section aria-labelledby="later-heading">
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="later-heading"
              className="text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase"
            >
              Later
            </h2>
            <span className="text-xs text-zinc-400">Times in {timezone}</span>
          </div>
          <ul className="mt-1 flex flex-col divide-y divide-white/[0.07]">
            {later.map((e) => {
              const mine = meDoneWith(e);
              return (
                <li key={e.id}>
                  <Link
                    href={`/groups/${group.id}/events/${e.id}`}
                    className="-mx-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-2xl px-3 py-4 transition-colors hover:bg-white/[0.04] sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold">{e.title}</span>
                      <span className="block truncate text-[13px] text-zinc-400">
                        {formatInZone(e.deadline_at, timezone)}
                      </span>
                    </span>
                    <span
                      className={`row-start-2 text-[13px] sm:row-start-auto ${mine ? "text-zinc-400" : "font-semibold text-accent"}`}
                    >
                      {e.completions.length} of {members.length} ·{" "}
                      {mine ? "✓ you're done" : "your turn"}
                    </span>
                    <span
                      className={`col-start-2 row-span-2 row-start-1 text-right font-bold whitespace-nowrap sm:col-start-auto sm:row-span-1 sm:row-start-auto ${isDueSoon(e.deadline_at, nowIso) ? "text-spray" : ""}`}
                    >
                      <Countdown deadline={e.deadline_at} nowIso={nowIso} short />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section aria-labelledby="crew-heading">
        <div className="flex items-baseline justify-between gap-2">
          <h2
            id="crew-heading"
            className="text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase"
          >
            Crew
          </h2>
          <OpenSheetButton
            target="members"
            className="text-sm font-semibold text-accent hover:underline"
          >
            {canChangeRole(myRole, "member") ? "Manage" : "See all"}
          </OpenSheetButton>
        </div>
        <ul className="mt-3 flex flex-wrap gap-2.5">
          {members.map((m) => (
            <li
              key={m.user_id}
              className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/[0.07] py-1 pr-3.5 pl-1 text-sm"
            >
              <Avatar kind={m.avatar} size={30} />
              <span className="max-w-40 truncate">{m.user_id === user.id ? "You" : m.name}</span>
              {m.role !== "member" && (
                <span className={m.role === "owner" ? "text-accent" : "text-[#ff8cc4]"}>
                  · {ROLE_LABEL[m.role].toLowerCase()}
                </span>
              )}
            </li>
          ))}
          {managesInvites && (
            <li>
              <OpenSheetButton
                target="invites"
                className="inline-flex min-h-10 items-center rounded-full border border-dashed border-accent/55 px-4 text-sm font-semibold text-accent hover:bg-accent/10"
              >
                + Invite
              </OpenSheetButton>
            </li>
          )}
        </ul>
      </section>

      <Sheet id="new-event" title="New event" wide openOnLoad={openNewEvent}>
        <EventForm
          action={createEvent}
          groupId={group.id}
          timezone={timezone}
          defaults={{
            title: "",
            description: "",
            deadlineLocal: suggestedDeadline,
            offsets: DEFAULT_REMINDER_OFFSETS,
            category: null,
            escalate: false,
          }}
          submitLabel="Create event"
          applyTemplates
        />
      </Sheet>

      <Sheet id="members" title={`Members (${members.length})`}>
        <ul className="flex flex-col divide-y divide-white/8">
          {members.map((m) => (
            <li
              key={m.user_id}
              className="flex flex-wrap items-center gap-3 py-3 first:pt-0 last:pb-0"
            >
              <Avatar kind={m.avatar} size={38} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  {m.name}
                  {m.user_id === user.id && (
                    <span className="font-normal text-zinc-400"> (you)</span>
                  )}
                </p>
                <p className="text-xs text-zinc-400">
                  {ROLE_LABEL[m.role]} · joined {formatRelative(m.joined_at)}
                </p>
              </div>
              {(canChangeRole(myRole, m.role) ||
                canRemoveMember(myRole, m.role, m.user_id === user.id)) && (
                <div className="flex w-full flex-wrap gap-2 pl-[3.125rem]">
                  {canChangeRole(myRole, m.role) && (
                    <form action={setMemberRole}>
                      <input type="hidden" name="groupId" value={group.id} />
                      <input type="hidden" name="userId" value={m.user_id} />
                      <input
                        type="hidden"
                        name="role"
                        value={m.role === "admin" ? "member" : "admin"}
                      />
                      <button type="submit" className="btn min-h-10 px-3.5">
                        {m.role === "admin" ? "Remove admin" : "Make admin"}
                      </button>
                    </form>
                  )}
                  {canRemoveMember(myRole, m.role, m.user_id === user.id) && (
                    <form action={removeMember}>
                      <input type="hidden" name="groupId" value={group.id} />
                      <input type="hidden" name="userId" value={m.user_id} />
                      <ConfirmSubmitButton confirmMessage={`Remove ${m.name} from ${group.name}?`}>
                        Remove
                      </ConfirmSubmitButton>
                    </form>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      </Sheet>

      {managesInvites && (
        <Sheet
          id="invites"
          title="Invite links"
          description="Anyone with an active link can join. The link is shown once."
        >
          <CreateInviteForm groupId={group.id} />
          {invites && invites.length > 0 && (
            <ul className="flex flex-col divide-y divide-white/8 border-t border-white/10 text-sm">
              {invites.map((inv) => {
                const state = inviteState(inv);
                return (
                  <li key={inv.id} className="flex items-center gap-3 py-3 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        <span className={state === "active" ? "text-accent" : "text-zinc-400"}>
                          {STATE_LABEL[state]}
                        </span>
                        <span className="font-normal text-zinc-400">
                          {" · "}
                          {inv.uses}
                          {inv.max_uses === null
                            ? inv.uses === 1
                              ? " use"
                              : " uses"
                            : ` of ${inv.max_uses} uses`}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-400">
                        Created {formatRelative(inv.created_at)} ·{" "}
                        {state === "expired" ? "expired" : "expires"}{" "}
                        {formatRelative(inv.expires_at)}
                      </p>
                    </div>
                    {state === "active" && (
                      <form action={revokeInvite}>
                        <input type="hidden" name="groupId" value={group.id} />
                        <input type="hidden" name="inviteId" value={inv.id} />
                        <ConfirmSubmitButton confirmMessage="Revoke this invite link? It will stop working immediately.">
                          Revoke
                        </ConfirmSubmitButton>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Sheet>
      )}

      <GroupDialogs
        groupId={group.id}
        groupName={group.name}
        memberCount={members.length}
        leave={leaveKind(myRole, members.length)}
        canDelete={canDeleteGroup(myRole)}
        candidates={ownerCandidates}
        reopen={reopen}
        actions={{ leaveGroup, transferOwnershipAndLeave, deleteGroup }}
      />
    </section>
  );
}
