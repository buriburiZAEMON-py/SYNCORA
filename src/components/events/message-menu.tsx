"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { REACTIONS } from "@/lib/updates/text";

type Action = (formData: FormData) => Promise<void>;

/**
 * 9A Options for one update or reply, opened by a double-click (mouse), a double-tap (phones),
 * right-click (mouse) or the keyboard's menu key / Shift+F10 on the focused message. A long press
 * on a phone keeps the phone's own behaviour (select and copy text). Shows only what the person may do
 * (the database re-checks everything): reactions (replies), Edit (own), Delete (by role).
 * Nothing to offer: the browser's normal menu stays.
 */
export function MessageMenu({
  children,
  label,
  hidden,
  edit,
  remove,
  react,
}: {
  children: React.ReactNode;
  /** Describes the message for screen readers, e.g. "Reply by Mia". */
  label: string;
  /** Hidden form fields every action needs (groupId, eventId, and the message id). */
  hidden: Record<string, string>;
  edit?: { action: Action; body: string; maxLength: number; multiline: boolean };
  remove?: { action: Action; confirm: string };
  react?: { action: Action; mine: string | null };
}) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  // Last pointer seen on this message, and the last touch tap (for double-tap detection).
  const pointer = useRef<string>("mouse");
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const hasOptions = !!(edit || remove || react);

  const close = useCallback((refocus: boolean) => {
    setMenu(null);
    if (refocus) wrapper.current?.focus();
  }, []);

  function openAt(x: number, y: number) {
    if (!hasOptions) return;
    // Opened from the keyboard: there is no pointer position, so use the message itself.
    if (x === 0 && y === 0 && wrapper.current) {
      const r = wrapper.current.getBoundingClientRect();
      x = r.left + 16;
      y = r.top + 16;
    }
    setMenu({ x, y });
  }

  // Keep the menu on screen, focus its first item, and close it on outside click/scroll.
  useEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const x = Math.max(8, Math.min(menu.x, window.innerWidth - r.width - 8));
      const y = Math.max(8, Math.min(menu.y, window.innerHeight - r.height - 8));
      el.style.left = `${x}px`;
      el.style.top = `${y}px`;
      el.querySelector<HTMLElement>("[role^='menuitem']")?.focus();
    }
    const onDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) close(false);
    };
    const onScroll = () => close(false);
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onScroll);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onScroll);
    };
  }, [menu, close]);

  /** Taps and clicks on links, buttons or fields inside the message keep their own meaning. */
  function onControl(target: EventTarget) {
    return (
      target instanceof Element &&
      !!target.closest("a, button, input, textarea, select, summary, label")
    );
  }

  function openFromPointer(x: number, y: number) {
    // A double-click also selects the word under the pointer: drop that selection.
    window.getSelection()?.removeAllRanges();
    openAt(x, y);
  }

  function onMenuKeyDown(e: React.KeyboardEvent) {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>("[role^='menuitem']") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
    } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
      e.preventDefault();
      items[(i + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
      e.preventDefault();
      items[(i - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  const fields = Object.entries(hidden).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));

  if (editing && edit) {
    return (
      <form action={edit.action} className="flex flex-col gap-2">
        {fields}
        <label className="sr-only" htmlFor={`edit-${Object.values(hidden).at(-1)}`}>
          Edit {label.toLowerCase()}
        </label>
        {edit.multiline ? (
          <textarea
            id={`edit-${Object.values(hidden).at(-1)}`}
            name="body"
            required
            autoFocus
            maxLength={edit.maxLength}
            rows={3}
            defaultValue={edit.body}
            className="field py-2 text-sm"
          />
        ) : (
          <input
            id={`edit-${Object.values(hidden).at(-1)}`}
            name="body"
            required
            autoFocus
            maxLength={edit.maxLength}
            defaultValue={edit.body}
            className="field text-sm"
          />
        )}
        <div className="flex gap-2">
          <button type="submit" className="btn btn-primary min-h-9 px-3.5 text-xs">
            Save
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="btn min-h-9 px-3.5 text-xs"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  const itemClass =
    "block min-h-10 w-full rounded-xl px-3 text-left text-sm hover:bg-white/10 focus:bg-white/10 focus:outline-none";

  return (
    <div
      ref={wrapper}
      tabIndex={hasOptions ? 0 : undefined}
      aria-label={
        hasOptions
          ? `${label}. Double-click, double-tap or press the menu key for options.`
          : undefined
      }
      aria-haspopup={hasOptions ? "menu" : undefined}
      className={
        hasOptions
          ? "rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent touch-manipulation"
          : undefined
      }
      onPointerDown={(e) => {
        pointer.current = e.pointerType;
      }}
      onContextMenu={(e) => {
        // Right-click with a mouse. On phones this event is a long press: leave it to the phone.
        if (!hasOptions || pointer.current === "touch") return;
        e.preventDefault();
        openAt(e.clientX, e.clientY);
      }}
      onDoubleClick={(e) => {
        if (!hasOptions || pointer.current === "touch" || onControl(e.target)) return;
        openFromPointer(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        // Double-tap: two quick taps close together. (Phones don't reliably send dblclick.)
        if (e.pointerType !== "touch" || !hasOptions || onControl(e.target)) return;
        const now = e.timeStamp;
        const prev = lastTap.current;
        if (prev && now - prev.t < 350 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30) {
          lastTap.current = null;
          e.preventDefault();
          openFromPointer(e.clientX, e.clientY);
        } else {
          lastTap.current = { t: now, x: e.clientX, y: e.clientY };
        }
      }}
    >
      {children}
      {/* Rendered on <body>, so a scrolling or blurred box around the message can't clip it. */}
      {menu &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={`Options for ${label.toLowerCase()}`}
            onKeyDown={onMenuKeyDown}
            style={{ position: "fixed", left: menu.x, top: menu.y }}
            className="z-50 min-w-52 rounded-2xl border border-white/20 bg-[#1c1c22]/95 p-2 shadow-[inset_0_1px_0_rgb(255_255_255/0.15),0_20px_50px_rgb(0_0_0/0.55)] backdrop-blur-xl"
          >
            {react && (
              <form
                action={react.action}
                className="mb-1.5 flex justify-between gap-0.5 border-b border-white/10 px-1 pb-2"
              >
                {fields}
                {REACTIONS.map((r) => {
                  const isMine = react.mine === r.key;
                  return (
                    <button
                      key={r.key}
                      type="submit"
                      name="reaction"
                      value={isMine ? "" : r.key}
                      role="menuitemradio"
                      aria-checked={isMine}
                      aria-label={isMine ? `${r.label} (yours: remove)` : r.label}
                      className={`flex size-9 items-center justify-center rounded-lg text-lg focus:outline-2 focus:outline-accent ${
                        isMine ? "bg-accent/20" : "hover:bg-white/10"
                      }`}
                    >
                      <span aria-hidden>{r.emoji}</span>
                    </button>
                  );
                })}
              </form>
            )}
            {edit && (
              <button
                type="button"
                role="menuitem"
                className={itemClass}
                onClick={() => {
                  setMenu(null);
                  setEditing(true);
                }}
              >
                Edit
              </button>
            )}
            {remove && (
              <form
                action={remove.action}
                onSubmit={(e) => {
                  if (!window.confirm(remove.confirm)) e.preventDefault();
                }}
              >
                {fields}
                <button type="submit" role="menuitem" className={`${itemClass} text-[#ff9a9a]`}>
                  Delete
                </button>
              </form>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
