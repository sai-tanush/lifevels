import * as React from "react";
import { formatINR } from "@/lib/money";

const COMPACT_THRESHOLD_PAISE = 1_00_000 * 100; // ₹1L

/**
 * Renders a full Indian-grouped rupee value on larger screens and a compact
 * value (₹21.6L / ₹1.2Cr) below ₹1L when the amount is over ₹1L on mobile.
 * The full value is always exposed via aria-label and title.
 */
export function ResponsiveMoney({
  paise,
  signed = false,
  className,
}: {
  paise: number;
  signed?: boolean;
  className?: string;
}) {
  const full = formatINR(paise, { signed });
  if (Math.abs(paise) <= COMPACT_THRESHOLD_PAISE) {
    return <span className={className}>{full}</span>;
  }
  const compact = formatINR(paise, { compact: true, signed });
  return (
    <>
      <span className={className === undefined ? "md:hidden" : `md:hidden ${className}`} title={full} aria-label={full}>
        {compact}
      </span>
      <span className={className === undefined ? "hidden md:inline" : `hidden md:inline ${className}`} aria-label={full}>
        {full}
      </span>
    </>
  );
}
