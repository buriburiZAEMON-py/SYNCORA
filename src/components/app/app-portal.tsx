import styles from "./app-portal.module.css";

/**
 * Runs before the portal is painted: plays it once per app start (a new tab or a reopened
 * app), not on every reload in the same tab, and never with reduce motion. Fixed text, no
 * user data, so it is safe to inline.
 */
const PORTAL_GATE = `(function(){try{var d=document.documentElement;if(sessionStorage.getItem("syncora-portal")||matchMedia("(prefers-reduced-motion: reduce)").matches){d.dataset.portal="skip"}else{sessionStorage.setItem("syncora-portal","1")}}catch(e){document.documentElement.dataset.portal="skip"}})();`;

const LEFT = ["S", "Y", "N"];
const RIGHT = ["O", "R", "A"];

/** The C letter portal shown when the app starts (look A, owner decision 2026-12-05). */
export function AppPortal() {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: PORTAL_GATE }} />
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
