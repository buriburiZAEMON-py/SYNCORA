"use client";

import { useActionState } from "react";

import type { ActionResult } from "@/lib/actions";

import { createGroup } from "./actions";

const inputClass = "field w-full py-2 text-base";

/** 3.1 Create a group. Lives in the "New group" sheet (9B clean layouts). */
export function CreateGroupForm() {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    createGroup,
    null,
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
        Name
        <input
          name="name"
          required
          maxLength={80}
          placeholder="Group name"
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
        <span>
          Description <span className="text-zinc-400">(optional)</span>
        </span>
        <textarea name="description" maxLength={500} rows={2} className={inputClass} />
      </label>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-[#ff9a9a]">
          {state.message}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary min-h-12 w-full">
        {pending ? "Creating…" : "Create group"}
      </button>
    </form>
  );
}
