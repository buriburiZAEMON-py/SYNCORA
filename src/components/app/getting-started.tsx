import Link from "next/link";

export type GettingStartedStep = {
  label: string;
  done: boolean;
  /** Where to do it; steps that are done or have no link are plain text. */
  href?: string;
};

/**
 * A small checklist that ticks itself as you go (declutter pass, replaces the "how it works"
 * steps): research shows people learn by doing, not by reading a tour first. It never blocks
 * anything, has no animation, and the page hides it once every step is done.
 */
export function GettingStarted({ steps }: { steps: GettingStartedStep[] }) {
  const done = steps.filter((s) => s.done).length;
  return (
    <section aria-labelledby="getting-started" className="flex flex-col gap-2.5">
      <h2
        id="getting-started"
        className="text-xs font-semibold tracking-[0.12em] text-zinc-400 uppercase"
      >
        Getting started · {done} of {steps.length}
      </h2>
      <ol className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
        {steps.map((s) => {
          const mark = (
            <span
              aria-hidden="true"
              className={`flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${s.done ? "bg-accent text-[#141418]" : "border border-white/30"}`}
            >
              {s.done ? "✓" : ""}
            </span>
          );
          const text = (
            <>
              {mark}
              <span className={s.done ? "text-zinc-400 line-through" : ""}>{s.label}</span>
              <span className="sr-only">{s.done ? " (done)" : " (to do)"}</span>
            </>
          );
          return (
            <li key={s.label}>
              {s.href && !s.done ? (
                <Link
                  href={s.href}
                  className="inline-flex min-h-10 items-center gap-2 font-semibold hover:text-accent"
                >
                  {text} <span aria-hidden="true">›</span>
                </Link>
              ) : (
                <span className="inline-flex min-h-10 items-center gap-2">{text}</span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
