import { headers } from "next/headers";

import styles from "./app-portal.module.css";

/**
 * Runs before the portal is painted: it plays every time the app starts (opening it,
 * reloading, coming back from Google sign-in), never with reduce motion. Moving between
 * pages inside the app does not replay it (the layout stays mounted). Fixed text, no user
 * data, so it is safe to inline.
 */
const PORTAL_GATE = `(function(){try{if(matchMedia("(prefers-reduced-motion: reduce)").matches){document.documentElement.dataset.portal="skip"}}catch(e){document.documentElement.dataset.portal="skip"}})();`;

const LEFT = ["S", "Y", "N"];
const RIGHT = ["O", "R", "A"];

/** The C letter portal shown when the app starts (look A, owner decision 2026-12-05). */
export async function AppPortal() {
  // The page CSP only runs inline scripts that carry this request's nonce (src/proxy.ts).
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <>
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: PORTAL_GATE }} />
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
