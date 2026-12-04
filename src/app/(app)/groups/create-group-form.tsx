"use client";

import { useActionState } from "react";

import type { ActionResult } from "@/lib/actions";

import { createGroup } from "./actions";

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-950";

export function CreateGroupForm() {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    createGroup,
    null,
  );

  return (
    <form
      action={formAction}
      className="flex flex-col gap-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <h2 className="font-semibold">Create a group</h2>
      <label className="flex flex-col gap-1 text-sm">
        Name
        <input
          name="name"
          required
          maxLength={80}
          placeholder="Hackathon crew"
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Description <span className="text-zinc-500">(optional)</span>
        <textarea name="description" maxLength={500} rows={2} className={inputClass} />
      </label>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-md bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? "Creating…" : "Create group"}
      </button>
    </form>
  );
}
