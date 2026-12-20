import * as React from "react";
import type { Rank } from "@/lib/xp";
import { RANK_COLORS, RANK_TITLES } from "@/server/gamification/curve";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "h-6 min-w-6 px-1.5 text-[11px]",
  md: "h-8 min-w-8 px-2 text-[13px]",
  lg: "h-14 min-w-14 px-3 text-[26px]",
} as const;

export function RankBadge({
  rank,
  size = "md",
  showTitle = false,
  className,
}: {
  rank: Rank;
  size?: keyof typeof SIZES;
  showTitle?: boolean;
  className?: string;
}) {
  const color = RANK_COLORS[rank];
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        className={cn(
          "hunter-mono inline-flex items-center justify-center border font-bold leading-none tracking-normal",
          SIZES[size],
        )}
        style={{
          color,
          borderColor: `${color}AA`,
          backgroundColor: `${color}1A`,
          boxShadow: `0 0 10px ${color}44, inset 0 0 8px ${color}18`,
        }}
        aria-label={`Rank ${rank}`}
      >
        {rank}
      </span>
      {showTitle ? (
        <span className="min-w-0">
          <span className="hunter-mono block text-[10px] uppercase tracking-[0.14em] text-[#8FA9CC]">
            Rank {rank}
          </span>
          <span className="hunter-display block text-[15px] font-semibold text-[#DCEBFF]">
            {RANK_TITLES[rank]}
          </span>
        </span>
      ) : null}
    </span>
  );
}
