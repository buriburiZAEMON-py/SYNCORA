"use client";

import { useActionState } from "react";

import type { ActionResult } from "@/lib/actions";

import { createGroup } from "./actions";

const inputClass = "field w-full py-2 text-base";

export function CreateGroupForm() {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    createGroup,
    null,
  );

  return (
    <form
      action={formAction}
      id="create-group"
      className="glass flex scroll-mt-24 flex-col gap-4 p-5 sm:p-6"
    >
      <h2 className="text-xl font-bold">Create a group</h2>
      <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
        Name
        <input
          name="name"
          required
          maxLength={80}
          placeholder="Hackathon crew"
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1.5 text-sm text-zinc-300">
        Description <span className="text-zinc-400">(optional)</span>
        <textarea name="description" maxLength={500} rows={2} className={inputClass} />
      </label>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-[#ff9a9a]">
          {state.message}
        </p>
      )}
      <button type="submit" disabled={pending} className="btn btn-primary self-start px-6">
        {pending ? "Creating…" : "Create group"}
      </button>
    </form>
  );
}
