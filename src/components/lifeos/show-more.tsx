"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ShowMore({
  shown,
  total,
  step = 20,
  onShowMore,
  className,
}: {
  shown: number;
  total: number;
  step?: number;
  onShowMore: () => void;
  className?: string;
}) {
  if (shown >= total) return null;
  const remaining = total - shown;
  const nextCount = Math.min(step, remaining);
  return (
    <div className={className ?? "flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-3"}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-11 lg:h-8"
        onClick={onShowMore}
      >
        <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        Show more
      </Button>
      <span className="text-[12px] tabular-nums text-text-muted">
        Showing {shown} of {total} · {nextCount} more
      </span>
    </div>
  );
}
