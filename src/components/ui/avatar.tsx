import type { ReactNode } from "react";

import type { AvatarKey } from "@/lib/profiles/avatars";

const BG: Record<AvatarKey, string> = {
  spray: "#ff4fa3",
  plane: "#3d6bff",
  clock: "#ffb23d",
  bolt: "#2b2b35",
  rocket: "#9fd8ff",
  cassette: "#c6ff3d",
  cactus: "#b8a6ff",
  ghost: "#ff7a59",
  planet: "#ffd76a",
  phones: "#7ef0c4",
};

const INK = "#141418";
const LIME = "#c6ff3d";
const PINK = "#ff4fa3";
const WHITE = "#ffffff";

const ART: Record<AvatarKey, ReactNode> = {
  spray: (
    <>
      <rect x="37" y="38" width="26" height="45" rx="7" fill={LIME} />
      <rect x="41" y="29" width="18" height="10" rx="3" fill={WHITE} />
      <rect x="46.5" y="22" width="7" height="7" rx="1.5" fill={INK} />
      <path d="M37 52 L63 52 M37 70 L63 70" fill="none" />
      <path d="M42 42 L42 48" fill="none" stroke={WHITE} strokeOpacity=".8" strokeWidth="2.5" />
      <g stroke="none" fill={WHITE}>
        <circle cx="65" cy="20" r="2.6" />
        <circle cx="71" cy="15" r="1.9" />
        <circle cx="72" cy="24" r="1.9" />
        <circle cx="77" cy="19" r="1.4" />
      </g>
    </>
  ),
  plane: (
    <>
      <path d="M16 74 Q28 64 38 72" fill="none" stroke={LIME} strokeDasharray="3 5" />
      <path d="M20 52 L80 26 L63 77 L50 61 Z" fill={WHITE} />
      <path d="M50 61 L80 26 L44 66 Z" fill="#dfe6ff" />
      <path d="M50 61 L80 26" fill="none" />
    </>
  ),
  clock: (
    <>
      <circle cx="32" cy="30" r="8" fill={PINK} />
      <circle cx="68" cy="30" r="8" fill={PINK} />
      <path d="M37 77 L32 84 M63 77 L68 84" fill="none" />
      <circle cx="50" cy="55" r="25" fill={WHITE} />
      <circle cx="50" cy="55" r="19" fill="none" strokeOpacity=".15" strokeWidth="2" />
      <path d="M50 55 L50 41 M50 55 L60 61" fill="none" strokeWidth="3.5" />
      <circle cx="50" cy="55" r="2.5" fill={INK} stroke="none" />
    </>
  ),
  bolt: (
    <>
      <path d="M57 15 L30 56 L47 56 L41 85 L71 42 L54 42 L61 15 Z" fill={LIME} />
      <path d="M55 22 L40 48" fill="none" stroke={WHITE} strokeOpacity=".75" strokeWidth="2.5" />
      <circle cx="75" cy="24" r="3" fill={PINK} stroke="none" />
      <circle cx="24" cy="72" r="2.4" fill={WHITE} stroke="none" />
      <circle cx="78" cy="66" r="1.8" fill={WHITE} stroke="none" />
    </>
  ),
  rocket: (
    <>
      <path d="M43 66 Q50 90 57 66 Z" fill="#ffb23d" />
      <path d="M46 66 Q50 80 54 66 Z" fill="#fff1b8" stroke="none" />
      <path d="M40 55 L29 70 L41 67 Z" fill={PINK} />
      <path d="M60 55 L71 70 L59 67 Z" fill={PINK} />
      <path d="M50 15 C63 26 65 47 60 67 L40 67 C35 47 37 26 50 15 Z" fill={WHITE} />
      <circle cx="50" cy="40" r="7" fill="#3d6bff" />
      <circle cx="48" cy="38" r="2" fill={WHITE} stroke="none" />
    </>
  ),
  cassette: (
    <>
      <rect x="19" y="29" width="62" height="44" rx="7" fill="#1d1d24" />
      <rect x="26" y="35" width="48" height="14" rx="3" fill={PINK} stroke="none" />
      <path d="M30 42 L58 42" fill="none" stroke={WHITE} strokeOpacity=".7" strokeWidth="2" />
      <rect x="31" y="53" width="38" height="13" rx="6.5" fill="#2e2e37" stroke="none" />
      <circle cx="39" cy="59.5" r="4.5" fill={WHITE} stroke="none" />
      <circle cx="61" cy="59.5" r="4.5" fill={WHITE} stroke="none" />
      <path d="M32 73 L36 67 L64 67 L68 73" fill="none" stroke={LIME} strokeWidth="2.5" />
    </>
  ),
  cactus: (
    <>
      <path d="M42 50 L34 50 C31 50 30 48 30 45 L30 38" fill="none" strokeWidth="13" />
      <path d="M42 50 L34 50 C31 50 30 48 30 45 L30 38" fill="none" stroke={LIME} strokeWidth="7" />
      <path d="M58 44 L66 44 C69 44 70 42 70 39 L70 32" fill="none" strokeWidth="13" />
      <path d="M58 44 L66 44 C69 44 70 42 70 39 L70 32" fill="none" stroke={LIME} strokeWidth="7" />
      <rect x="41" y="22" width="18" height="48" rx="9" fill={LIME} />
      <path d="M50 30 L50 62" fill="none" strokeOpacity=".3" strokeWidth="2" />
      <path d="M33 68 L67 68 L62 86 L38 86 Z" fill={PINK} />
      <circle cx="50" cy="19" r="4" fill={WHITE} />
    </>
  ),
  ghost: (
    <>
      <path
        d="M30 80 L30 46 C30 30 40 22 50 22 C60 22 70 30 70 46 L70 80 L63 74 L56 80 L50 74 L44 80 L37 74 Z"
        fill={WHITE}
      />
      <path d="M37 40 C38 33 43 29 48 28" fill="none" strokeOpacity=".15" strokeWidth="2.5" />
      <ellipse cx="43" cy="47" rx="3.2" ry="4.2" fill={INK} stroke="none" />
      <ellipse cx="57" cy="47" rx="3.2" ry="4.2" fill={INK} stroke="none" />
      <circle cx="38" cy="56" r="3" fill={PINK} stroke="none" opacity=".8" />
      <circle cx="62" cy="56" r="3" fill={PINK} stroke="none" opacity=".8" />
      <path d="M46 57 Q50 60 54 57" fill="none" strokeWidth="2.5" />
    </>
  ),
  planet: (
    <>
      <circle cx="50" cy="52" r="19" fill="#3d6bff" />
      <path
        d="M38 44 C42 40 48 39 52 40"
        fill="none"
        stroke={WHITE}
        strokeOpacity=".6"
        strokeWidth="2.5"
      />
      <g transform="rotate(-18 50 54)" fill="none">
        <ellipse cx="50" cy="54" rx="34" ry="9" strokeWidth="7" />
        <ellipse cx="50" cy="54" rx="34" ry="9" stroke={LIME} strokeWidth="3.5" />
      </g>
      <g stroke="none" fill={WHITE}>
        <circle cx="24" cy="26" r="2.4" />
        <circle cx="78" cy="78" r="2" />
        <circle cx="76" cy="22" r="1.5" />
      </g>
    </>
  ),
  phones: (
    <>
      <path d="M26 60 C26 28 74 28 74 60" fill="none" strokeWidth="9" />
      <path d="M26 60 C26 28 74 28 74 60" fill="none" stroke={WHITE} strokeWidth="4" />
      <rect x="18" y="53" width="16" height="26" rx="8" fill={PINK} />
      <rect x="66" y="53" width="16" height="26" rx="8" fill={PINK} />
      <path
        d="M22 59 L22 66 M70 59 L70 66"
        fill="none"
        stroke={WHITE}
        strokeOpacity=".75"
        strokeWidth="2.5"
      />
      <path d="M46 58 L46 70 M46 58 L55 55 L55 67" fill="none" strokeWidth="2.8" />
      <circle cx="43" cy="71" r="3.5" fill={INK} stroke="none" />
      <circle cx="52" cy="68" r="3.5" fill={INK} stroke="none" />
    </>
  ),
};

/**
 * One of the 10 built-in avatars, drawn inline (no image request, crisp at any size).
 * Decorative by default; pass `label` when the avatar is the only thing naming its control.
 */
export function Avatar({
  kind,
  size = 40,
  label,
  className,
}: {
  kind: AvatarKey;
  size?: number;
  label?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={className}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      stroke={INK}
      strokeWidth="3"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <circle cx="50" cy="50" r="50" fill={BG[kind]} stroke="none" />
      <ellipse cx="38" cy="26" rx="34" ry="20" fill={WHITE} opacity=".16" stroke="none" />
      <circle
        cx="50"
        cy="50"
        r="48.5"
        fill="none"
        stroke={WHITE}
        strokeOpacity=".35"
        strokeWidth="1.5"
      />
      <ellipse cx="50" cy="86" rx="22" ry="3.5" fill="#000000" opacity=".18" stroke="none" />
      {ART[kind]}
    </svg>
  );
}
