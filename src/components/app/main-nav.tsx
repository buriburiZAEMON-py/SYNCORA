"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINK =
  "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors sm:px-5";

/**
 * The floating pill menu (glass dock, owner pick D): Groups, Reminders and Profile, with the
 * current page filled white (and announced). Profile is in the avatar menu on small phones.
 */
export function MainNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  const onGroups = pathname.startsWith("/groups") || pathname.startsWith("/join");
  const onReminders = pathname.startsWith("/notifications");
  const onProfile = pathname.startsWith("/profile");

  const style = (active: boolean) =>
    `${LINK} ${active ? "bg-zinc-100 text-[#10130a]" : "text-zinc-300 hover:bg-white/8 hover:text-white"}`;

  return (
    <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] p-1 backdrop-blur-xl">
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
      <Link
        href="/profile"
        className={`${style(onProfile)} max-sm:hidden`}
        aria-current={onProfile ? "page" : undefined}
      >
        Profile
      </Link>
    </div>
  );
}
