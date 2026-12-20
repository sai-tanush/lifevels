import * as React from "react";
import type { Rank } from "@/lib/xp";
import { RANK_COLORS, RANK_TITLES } from "@/server/gamification/curve";
import { cn } from "@/lib/utils";

const SIZE_CLASS = {
  sm: "rank-chip-sm",
  md: "rank-chip-md",
  lg: "rank-chip-lg",
} as const;

export function RankBadge({
  rank,
  size = "md",
  showTitle = false,
  className,
}: {
  rank: Rank;
  size?: keyof typeof SIZE_CLASS;
  showTitle?: boolean;
  className?: string;
}) {
  const color = RANK_COLORS[rank];
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2.5", className)}>
      <span
        role="img"
        className={cn("rank-chip", SIZE_CLASS[size])}
        style={{ ["--rank-color" as string]: color }}
        aria-label={`Rank ${rank}`}
      >
        <span className="rank-chip-frame">
          <span className="rank-chip-inner hunter-mono">{rank}</span>
        </span>
      </span>
      {showTitle ? (
        <span className="min-w-0 text-left">
          <span className="hunter-mono block text-[9.5px] tracking-[0.16em] text-[#8FA9CC] uppercase">
            Rank {rank}
          </span>
          <span className="hunter-display block truncate text-[15px] font-semibold text-[#DCEBFF]">
            {RANK_TITLES[rank]}
          </span>
        </span>
      ) : null}
    </span>
  );
}
