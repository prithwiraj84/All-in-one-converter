"use client";

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

const FROM = {
  up: {},
  down: { "--reveal-y": "-24px" },
  left: { "--reveal-x": "24px", "--reveal-y": "0" },
  right: { "--reveal-x": "-24px", "--reveal-y": "0" },
  scale: { "--reveal-y": "0", "--reveal-scale": "0.95" },
} as const;

/** Hides the element while it's below the screen, and shows it once it scrolls in. */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (el.getBoundingClientRect().top < window.innerHeight) return; // already on screen
    el.dataset.wait = "";
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        delete el.dataset.wait;
        seen.disconnect();
      },
      { rootMargin: "0px 0px -40px" },
    );
    seen.observe(el);
    return () => {
      seen.disconnect();
      delete el.dataset.wait;
    };
  }, []);
  return ref;
}

/** Fades content in as it scrolls into view. See globals.css for the styles. */
export function Reveal({
  children,
  direction = "up",
  delay = 0,
  className,
}: {
  children: ReactNode;
  direction?: keyof typeof FROM;
  delay?: number;
  className?: string;
}) {
  const style = { ...FROM[direction], ...(delay ? { "--reveal-delay": `${delay}s` } : {}) } as CSSProperties;
  return (
    <div ref={useReveal()} data-reveal="" className={className} style={style}>
      {children}
    </div>
  );
}

/** Same, with its children appearing one after another. */
export function RevealGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div ref={useReveal()} data-reveal-group="" className={className}>
      {children}
    </div>
  );
}
