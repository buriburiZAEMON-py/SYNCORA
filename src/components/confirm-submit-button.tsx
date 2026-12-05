"use client";

import { useFormStatus } from "react-dom";

/** A submit button that asks "are you sure?" first. Used for destructive actions (3.5). */
export function ConfirmSubmitButton({
  confirmMessage,
  children,
  className,
}: {
  confirmMessage: string;
  children: React.ReactNode;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      onClick={(e) => {
        if (!window.confirm(confirmMessage)) e.preventDefault();
      }}
      className={
        className ?? "btn min-h-10 border-[#ff9a9a]/35 px-3.5 text-[#ff9a9a] hover:bg-[#ff4f4f]/10"
      }
    >
      {pending ? "Working…" : children}
    </button>
  );
}
