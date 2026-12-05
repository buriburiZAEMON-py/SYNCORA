import { useId } from "react";

/**
 * The SYNCORA app mark: the marker "S" with the pink spray dot on a glossy dark tile. The
 * same art as the favicon, app icons and public/brand/syncora-logo.png (tile gradient, soft
 * lime glow, top shine, rim, dropped shadow under the S). Drawn inline so it stays sharp.
 */
export function SprayMark({ size = 36 }: { size?: number }) {
  // Unique ids: the mark may appear more than once on a page.
  const id = useId().replace(/:/g, "");
  const tile = `${id}-tile`;
  const lime = `${id}-lime`;
  const glow = `${id}-glow`;
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden="true">
      <defs>
        <linearGradient id={tile} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#22222a" />
          <stop offset="1" stopColor="#121216" />
        </linearGradient>
        <linearGradient id={lime} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dcff7a" />
          <stop offset=".5" stopColor="#c6ff3d" />
          <stop offset="1" stopColor="#a8e61f" />
        </linearGradient>
        <radialGradient id={glow} cx=".5" cy=".55" r=".5">
          <stop offset="0" stopColor="#c6ff3d" stopOpacity=".22" />
          <stop offset="1" stopColor="#c6ff3d" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="120" height="120" rx="28" fill={`url(#${tile})`} />
      <rect width="120" height="120" rx="28" fill={`url(#${glow})`} />
      <rect width="120" height="58" rx="28" fill="#ffffff" opacity=".045" />
      <rect
        x="1"
        y="1"
        width="118"
        height="118"
        rx="27"
        fill="none"
        stroke="#ffffff"
        strokeOpacity=".14"
        strokeWidth="2"
      />
      <g fontFamily="var(--font-permanent-marker), cursive" fontSize="86" textAnchor="middle">
        <text x="60" y="91" fill="#000000" opacity=".35" transform="translate(2 3)">
          S
        </text>
        <text x="58" y="88" fill={`url(#${lime})`}>
          S
        </text>
      </g>
      <circle cx="92" cy="30" r="5.5" fill="#ff4fa3" />
      <circle cx="90.5" cy="28.5" r="1.6" fill="#ffffff" opacity=".7" />
    </svg>
  );
}
