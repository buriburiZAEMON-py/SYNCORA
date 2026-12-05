/**
 * The smooth loader (9B.2, approved motion): a lime ring that grows and shrinks as it turns,
 * around a pink dot, like the C of SYNCORA. With reduce motion it stands still.
 */
export function CLoader({ label = "Loading", size = 72 }: { label?: string; size?: number }) {
  return (
    <span role="status" className="inline-flex flex-col items-center gap-3">
      <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
        <circle
          cx="60"
          cy="60"
          r="38"
          fill="none"
          stroke="rgb(255 255 255 / 0.1)"
          strokeWidth="12"
        />
        <g className="origin-center motion-safe:animate-[c-spin_1.1s_cubic-bezier(.6,.1,.4,.9)_infinite]">
          <circle
            cx="60"
            cy="60"
            r="38"
            fill="none"
            stroke="#c6ff3d"
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray="90 240"
            className="motion-safe:animate-[c-dash_1.6s_ease-in-out_infinite]"
          />
        </g>
        <circle cx="60" cy="60" r="6" fill="#ff4fa3" />
      </svg>
      <span className="sr-only">{label}</span>
    </span>
  );
}
