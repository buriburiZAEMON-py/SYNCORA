"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { REACTIONS } from "@/lib/updates/text";

type Action = (formData: FormData) => Promise<void>;

/**
 * 9A Options for one update or reply, opened by right-click, a long press (phones) or the
 * keyboard's menu key / Shift+F10 on the focused message. Shows only what the person may do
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
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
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
            className="rounded-md border border-zinc-300 bg-transparent p-2 text-sm dark:border-zinc-700"
          />
        ) : (
          <input
            id={`edit-${Object.values(hidden).at(-1)}`}
            name="body"
            required
            autoFocus
            maxLength={edit.maxLength}
            defaultValue={edit.body}
            className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700"
          />
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-3 py-1 text-xs font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Save
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="rounded-md border border-zinc-300 px-3 py-1 text-xs dark:border-zinc-700"
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  const itemClass =
    "block w-full rounded px-3 py-1.5 text-left text-sm hover:bg-zinc-100 focus:bg-zinc-100 focus:outline-none dark:hover:bg-zinc-800 dark:focus:bg-zinc-800";

  return (
    <div
      ref={wrapper}
      tabIndex={hasOptions ? 0 : undefined}
      aria-label={
        hasOptions
          ? `${label}. Right-click, long-press or press the menu key for options.`
          : undefined
      }
      aria-haspopup={hasOptions ? "menu" : undefined}
      className={
        hasOptions
          ? "rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 [-webkit-touch-callout:none]"
          : undefined
      }
      onContextMenu={(e) => {
        if (!hasOptions) return;
        e.preventDefault();
        openAt(e.clientX, e.clientY);
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== "touch" || !hasOptions) return;
        const { clientX, clientY } = e;
        press.current = setTimeout(() => openAt(clientX, clientY), 500);
      }}
      onPointerUp={() => press.current && clearTimeout(press.current)}
      onPointerMove={() => press.current && clearTimeout(press.current)}
      onPointerCancel={() => press.current && clearTimeout(press.current)}
    >
      {children}
      {menu && (
        <div
          ref={menuRef}
          role="menu"
          aria-label={`Options for ${label.toLowerCase()}`}
          onKeyDown={onMenuKeyDown}
          style={{ position: "fixed", left: menu.x, top: menu.y }}
          className="z-50 min-w-40 rounded-lg border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          {react && (
            <form
              action={react.action}
              className="flex gap-0.5 border-b border-zinc-200 p-1 dark:border-zinc-700"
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
                    className={`rounded-full px-1.5 py-0.5 text-lg focus:outline-2 focus:outline-sky-500 ${
                      isMine
                        ? "bg-sky-100 dark:bg-sky-950"
                        : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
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
              <button
                type="submit"
                role="menuitem"
                className={`${itemClass} text-red-700 dark:text-red-400`}
              >
                Delete
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
