import * as React from "react";
import { cn } from "@/lib/utils";

const WORDMARK_FONT =
  "var(--font-bricolage, var(--font-bricolage-grotesque, var(--font-display, var(--font-sans))))";

/** The Lifevels mark: three ascending squares on a 24px grid. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={cn("h-6 w-6 shrink-0 select-none", className)}
    >
      <rect x="3" y="15" width="6" height="6" />
      <rect x="9" y="9" width="6" height="6" />
      <rect x="15" y="3" width="6" height="6" />
    </svg>
  );
}

/** The mark with the lowercase wordmark, set in the display face. */
export function Wordmark({
  className,
  markClassName,
}: {
  className?: string;
  markClassName?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex select-none items-center gap-2 text-[16px] font-bold lowercase leading-none tracking-[-0.03em]",
        className,
      )}
      style={{ fontFamily: WORDMARK_FONT }}
    >
      <BrandMark className={markClassName} />
      <span>lifevels</span>
    </span>
  );
}
