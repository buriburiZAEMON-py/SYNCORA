import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { RATE_LIMITED } from "@/lib/actions";
import { getCurrentUser } from "@/lib/auth/current-user";
import { hashInviteToken, inviteTokenSchema } from "@/lib/invites/token";

import { joinGroup } from "./actions";

// The token is in the URL: never send it to other sites in the Referer header.
export const metadata: Metadata = { title: "Join a group · SYNCORA", referrer: "no-referrer" };

const PROBLEMS: Record<string, { title: string; body: string }> = {
  invalid: {
    title: "This invite link doesn't work",
    body: "It may have been typed wrong or revoked. Ask the group admin for a new link.",
  },
  expired: { title: "This invite link has expired", body: "Ask the group admin for a new link." },
  used_up: {
    title: "This invite link has been used up",
    body: "It reached its use limit. Ask the group admin for a new link.",
  },
  rate_limited: { title: "Too many attempts", body: RATE_LIMITED },
};

function Problem({ title, body }: { title: string; body: string }) {
  return (
    <section className="card mx-auto mt-6 flex w-full max-w-md flex-col items-center gap-3 p-7 text-center">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="text-zinc-400">{body}</p>
      <Link href="/groups" className="btn mt-2 min-h-10 px-4 text-sm">
        Go to your groups
      </Link>
    </section>
  );
}

/**
 * 3.4 Invite landing page: shows the group, what joining means, then a single "Join" button.
 * Joining takes you straight to the group (never to the empty Home).
 */
export default async function JoinPage({ params, searchParams }: PageProps<"/join/[token]">) {
  const { token: rawToken } = await params;
  const query = await searchParams;

  const token = inviteTokenSchema.safeParse(rawToken);
  if (!token.success) return <Problem {...PROBLEMS.invalid!} />;

  const { supabase, user } = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/join/${token.data}`)}`);

  const { data, error } = await supabase.rpc("get_invite_preview", {
    p_token_hash: hashInviteToken(token.data),
  });
  const preview = data?.[0];
  if (error || !preview) return <Problem title="Something went wrong" body="Please try again." />;

  if (preview.status !== "valid" || !preview.group_id) {
    return <Problem {...(PROBLEMS[preview.status] ?? PROBLEMS.invalid!)} />;
  }
  if (preview.already_member) redirect(`/groups/${preview.group_id}`);

  const errorKey = Array.isArray(query.error) ? query.error[0] : query.error;

  return (
    <section className="card mx-auto mt-6 flex w-full max-w-md flex-col items-center gap-3 p-7 text-center sm:p-9">
      <p className="font-marker text-xl text-accent">you&apos;re invited!</p>
      <p className="text-sm text-zinc-400">Come join the group</p>
      <h1 className="text-3xl font-bold tracking-tight break-words">{preview.group_name}</h1>
      <p className="text-sm text-zinc-400">
        {preview.member_count} {preview.member_count === 1 ? "member" : "members"}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-zinc-300">
        You&apos;ll see the group&apos;s deadlines and who is done, and get reminders before each
        one.
      </p>
      {errorKey && (
        <p role="alert" className="text-sm text-[#ff9a9a]">
          {errorKey === "rate_limited" ? RATE_LIMITED : "Couldn't join. Please try again."}
        </p>
      )}
      <form action={joinGroup} className="mt-3 w-full">
        <input type="hidden" name="token" value={token.data} />
        <button type="submit" className="btn btn-primary min-h-12 w-full text-base">
          Join group
        </button>
      </form>
    </section>
  );
}
