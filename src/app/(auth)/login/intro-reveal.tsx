"use client";

import { useEffect, useRef } from "react";

import { computeGlide } from "@/lib/intro/glide";

import styles from "./login.module.css";

const LETTERS = ["S", "Y", "N", "C", "O", "R", "A"];
// When the flashlight beam reaches each letter (seconds after the start).
const CHARGE_DELAYS = [0, 0.38, 0.83, 1.27, 1.68, 2.09, 2.42];
// The glide starts at 76.7% of the 7.2 s intro; measure once more just before it.
const GLIDE_START_MS = 5400;

/**
 * The once-per-page-load intro: a flashlight sweeps a dark wall and the letters
 * of SYNCORA charge up like glow paint; then the word glides into the login
 * card's title (`targetId`). The animation itself is CSS (login.module.css);
 * this component only measures where the title is so the word lands on it.
 * Without JavaScript the word still glides to a sensible default spot.
 */
export function IntroReveal({ targetId }: { targetId: string }) {
  const wordRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const word = wordRef.current;
    if (!word) return;

    // The CSS animation starts at first paint, before this runs, so time
    // everything from the animation's own clock.
    const elapsed = () => {
      const t = word.getAnimations?.()[0]?.currentTime;
      return typeof t === "number" ? t : 0;
    };

    const measure = () => {
      // Once the glide has begun the word is transformed and can't be measured;
      // the value measured just before it stays in use.
      if (elapsed() >= GLIDE_START_MS + 100) return;
      const target = document.getElementById(targetId);
      if (!target) return;
      const glide = computeGlide(
        word.getBoundingClientRect(),
        target.getBoundingClientRect(),
        parseFloat(getComputedStyle(word).fontSize),
        parseFloat(getComputedStyle(target).fontSize),
      );
      if (!glide) return;
      word.style.setProperty("--glide-dx", `${glide.dx}px`);
      word.style.setProperty("--glide-dy", `${glide.dy}px`);
      word.style.setProperty("--glide-s", `${glide.scale}`);
    };

    measure();
    void document.fonts?.ready.then(measure);
    const timer = window.setTimeout(measure, Math.max(0, GLIDE_START_MS - elapsed()));
    window.addEventListener("resize", measure);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", measure);
    };
  }, [targetId]);

  return (
    <>
      <div className={styles.curtain} aria-hidden="true">
        <div className={styles.lit} />
        <div className={styles.flash} />
      </div>
      <div className={styles.introWord} aria-hidden="true">
        <span ref={wordRef} className={styles.glide}>
          {LETTERS.map((letter, i) => (
            <span
              key={letter}
              className={styles.charge}
              style={{ animationDelay: `${CHARGE_DELAYS[i]}s` }}
            >
              {letter}
            </span>
          ))}
          <span className={styles.introDot}>.</span>
        </span>
      </div>
    </>
  );
}
