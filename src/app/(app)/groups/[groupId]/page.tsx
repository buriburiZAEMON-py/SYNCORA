import type { Metadata } from "next";
import Link from "next/link";
import { DateTime } from "luxon";
import { notFound, redirect } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { EventForm } from "@/components/events/event-form";
import { EventList } from "@/components/events/event-list";
import { LiveGroupRefresh } from "@/components/live-group-refresh";
import { Avatar } from "@/components/ui/avatar";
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
import { LOCAL_INPUT_FORMAT } from "@/lib/time/deadline";
import { formatRelative } from "@/lib/time/format";
import { DEFAULT_REMINDER_OFFSETS } from "@/lib/validation/events";
import { uuidSchema } from "@/lib/validation/groups";

import { deleteGroup, leaveGroup, removeMember, transferOwnershipAndLeave } from "../actions";
import { createEvent, revokeInvite, setMemberRole } from "./actions";
import { CreateInviteForm } from "./create-invite-form";
import { GroupActions } from "./group-actions";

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

/** Group page: deadlines (4.3), members with roles (3.2, 4.6), invites for owner/admins (3.3). */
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

  return (
    <section className="flex flex-col gap-6">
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
              {members.length} {members.length === 1 ? "member" : "members"} · you&apos;re{" "}
              {YOU_ARE[myRole]}
            </p>
            {group.description && <p className="mt-2 text-zinc-300">{group.description}</p>}
          </div>
          <Link href="?new=1#new-event" className="btn btn-primary min-h-12 px-5 text-base">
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
          </Link>
        </div>
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="glass rounded-2xl! border-amber-300/40! px-4 py-3 text-sm text-amber-100"
        >
          {errorMessage}
        </p>
      )}

      <div className="flex flex-wrap items-start gap-6">
        <div className="flex min-w-0 flex-[999_1_34rem] flex-col gap-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold tracking-[0.08em] text-zinc-400 uppercase">
              Upcoming
            </h2>
            <span className="text-xs text-zinc-400">Times in {timezone}</span>
          </div>
          <EventList
            groupId={group.id}
            events={upcoming ?? []}
            timezone={timezone}
            nowIso={nowIso}
            memberCount={members.length}
            meId={user.id}
            emptyText="No upcoming deadlines. Add one below."
          />
          <details
            id="new-event"
            open={openNewEvent}
            className="glass group mt-2 scroll-mt-24 p-5 sm:p-6"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-xl font-bold [&::-webkit-details-marker]:hidden">
              New event
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                className="group-open:rotate-45"
              >
                <path d="M12 5v14M5 12h14" />
              </svg>
            </summary>
            <div className="mt-4">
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
            </div>
          </details>
        </div>

        <aside className="flex min-w-0 flex-[1_1_18rem] flex-col gap-5">
          <section className="glass flex flex-col gap-3 p-5" aria-labelledby="members-heading">
            <h2 id="members-heading" className="text-lg font-bold">
              Members <span className="font-normal text-zinc-400">({members.length})</span>
            </h2>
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
                          <ConfirmSubmitButton
                            confirmMessage={`Remove ${m.name} from ${group.name}?`}
                          >
                            Remove
                          </ConfirmSubmitButton>
                        </form>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>

          {managesInvites && (
            <section className="glass flex flex-col gap-3 p-5" aria-labelledby="invites-heading">
              <h2 id="invites-heading" className="text-lg font-bold">
                Invite links
              </h2>
              <CreateInviteForm groupId={group.id} />
              {invites && invites.length > 0 && (
                <ul className="flex flex-col divide-y divide-white/8 text-sm">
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
            </section>
          )}

          <GroupActions
            groupId={group.id}
            groupName={group.name}
            memberCount={members.length}
            leave={leaveKind(myRole, members.length)}
            canDelete={canDeleteGroup(myRole)}
            candidates={ownerCandidates}
            reopen={reopen}
            actions={{ leaveGroup, transferOwnershipAndLeave, deleteGroup }}
          />
        </aside>
      </div>
    </section>
  );
}
