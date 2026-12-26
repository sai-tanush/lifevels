"use client";

import * as React from "react";
import { useMotionValueEvent, useScroll } from "framer-motion";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? React.useLayoutEffect : React.useEffect;

export function ProgressSpine() {
  const wrapperRef = React.useRef<HTMLDivElement>(null);
  const fillRef = React.useRef<HTMLSpanElement>(null);
  const { scrollY } = useScroll();

  const update = React.useCallback(() => {
    const node = wrapperRef.current;
    const fill = fillRef.current;
    if (!node || typeof window === "undefined") return;
    const main = document.querySelector("main");
    if (!main) return;
    const rect = main.getBoundingClientRect();
    const viewport = window.innerHeight;
    const topClip = Math.max(0, Math.min(viewport, rect.top));
    const bottomClip = Math.max(0, Math.min(viewport, viewport - rect.bottom));
    node.style.clipPath = `inset(${topClip.toFixed(1)}px 0px ${bottomClip.toFixed(1)}px 0px)`;

    const mainBottom = rect.bottom + window.scrollY;
    const scrollable = Math.max(1, mainBottom - viewport);
    const progress = Math.max(0, Math.min(1, window.scrollY / scrollable));
    if (fill) fill.style.transform = `scaleY(${progress.toFixed(4)})`;
  }, []);

  useMotionValueEvent(scrollY, "change", update);

  useIsomorphicLayoutEffect(() => {
    update();
    const main = document.querySelector("main");
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    if (main) observer.observe(main);
    window.addEventListener("resize", update);
    window.addEventListener("load", update);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("load", update);
    };
  }, [update]);

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      data-testid="progress-spine"
      className="progress-spine pointer-events-none fixed inset-y-0 left-[12px] z-20 w-[2px] bg-border"
      style={{ clipPath: "inset(0px 0px 0px 0px)" }}
    >
      <span
        ref={fillRef}
        className="progress-spine-fill block h-full w-full origin-top bg-accent"
        style={{ transform: "scaleY(0)" }}
      />
    </div>
  );
}
