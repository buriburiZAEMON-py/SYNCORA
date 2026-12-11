"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { DELETE_ACCOUNT_SHEET } from "@/components/app/delete-account-sheet";
import { LogoutButton } from "@/components/pwa/logout-button";
import { Avatar } from "@/components/ui/avatar";
import { openSheet } from "@/components/ui/sheet";
import type { AvatarKey } from "@/lib/profiles/avatars";

const ITEM =
  "flex min-h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-sm font-semibold transition-colors";

/**
 * The avatar button in the header (9B.2): opens a small menu with Profile, Log out and
 * Delete account (the only place it is offered; it opens the confirm window).
 * Keyboard: Enter/Space/ArrowDown open it, arrows move, Escape closes and returns focus.
 */
export function AccountMenu({
  name,
  avatar,
  signOut,
}: {
  name: string;
  avatar: AvatarKey;
  signOut: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const items = () =>
    Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const close = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function onMenuKey(e: KeyboardEvent<HTMLDivElement>) {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      list[(at + step + list.length) % list.length]?.focus();
    } else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      list[e.key === "Home" ? 0 : list.length - 1]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  return (
    <div ref={wrap} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label="Account menu"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="flex size-11 items-center justify-center rounded-full border-2 border-white/18 transition-colors hover:border-white/40 aria-expanded:border-accent"
      >
        <Avatar kind={avatar} size={36} />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-40 mt-2.5 w-60 rounded-2xl border border-white/14 bg-[#1c1c22] p-2 shadow-[0_24px_60px_rgb(0_0_0/0.6),inset_0_1px_0_rgb(255_255_255/0.06)]"
        >
          <div className="flex items-center gap-2.5 border-b border-white/10 px-2 pt-1.5 pb-3">
            <Avatar kind={avatar} size={40} />
            <p className="min-w-0 truncate font-bold">{name}</p>
          </div>
          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`${ITEM} mt-1.5 text-zinc-100 hover:bg-white/10 focus:bg-white/10`}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#c6ff3d"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21c1-4 4-6 8-6s7 2 8 6" />
            </svg>
            Profile
          </Link>
          <LogoutButton
            action={signOut}
            role="menuitem"
            className={`${ITEM} text-[#ffb3b3] hover:bg-white/10 focus:bg-white/10`}
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" />
            </svg>
            Log out
          </LogoutButton>
          <div className="mt-1.5 border-t border-white/10 pt-1.5">
            <button
              type="button"
              role="menuitem"
              aria-haspopup="dialog"
              onClick={() => {
                setOpen(false);
                // Closing the sheet returns focus to the menu button, not to this vanished item.
                button.current?.focus();
                openSheet(DELETE_ACCOUNT_SHEET);
              }}
              className={`${ITEM} text-[#ff8a8a] hover:bg-red-500/15 focus:bg-red-500/15`}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
              </svg>
              Delete account
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
