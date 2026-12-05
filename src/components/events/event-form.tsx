"use client";

import { useActionState, useState } from "react";

import type { ActionResult } from "@/lib/actions";
import { ESCALATION_SCHEDULE, EVENT_TEMPLATES } from "@/lib/events/templates";
import { formatOffset } from "@/lib/time/deadline";
import { REMINDER_OFFSET_OPTIONS } from "@/lib/validation/events";

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-base dark:border-zinc-700 dark:bg-zinc-950";

type Props = {
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
  groupId: string;
  eventId?: string;
  /** The user's IANA timezone: the deadline is typed in this zone. */
  timezone: string;
  defaults: {
    title: string;
    description: string;
    deadlineLocal: string;
    offsets: readonly number[];
    category: string | null;
    escalate: boolean;
  };
  submitLabel: string;
  /** Creating: picking a type also fills in its reminder schedule (9.1). Editing: label only. */
  applyTemplates?: boolean;
};

const escalationText = ESCALATION_SCHEDULE.map((s) =>
  formatOffset(s.offsetMinutes).replace(/ before$/, ""),
).join(", ");

/** 4.1 / 4.4 / 4.5 Create or edit an event: title, description, deadline, reminder times. */
export function EventForm({
  action,
  groupId,
  eventId,
  timezone,
  defaults,
  submitLabel,
  applyTemplates = false,
}: Props) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(action, null);
  const [category, setCategory] = useState(defaults.category ?? "");
  // The reminder choices shown; replaced when a template is picked while creating.
  const [preset, setPreset] = useState({
    offsets: defaults.offsets,
    escalate: defaults.escalate,
    n: 0,
  });
  const template = EVENT_TEMPLATES.find((t) => t.key === category);

  function pickType(key: string) {
    setCategory(key);
    const t = EVENT_TEMPLATES.find((x) => x.key === key);
    if (applyTemplates && t) {
      setPreset((p) => ({ offsets: t.offsets, escalate: t.escalate, n: p.n + 1 }));
    }
  }

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <input type="hidden" name="groupId" value={groupId} />
      {eventId && <input type="hidden" name="eventId" value={eventId} />}

      <label className="flex flex-col gap-1 text-sm">
        Type{" "}
        <span className="text-zinc-500">
          (optional{applyTemplates ? ", fills in suggested reminders" : ""})
        </span>
        <select
          name="category"
          value={category}
          onChange={(e) => pickType(e.target.value)}
          className={inputClass}
        >
          <option value="">No type</option>
          {EVENT_TEMPLATES.map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1 text-sm">
        Title
        <input
          name="title"
          required
          maxLength={120}
          defaultValue={defaults.title}
          placeholder={template?.titleHint ?? "Submit hackathon project"}
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Description <span className="text-zinc-500">(optional)</span>
        <textarea
          name="description"
          maxLength={2000}
          rows={3}
          defaultValue={defaults.description}
          placeholder={template?.descriptionHint}
          className={inputClass}
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Deadline
        <input
          type="datetime-local"
          name="deadlineLocal"
          required
          defaultValue={defaults.deadlineLocal}
          className={inputClass}
        />
        <span className="text-xs text-zinc-500">
          In your timezone: <strong>{timezone}</strong>
        </span>
      </label>

      {/* key: picking a template re-renders the checkboxes with its schedule. */}
      <fieldset key={preset.n} className="flex flex-col gap-1 text-sm">
        <legend className="mb-1">Remind everyone</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {REMINDER_OFFSET_OPTIONS.map((minutes) => (
            <label key={minutes} className="flex items-center gap-2">
              <input
                type="checkbox"
                name="offsets"
                value={minutes}
                defaultChecked={preset.offsets.includes(minutes)}
              />
              {formatOffset(minutes)}
            </label>
          ))}
        </div>
        <label className="mt-2 flex items-start gap-2">
          <input
            type="checkbox"
            name="escalate"
            defaultChecked={preset.escalate}
            className="mt-1"
          />
          <span>
            Escalate for people who haven&apos;t finished: extra, more urgent reminders{" "}
            {escalationText} before the deadline.
          </span>
        </label>
      </fieldset>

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
        {pending ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}
