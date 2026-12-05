"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { openSheet } from "@/components/ui/sheet";

export type MoreMenuItem = { label: string; sheet: string; danger?: boolean };

const ITEM =
  "flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm font-semibold transition-colors hover:bg-white/10 focus:bg-white/10";

/**
 * The ⋯ button (9B clean layouts): rarely used actions (members, invite links, leave,
 * delete, edit) live here instead of sitting on the page. Each item opens a `Sheet`.
 * Keyboard: Enter/Space/ArrowDown open it, arrows move, Escape closes and returns focus.
 */
export function MoreMenu({ label, items }: { label: string; items: MoreMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const list = () =>
    Array.from(wrap.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  useEffect(() => {
    if (!open) return;
    list()[0]?.focus();
    const close = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function onMenuKey(e: KeyboardEvent<HTMLDivElement>) {
    const all = list();
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      all[(at + step + all.length) % all.length]?.focus();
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
        aria-label={label}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="btn size-11 p-0 aria-expanded:border-accent"
      >
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-40 mt-2 w-56 rounded-2xl border border-white/14 bg-[#1c1c22] p-1.5 shadow-[0_24px_60px_rgb(0_0_0/0.6),inset_0_1px_0_rgb(255_255_255/0.06)]"
        >
          {items.map((item, i) => (
            <div key={item.sheet} role="none">
              {/* Destructive items sit last, after a line (declutter pass). */}
              {item.danger && i > 0 && !items[i - 1]?.danger && (
                <div role="separator" className="mx-2 my-1.5 h-px bg-white/10" />
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  openSheet(item.sheet);
                }}
                className={`${ITEM} ${item.danger ? "text-[#ffb3b3]" : "text-zinc-100"}`}
              >
                {item.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
