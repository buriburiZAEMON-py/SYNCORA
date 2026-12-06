/**
 * Event page decoration (owner pick "B, no box", 2026-12-06): under "Who's done" someone at a
 * laptop under a street lamp sends an update; the "Update sent!" bubble drifts toward the
 * Updates box and a pink ping flashes there. Same line-drawing style as the login street
 * scene. Pure decoration: hidden from screen readers, no clicks. Phones: full width between
 * "Who's done" and Updates (clipped, so nothing scrolls sideways). Desktop: fills the space
 * under "Who's done" and may drift toward Updates. Reduce motion keeps it still (globals).
 */
export function SenderScene({ className = "" }: { className?: string }) {
  const white = "#f4f4f5";
  const marker = { fontFamily: "var(--font-permanent-marker), cursive" };
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none items-end select-none max-lg:overflow-hidden ${className}`}
    >
      {/* Scales down to the free space under "Who's done", never taller than drawn. */}
      <svg
        viewBox="0 0 440 170"
        preserveAspectRatio="xMinYMax meet"
        className="block max-h-[170px] w-full max-lg:h-auto lg:h-full lg:overflow-visible"
      >
        <defs>
          <radialGradient id="sender-lamp" cx="50%" cy="0%" r="85%">
            <stop offset="0" stopColor="rgb(255 236 170 / 0.26)" />
            <stop offset="1" stopColor="rgb(255 236 170 / 0)" />
          </radialGradient>
          <linearGradient id="sender-ground" x1="0" x2="1">
            <stop offset="0" stopColor="rgb(255 255 255 / 0)" />
            <stop offset="0.25" stopColor="rgb(255 255 255 / 0.14)" />
            <stop offset="0.8" stopColor="rgb(255 255 255 / 0.14)" />
            <stop offset="1" stopColor="rgb(255 255 255 / 0)" />
          </linearGradient>
        </defs>

        {/* Street lamp and its glow */}
        <path d="M44 26 L-10 160 L120 160 Z" fill="url(#sender-lamp)" />
        <line x1="44" y1="26" x2="44" y2="160" stroke="#2a2a32" strokeWidth="4" />
        <rect x="35" y="19" width="18" height="7" rx="2" fill="#ffe9a8" />
        <text x="270" y="138" fontSize="34" fill="rgb(255 79 163 / 0.09)" style={marker}>
          SYNC
        </text>
        <line x1="0" y1="160" x2="440" y2="160" stroke="url(#sender-ground)" strokeWidth="1.5" />

        {/* Stool, table and laptop */}
        <line x1="118" y1="134" x2="118" y2="160" stroke="#3a3a44" strokeWidth="3" />
        <line
          x1="102"
          y1="134"
          x2="134"
          y2="134"
          stroke="#3a3a44"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <line x1="176" y1="120" x2="176" y2="160" stroke="#3a3a44" strokeWidth="3" />
        <line
          x1="148"
          y1="120"
          x2="226"
          y2="120"
          stroke="#3a3a44"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M182 118 L204 118 L211 96 L189 96 Z"
          fill="#1d1d24"
          stroke="rgb(255 255 255 / 0.3)"
        />
        <path className="scene-glow" d="M191 114 L202 114 L206 100 L194 100 Z" fill="#c6ff3d" />

        {/* The person */}
        <circle cx="120" cy="76" r="13" fill="none" stroke={white} strokeWidth="3" />
        <line
          x1="120"
          y1="89"
          x2="118"
          y2="132"
          stroke={white}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <rect x="116" y="102" width="5" height="15" rx="2" fill="#c6ff3d" />
        <path
          d="M118 132 L146 134 L146 158"
          fill="none"
          stroke={white}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <g className="scene-hands">
          <path
            d="M120 100 L152 110 L182 114"
            fill="none"
            stroke={white}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>

        {/* The message on its way to the Updates box */}
        <g className="scene-bubble">
          <rect
            x="218"
            y="52"
            width="104"
            height="28"
            rx="14"
            fill="rgb(198 255 61 / 0.14)"
            stroke="rgb(198 255 61 / 0.6)"
          />
          <text x="270" y="70" textAnchor="middle" fontSize="12" fontWeight="600" fill="#e8ffb0">
            Update sent!
          </text>
        </g>
        <g className="scene-ping">
          <circle cx="452" cy="30" r="9" fill="none" stroke="#ff4fa3" strokeWidth="2.5" />
          <circle cx="452" cy="30" r="3.5" fill="#ff4fa3" />
        </g>
      </svg>
    </div>
  );
}
