/**
 * The SYNCORA app mark: the marker "S" with the pink spray dot on a dark tile, the same art
 * as public/brand/syncora-logo.png and the app icons. Drawn inline so it stays sharp.
 */
export function SprayMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id="spray-mark-lime" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dcff7a" />
          <stop offset=".5" stopColor="#c6ff3d" />
          <stop offset="1" stopColor="#a8e61f" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" rx="28" fill="#1b1b21" />
      <rect
        x="1"
        y="1"
        width="118"
        height="118"
        rx="27"
        fill="none"
        stroke="#ffffff"
        strokeOpacity=".16"
        strokeWidth="2"
      />
      <g fontFamily="var(--font-permanent-marker), cursive" fontSize="86" textAnchor="middle">
        <text x="60" y="91" fill="#000000" opacity=".35">
          S
        </text>
        <text x="58" y="88" fill="url(#spray-mark-lime)">
          S
        </text>
      </g>
      <circle cx="92" cy="30" r="5.5" fill="#ff4fa3" />
      <circle cx="90.5" cy="28.5" r="1.6" fill="#ffffff" opacity=".7" />
    </svg>
  );
}
