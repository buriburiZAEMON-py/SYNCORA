import styles from "./login.module.css";

// The street repeats every 480 px (wall, tags) and every 960 px (lamps, skyline),
// so these lists cover screens up to about 2900 px wide.
const TAG_REPEATS = [0, 1, 2, 3, 4, 5, 6];
const LAMP_XS = [200, 1160, 2120, 3080];
const SKY_COPIES = [0, 1, 2, 3, 4];

const BUILDINGS: Array<[number, number, number, number]> = [
  [0, 50, 70, 70],
  [80, 20, 50, 100],
  [140, 60, 90, 60],
  [245, 8, 44, 112],
  [300, 45, 80, 75],
  [395, 70, 110, 50],
  [520, 25, 60, 95],
  [590, 55, 70, 65],
  [672, 0, 38, 120],
  [722, 40, 96, 80],
  [830, 62, 60, 58],
  [900, 30, 60, 90],
];
const WINDOWS: Array<[number, number]> = [
  [92, 34],
  [112, 58],
  [256, 24],
  [270, 60],
  [534, 44],
  [684, 18],
  [740, 56],
  [914, 48],
];

function StickFigure({
  size,
  stroke,
  backStroke,
  can,
  late,
  raiseClass,
  mistClass,
}: {
  size: [number, number];
  stroke: string;
  backStroke: string;
  can: string;
  late?: boolean;
  raiseClass?: string;
  mistClass?: string;
}) {
  const l = late ? ` ${styles.late}` : "";
  return (
    <svg
      width={size[0]}
      height={size[1]}
      viewBox="0 0 80 140"
      overflow="visible"
      fill="none"
      stroke={stroke}
      strokeWidth="4.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g className={styles.armB + l}>
        <path d="M41 46 L41 80" stroke={backStroke} />
      </g>
      <g className={styles.legB + l}>
        <path d="M40 86 L40 136" stroke={backStroke} />
      </g>
      <circle cx="44" cy="18" r="13" />
      <path d="M42 31 L40 86" />
      <g className={styles.legA + l}>
        <path d="M40 86 L40 136" />
      </g>
      <g className={raiseClass}>
        <g className={styles.armA + l}>
          <path d="M41 46 L41 80" />
          <rect x="35" y="78" width="12" height="18" rx="3" fill={can} stroke="none" />
        </g>
      </g>
      <g className={`${mistClass} ${styles.story}`} fill={can} stroke="none">
        <circle cx="84" cy="8" r="4" />
        <circle cx="93" cy="0" r="3" />
        <circle cx="92" cy="14" r="2.5" />
      </g>
    </svg>
  );
}

function PaperPlane({ color, size }: { color: string; size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth="1.9"
      strokeLinejoin="round"
    >
      <path d="M2 12 L22 3 L15 21 L11 13 Z" />
      <path d="M11 13 L22 3" />
    </svg>
  );
}

/**
 * The 6-second street story behind the login card: a reminder arrives by paper
 * plane, he sprays a tick, nudges Sam, Sam sprays a tick too. The world keeps
 * scrolling so the loop never visibly restarts. Decoration only.
 */
export function StreetScene() {
  return (
    <div className={styles.street} aria-hidden="true">
      <div className={`${styles.abs} ${styles.sky}`}>
        {SKY_COPIES.map((k) => (
          <svg key={k} width="960" height="120" viewBox="0 0 960 120" style={{ flex: "0 0 960px" }}>
            <g fill="#17171e">
              {BUILDINGS.map(([x, y, w, h]) => (
                <rect key={x} x={x} y={y} width={w} height={h} />
              ))}
            </g>
            <g fill="#ffd76a" opacity=".35">
              {WINDOWS.map(([x, y]) => (
                <rect key={x} x={x} y={y} width="6" height="8" />
              ))}
            </g>
          </svg>
        ))}
      </div>

      <div className={`${styles.abs} ${styles.wall}`} />
      <div className={`${styles.abs} ${styles.tags}`}>
        {TAG_REPEATS.map((k) => (
          <span key={k}>
            <span className={styles.tagCrew} style={{ left: 40 + k * 480 }}>
              crew
            </span>
            <span className={styles.tagDue} style={{ left: 320 + k * 480 }}>
              due fri!
            </span>
          </span>
        ))}
      </div>
      <div className={`${styles.abs} ${styles.lamps}`}>
        {LAMP_XS.map((x) => (
          <div key={x} className={styles.lamp} style={{ left: x }}>
            <div className={styles.lampCone} />
            <div className={styles.lampPost} />
            <div className={styles.lampArm} />
            <div className={styles.lampBulb} />
          </div>
        ))}
      </div>
      <div className={`${styles.abs} ${styles.ground}`} />

      <div className={`${styles.abs} ${styles.tick} ${styles.story}`}>
        <svg width="140" height="100" viewBox="0 0 140 100">
          <path
            className={styles.draw}
            d="M10 50 L45 85 L130 5"
            fill="none"
            stroke="#c6ff3d"
            strokeWidth="10"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className={`${styles.abs} ${styles.tick2} ${styles.story}`}>
        <svg width="110" height="80" viewBox="0 0 110 80">
          <path
            className={styles.draw2}
            d="M8 40 L36 68 L102 4"
            fill="none"
            stroke="#ff4fa3"
            strokeWidth="9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className={`${styles.abs} ${styles.sam}`}>
        <div className={styles.bob}>
          <StickFigure
            size={[82, 143]}
            stroke="rgba(255,255,255,.8)"
            backStroke="rgba(255,255,255,.45)"
            can="#ff4fa3"
            late
            raiseClass={styles.raise2}
            mistClass={styles.mist2}
          />
        </div>
      </div>
      <div className={`${styles.abs} ${styles.walker} ${styles.bob}`}>
        <StickFigure
          size={[96, 168]}
          stroke="#ffffff"
          backStroke="rgba(255,255,255,.6)"
          can="#c6ff3d"
          raiseClass={styles.raise}
          mistClass={styles.mist}
        />
      </div>

      <div className={`${styles.abs} ${styles.plane1} ${styles.story}`}>
        <PaperPlane color="#c6ff3d" size={34} />
      </div>
      <div className={`${styles.abs} ${styles.plane2} ${styles.story}`}>
        <PaperPlane color="#ff4fa3" size={26} />
      </div>

      <div className={`${styles.bubble} ${styles.glass} ${styles.b1} ${styles.story}`}>
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#c6ff3d"
          strokeWidth="2"
        >
          <path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10 21h4" />
        </svg>
        HackFest is due in 1 hour
      </div>
      <div className={`${styles.bubble} ${styles.b2} ${styles.story}`}>Done! Nudging Sam…</div>
      <div className={`${styles.bubble} ${styles.b3} ${styles.story}`}>
        Sam&apos;s done too · 5 of 5
      </div>
    </div>
  );
}
