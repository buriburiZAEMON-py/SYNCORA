import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ConfirmSubmitButton } from "@/components/confirm-submit-button";
import { getCurrentUser } from "@/lib/auth/current-user";
import { canLeaveGroup, canManageInvites, canRemoveMember } from "@/lib/groups/permissions";
import { inviteState } from "@/lib/invites/status";
import { formatRelative } from "@/lib/time/format";
import { uuidSchema } from "@/lib/validation/groups";

import { leaveGroup, removeMember } from "../actions";
import { revokeInvite } from "./actions";
import { CreateInviteForm } from "./create-invite-form";

export const metadata: Metadata = { title: "Group · SYNCORA" };

const ROLE_LABEL = { owner: "Owner", admin: "Admin", member: "Member" } as const;
const ROLE_ORDER = { owner: 0, admin: 1, member: 2 } as const;
const STATE_LABEL = {
  active: "Active",
  expired: "Expired",
  used_up: "Used up",
  revoked: "Revoked",
} as const;
const ERROR_MESSAGES = {
  cannot_leave: "The group owner can't leave the group.",
  cannot_remove: "You can't remove that member.",
  forbidden: "Only the group owner and admins can do that.",
} as const;

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** 3.2 Group page: members with roles; invite management for owner/admins. */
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
    .select("user_id, role, joined_at, profiles(display_name)")
    .eq("group_id", group.id);
  const members = (memberRows ?? [])
    .map((m) => ({ ...m, name: m.profiles?.display_name || "Unnamed member" }))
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

  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;
  const errorMessage =
    errorKey && errorKey in ERROR_MESSAGES
      ? ERROR_MESSAGES[errorKey as keyof typeof ERROR_MESSAGES]
      : null;

  return (
    <section className="flex flex-col gap-8">
      <div>
        <Link href="/groups" className="text-sm text-zinc-500 hover:underline">
          ← All groups
        </Link>
        <h1 className="mt-1 text-2xl font-semibold">{group.name}</h1>
        {group.description && (
          <p className="text-zinc-600 dark:text-zinc-400">{group.description}</p>
        )}
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
        >
          {errorMessage}
        </p>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Deadlines</h2>
        <p className="text-sm text-zinc-500">Events arrive in the next update.</p>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Members ({members.length})</h2>
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center gap-3 p-3">
              <span
                aria-hidden
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-sm font-semibold dark:bg-zinc-800"
              >
                {initials(m.name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">
                  {m.name}
                  {m.user_id === user.id && <span className="text-zinc-500"> (you)</span>}
                </p>
                <p className="text-xs text-zinc-500">
                  {ROLE_LABEL[m.role]} · joined {formatRelative(m.joined_at)}
                </p>
              </div>
              {canRemoveMember(myRole, m.role, m.user_id === user.id) && (
                <form action={removeMember}>
                  <input type="hidden" name="groupId" value={group.id} />
                  <input type="hidden" name="userId" value={m.user_id} />
                  <ConfirmSubmitButton confirmMessage={`Remove ${m.name} from ${group.name}?`}>
                    Remove
                  </ConfirmSubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      </div>

      {managesInvites && (
        <div className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Invite links</h2>
          <CreateInviteForm groupId={group.id} />
          {invites && invites.length > 0 && (
            <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
              {invites.map((inv) => {
                const state = inviteState(inv);
                return (
                  <li key={inv.id} className="flex items-center gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">
                        {STATE_LABEL[state]}
                        <span className="font-normal text-zinc-500">
                          {" · "}
                          {inv.uses}
                          {inv.max_uses === null ? " uses" : ` of ${inv.max_uses} uses`}
                        </span>
                      </p>
                      <p className="text-xs text-zinc-500">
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
        </div>
      )}

      {canLeaveGroup(myRole) && (
        <form action={leaveGroup}>
          <input type="hidden" name="groupId" value={group.id} />
          <ConfirmSubmitButton
            confirmMessage={`Leave ${group.name}? You'll need a new invite to rejoin.`}
          >
            Leave group
          </ConfirmSubmitButton>
        </form>
      )}
    </section>
  );
}
