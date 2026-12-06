"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A dialog for the rarely used things (9B clean layouts): forms that used to sit on the page
 * as big boxes now open here. Centred on wide screens, a bottom sheet on phones. Opened by
 * any `OpenSheetButton` (or menu item) that names its id; Escape, the ✕ or a click on the
 * dimmed backdrop closes it.
 */
export function Sheet({
  id,
  title,
  description,
  openOnLoad = false,
  wide = false,
  children,
}: {
  id: string;
  title: string;
  description?: ReactNode;
  /** Open right away, e.g. after the server sent you back with an error for this form. */
  openOnLoad?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (openOnLoad && !ref.current?.open) ref.current?.showModal();
  }, [openOnLoad]);

  return (
    <dialog
      ref={ref}
      id={id}
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className={`m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-hidden rounded-[2rem] border border-white/10 bg-[rgb(22_22_28/0.88)] p-0 text-zinc-100 shadow-[0_40px_120px_rgb(0_0_0/0.55)] backdrop-blur-2xl backdrop:bg-[#060608]/70 backdrop:backdrop-blur-sm max-sm:mb-0 max-sm:max-h-[90dvh] max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none ${wide ? "max-w-xl" : "max-w-md"}`}
    >
      {/* Scrolls inside the rounded panel with a thin, quiet scrollbar (kept clear of the corners). */}
      <div className="sheet-scroll my-5 flex max-h-[calc(100dvh-4.5rem)] flex-col gap-4 overflow-y-auto overscroll-contain px-6 pt-1 pb-2 max-sm:max-h-[calc(90dvh-2.5rem)] sm:my-6 sm:max-h-[calc(100dvh-5rem)] sm:px-8 sm:pt-2">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-2xl font-bold tracking-tight break-words">
            {title}
          </h2>
          <CloseSheetButton
            aria-label="Close"
            className="-mt-1 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </CloseSheetButton>
        </div>
        {description && <div className="-mt-2 text-zinc-400">{description}</div>}
        {children}
      </div>
    </dialog>
  );
}

export function openSheet(id: string) {
  const el = document.getElementById(id);
  if (el instanceof HTMLDialogElement && !el.open) el.showModal();
}

/** A button that opens the sheet with this id. */
export function OpenSheetButton({
  target,
  className,
  children,
  ...rest
}: {
  target: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      className={className}
      onClick={() => openSheet(target)}
      {...rest}
    >
      {children}
    </button>
  );
}

/** Closes the sheet it sits in. */
export function CloseSheetButton({
  className,
  children,
  ...rest
}: {
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={(e) => e.currentTarget.closest("dialog")?.close()}
      {...rest}
    >
      {children}
    </button>
  );
}
