"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINK =
  "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors";

/** Groups and Reminders, with the current section highlighted (and announced). */
export function MainNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  const onGroups = pathname.startsWith("/groups") || pathname.startsWith("/join");
  const onReminders = pathname.startsWith("/notifications");

  const style = (active: boolean) =>
    `${LINK} ${active ? "bg-white/12 text-white" : "text-zinc-300 hover:bg-white/6 hover:text-white"}`;

  return (
    <>
      <Link href="/groups" className={style(onGroups)} aria-current={onGroups ? "page" : undefined}>
        Groups
      </Link>
      <Link
        href="/notifications"
        className={style(onReminders)}
        aria-current={onReminders ? "page" : undefined}
      >
        Reminders
        {unread > 0 ? (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-spray px-1.5 text-xs font-bold text-[#141418]">
            {unread > 99 ? "99+" : unread}
            <span className="sr-only"> unread</span>
          </span>
        ) : null}
      </Link>
    </>
  );
}
