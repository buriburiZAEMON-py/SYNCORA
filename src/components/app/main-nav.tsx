"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Avatar } from "@/components/ui/avatar";
import type { AvatarKey } from "@/lib/profiles/avatars";

type Section = "home" | "reminders" | "me" | null;

function useSection(): Section {
  const pathname = usePathname();
  if (pathname.startsWith("/groups") || pathname.startsWith("/join")) return "home";
  if (pathname.startsWith("/notifications")) return "reminders";
  if (pathname.startsWith("/profile")) return "me";
  return null;
}

function Badge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-spray px-1.5 text-xs font-bold text-[#141418]">
      {count > 99 ? "99+" : count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

const TOP_LINK =
  "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors";

/** Desktop and tablet: Home and Reminders in the header (the avatar menu sits next to them). */
export function MainNav({ unread }: { unread: number }) {
  const section = useSection();
  const style = (active: boolean) =>
    `${TOP_LINK} ${active ? "bg-white/12 text-white" : "text-zinc-300 hover:bg-white/6 hover:text-white"}`;

  return (
    <>
      <Link
        href="/groups"
        className={style(section === "home")}
        aria-current={section === "home" ? "page" : undefined}
      >
        Home
      </Link>
      <Link
        href="/notifications"
        className={style(section === "reminders")}
        aria-current={section === "reminders" ? "page" : undefined}
      >
        Reminders
        <Badge count={unread} />
      </Link>
    </>
  );
}

/**
 * Phones: a bottom tab bar with three labelled tabs, always visible (declutter pass, owner
 * decision 2026-12-05; hidden navigation is found about half as often). Grey, with lime only
 * on the tab you are on. It holds places, never "New" actions.
 */
export function TabBar({ unread, avatar }: { unread: number; avatar: AvatarKey }) {
  const section = useSection();
  const tab = (key: Exclude<Section, null>, href: string, label: string, icon: ReactNode) => {
    const active = section === key;
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={`flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-xs font-semibold transition-colors ${active ? "text-accent" : "text-zinc-400 hover:text-white"}`}
      >
        {icon}
        {label}
      </Link>
    );
  };

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/12 bg-[rgb(18_18_23/0.86)] pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:hidden"
    >
      <div className="mx-auto flex max-w-md">
        {tab(
          "home",
          "/groups",
          "Home",
          <svg
            aria-hidden="true"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4z" />
          </svg>,
        )}
        {tab(
          "reminders",
          "/notifications",
          "Reminders",
          <span className="relative">
            <svg
              aria-hidden="true"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9M10 19a2 2 0 0 0 4 0" />
            </svg>
            {unread > 0 && (
              <span className="absolute -top-1.5 left-3">
                <Badge count={unread} />
              </span>
            )}
          </span>,
        )}
        {tab(
          "me",
          "/profile",
          "Me",
          <span className={`rounded-full ${section === "me" ? "shadow-[0_0_0_2px_#c6ff3d]" : ""}`}>
            <Avatar kind={avatar} size={22} />
          </span>,
        )}
      </div>
    </nav>
  );
}
