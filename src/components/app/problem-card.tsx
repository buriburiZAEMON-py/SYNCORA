import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The one card used for every "something is wrong" screen: invalid invites, pages that don't
 * exist, and unexpected errors. Always offers a way back to the groups.
 */
export function ProblemCard({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  /** Extra actions shown before "Go to your groups" (e.g. "Try again"). */
  children?: ReactNode;
}) {
  return (
    <section className="panel mx-auto mt-6 flex w-full max-w-md flex-col items-center gap-3 p-7 text-center sm:p-9">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="text-zinc-400">{body}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">
        {children}
        <Link href="/groups" className="btn min-h-10 px-4 text-sm">
          Go to your groups
        </Link>
      </div>
    </section>
  );
}
