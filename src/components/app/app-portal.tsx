import styles from "./app-portal.module.css";

const LEFT = ["S", "Y", "N"];
const RIGHT = ["O", "R", "A"];

/** The C letter portal shown when the app starts (look A, owner decision 2026-12-05). */
export function AppPortal() {
  // Its reduce-motion gate script lives in the root layout (src/app/layout.tsx).
  return (
    <>
      <div className={styles.portal} aria-hidden="true">
        <div className={`${styles.layer} ${styles.night}`}>
          <div className={`${styles.word} ${styles.windowWord}`}>
            {LEFT.map((l) => (
              <span key={l}>{l}</span>
            ))}
            <span className={`${styles.zoom} ${styles.windowC}`}>C</span>
            {RIGHT.map((l) => (
              <span key={l}>{l}</span>
            ))}
            <span>.</span>
          </div>
        </div>
        <div className={styles.layer}>
          <div className={`${styles.word} ${styles.topWord}`}>
            {LEFT.map((l) => (
              <span key={l} className={styles.left}>
                {l}
              </span>
            ))}
            <span className={styles.zoom}>
              <span className={styles.whiteC}>C</span>
            </span>
            {RIGHT.map((l) => (
              <span key={l} className={styles.right}>
                {l}
              </span>
            ))}
            <span className={`${styles.right} ${styles.dot}`}>.</span>
          </div>
        </div>
      </div>
    </>
  );
}
