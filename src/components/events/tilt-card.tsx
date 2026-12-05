"use client";

import { useRef, type ReactNode } from "react";

const MAX_DEG = 6;

/**
 * 3D tilt (9B.6, approved motion): on a desktop with a mouse the card leans up to 6° toward
 * the pointer, with a soft light spot that follows it. Nothing happens on touch screens or
 * with reduce motion. Styles are written straight to the element, so moving the mouse never
 * re-renders React.
 */
export function TiltCard({ className, children }: { className?: string; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);

  const allowed = () =>
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  return (
    <div className="[perspective:1100px]">
      <div
        ref={card}
        className={`relative transition-transform duration-150 ease-out will-change-transform ${className ?? ""}`}
        onPointerMove={(e) => {
          const el = card.current;
          if (!el || e.pointerType !== "mouse" || !allowed()) return;
          const r = el.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width;
          const y = (e.clientY - r.top) / r.height;
          el.style.transform = `rotateX(${((0.5 - y) * MAX_DEG).toFixed(2)}deg) rotateY(${((x - 0.5) * MAX_DEG).toFixed(2)}deg)`;
          el.style.setProperty("--spot-x", `${Math.round(x * 100)}%`);
          el.style.setProperty("--spot-y", `${Math.round(y * 100)}%`);
          el.dataset.tilting = "true";
        }}
        onPointerLeave={() => {
          const el = card.current;
          if (!el) return;
          el.style.transform = "";
          delete el.dataset.tilting;
        }}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-300 [background:radial-gradient(circle_at_var(--spot-x,30%)_var(--spot-y,20%),rgb(255_255_255/0.14),transparent_45%)] [[data-tilting]>&]:opacity-100"
        />
        {children}
      </div>
    </div>
  );
}
