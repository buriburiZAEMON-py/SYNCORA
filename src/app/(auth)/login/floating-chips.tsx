import type { CSSProperties, ReactNode } from "react";

import styles from "./login.module.css";

function Chip({
  at,
  tilt,
  delay,
  far,
  children,
}: {
  at: CSSProperties;
  tilt: number;
  delay: number;
  far?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`${styles.chip} ${far ? styles.chipFar : ""}`}
      style={{ ...at, transform: `rotate(${tilt}deg)` }}
    >
      <div className={`${styles.chipBody} ${styles.glass}`} style={{ animationDelay: `${delay}s` }}>
        {children}
      </div>
    </div>
  );
}

/** Glass chips that gently bob around the login card (wide screens only). Decoration. */
export function FloatingChips({ className = "" }: { className?: string }) {
  return (
    <div className={`${styles.chips} ${className}`} aria-hidden="true">
      <Chip at={{ left: "8%", top: 110 }} tilt={-6} delay={0}>
        <span className={styles.chipTick}>
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="#141418"
            strokeWidth="4"
            strokeLinecap="round"
          >
            <path d="M5 12l5 5L20 7" />
          </svg>
        </span>
        Olga marked it done
      </Chip>
      <Chip at={{ left: "11%", top: 300 }} tilt={4} delay={-2.5}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#c6ff3d"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
        <b style={{ fontVariantNumeric: "tabular-nums" }}>2d 4h 15m</b> left
      </Chip>
      <Chip at={{ right: "7%", top: 130 }} tilt={5} delay={-4}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#ff4fa3"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <path d="M4 5h16v11H8l-4 4z" />
        </svg>
        Ann posted an update
      </Chip>
      <div className={styles.chip} style={{ right: "8%", top: 340, transform: "rotate(-4deg)" }}>
        <div className={styles.chipSticker} style={{ animationDelay: "-1.2s" }}>
          nudge sent to Sam
        </div>
      </div>
      <Chip at={{ right: "20%", top: 40 }} tilt={-3} delay={-3.3} far>
        Riya: on it!
      </Chip>
      <Chip at={{ left: "3%", top: 210 }} tilt={6} delay={-5} far>
        👍 4 · ✅ 2
      </Chip>
    </div>
  );
}
