import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { safeNextPath } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/server";

import { FloatingChips } from "./floating-chips";
import { IntroReveal } from "./intro-reveal";
import styles from "./login.module.css";
import { LoginButton } from "./login-button";
import { StreetScene } from "./street-scene";

export const metadata: Metadata = { title: "Log in · SYNCORA" };
export const viewport: Viewport = { themeColor: "#131317" };

const ERROR_MESSAGES = {
  signups_closed: "New signups are closed right now. Existing accounts can still log in.",
  auth_failed: "Sign-in didn't complete. Please try again.",
} as const;

const WORDMARK_ID = "login-wordmark";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const next = safeNextPath(first(params.next));
  const errorKey = first(params.error);
  const errorMessage =
    errorKey && errorKey in ERROR_MESSAGES
      ? ERROR_MESSAGES[errorKey as keyof typeof ERROR_MESSAGES]
      : null;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect(next);

  // The intro plays on every fresh visit, but not when we come back with an
  // error: the message must be readable straight away.
  const intro = !errorMessage;

  return (
    <main className={styles.page}>
      <div className={`${styles.glow} ${styles.glowLime}`} aria-hidden="true" />
      <div className={`${styles.glow} ${styles.glowPink}`} aria-hidden="true" />
      <div className={styles.grain} aria-hidden="true" />

      <StreetScene />
      <FloatingChips className={intro ? styles.introChips : ""} />

      <div className={`${styles.cardWrap} ${intro ? styles.introCard : ""}`}>
        <div className={`${styles.card} ${styles.glass}`}>
          <h1 id={WORDMARK_ID} className={`${styles.wordmark} ${intro ? styles.introMark : ""}`}>
            SYNCORA<span className={styles.dot}>.</span>
          </h1>
          <p className={styles.tagline}>
            Shared deadlines for your crew.
            <br />
            Sign in to see what&apos;s due.
          </p>
          {next.startsWith("/join/") && !errorMessage && (
            <p className={`${styles.note} ${styles.noteInfo}`}>
              Log in to join the group you were invited to.
            </p>
          )}
          {errorMessage && (
            <p role="alert" className={`${styles.note} ${styles.noteWarn}`}>
              {errorMessage}
            </p>
          )}
          <LoginButton next={next} />
          <p className={styles.legal}>
            By continuing you agree to the <Link href="/terms">Terms of Service</Link> and{" "}
            <Link href="/privacy">Privacy Policy</Link>.
          </p>
        </div>
      </div>

      {intro && <IntroReveal targetId={WORDMARK_ID} />}
    </main>
  );
}
