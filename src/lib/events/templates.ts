/**
 * 9.1 Event templates (prd.md F13): pre-fill the create-event form with a title hint, a
 * category and a reminder schedule. Everything stays editable. The keys are the only
 * categories the database accepts (events_category_known).
 */
export const EVENT_CATEGORIES = ["hackathon", "birthday", "exam_week", "meeting"] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export type EventTemplate = {
  key: EventCategory;
  label: string;
  /** Shown as the title placeholder. */
  titleHint: string;
  descriptionHint: string;
  /** Minutes before the deadline (from REMINDER_OFFSET_OPTIONS). */
  offsets: readonly number[];
  /** Extra, more urgent reminders near the deadline for people who haven't finished. */
  escalate: boolean;
};

export const EVENT_TEMPLATES: readonly EventTemplate[] = [
  {
    key: "hackathon",
    label: "Hackathon",
    titleHint: "Register for <hackathon name>",
    descriptionHint: "Registration link, team name, who submits",
    offsets: [10080, 4320, 1440, 120],
    escalate: true,
  },
  {
    key: "birthday",
    label: "Birthday",
    titleHint: "<Name>'s birthday: cake and gift",
    descriptionHint: "Who brings the cake, budget for the gift",
    offsets: [10080, 1440, 120],
    escalate: false,
  },
  {
    key: "exam_week",
    label: "Exam week",
    titleHint: "Finish revising <subject>",
    descriptionHint: "Chapters to cover, past papers",
    offsets: [10080, 4320, 1440],
    escalate: true,
  },
  {
    key: "meeting",
    label: "Meeting",
    titleHint: "<Topic> meeting",
    descriptionHint: "Agenda, link or room",
    offsets: [1440, 60, 15],
    escalate: false,
  },
];

export function categoryLabel(category: string | null | undefined): string | null {
  return EVENT_TEMPLATES.find((t) => t.key === category)?.label ?? null;
}

/**
 * 9.2 Escalation schedule. MUST match public.escalation_schedule() in the database (a unit
 * test and a pgTAP test check both). Rising frequency and urgency near the deadline.
 */
export const ESCALATION_SCHEDULE = [
  { offsetMinutes: 360, level: 1 },
  { offsetMinutes: 180, level: 1 },
  { offsetMinutes: 90, level: 2 },
  { offsetMinutes: 30, level: 2 },
  { offsetMinutes: 10, level: 3 },
] as const;
