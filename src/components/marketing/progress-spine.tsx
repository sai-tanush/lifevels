"use client";

import * as React from "react";
import { motion, useScroll, useTransform } from "framer-motion";

export function ProgressSpine() {
  const { scrollYProgress } = useScroll();
  const scaleY = useTransform(scrollYProgress, [0, 1], [0, 1]);

  return (
    <div
      aria-hidden="true"
      data-testid="progress-spine"
      className="progress-spine pointer-events-none fixed inset-y-0 left-[max(1rem,2vw)] z-20 w-[2px] bg-border"
    >
      <motion.span
        className="progress-spine-fill block h-full w-full origin-top bg-accent"
        style={{ scaleY }}
      />
    </div>
  );
}
