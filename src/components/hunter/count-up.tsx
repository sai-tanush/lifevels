"use client";

import * as React from "react";
import { useReducedMotion } from "framer-motion";

const EASE_OUT_CUBIC = (t: number) => 1 - Math.pow(1 - t, 3);
const IN_FORMAT = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 });
const defaultFormat = (value: number) => IN_FORMAT.format(Math.round(value));

/**
 * Renders a number that eases from its previous value to the next one whenever
 * `value` changes. Initial render shows the value immediately (no mount animation).
 */
export function CountUp({
  value,
  format = defaultFormat,
  duration = 260,
  prefix = "",
  suffix = "",
  className,
}: {
  value: number;
  format?: (value: number) => string;
  duration?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [display, setDisplay] = React.useState(value);
  const displayRef = React.useRef(value);
  const integerModeRef = React.useRef(Number.isInteger(value));

  React.useEffect(() => {
    const from = displayRef.current;
    if (from === value) return;
    integerModeRef.current = Number.isInteger(from) && Number.isInteger(value);
    if (reduceMotion) {
      displayRef.current = value;
      setDisplay(value);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / Math.max(1, duration));
      const next = from + (value - from) * EASE_OUT_CUBIC(t);
      displayRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        displayRef.current = value;
        setDisplay(value);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [duration, reduceMotion, value]);

  const shown = integerModeRef.current ? Math.round(display) : display;
  return (
    <span className={className}>
      {prefix}
      {format(shown)}
      {suffix}
    </span>
  );
}
