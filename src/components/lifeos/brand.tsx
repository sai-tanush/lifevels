import * as React from "react";
import { cn } from "@/lib/utils";

export const BRAND_NAME = "Planvel";

/** The "27" monogram tile used across the product. 24px / 6px radius by default. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-6 w-6 shrink-0 select-none items-center justify-center rounded-[6px] bg-text font-mono text-[10px] font-bold leading-none tracking-[-0.04em] text-bg",
        className,
      )}
    >
      27
    </span>
  );
}
