import { cn } from "@/lib/utils";

const BAR_HEIGHTS = [42, 68, 54, 82, 60, 74, 48];

/** Chart-shaped loading skeleton used while lazy chart panels load. */
export function ChartSkeleton({
  className,
  label = "Loading chart",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-label={label}
      aria-busy="true"
      className={cn("relative w-full min-w-0 overflow-hidden", className ?? "h-[220px]")}
    >
      <div className="absolute inset-0 flex flex-col justify-between py-2" aria-hidden="true">
        {[0, 1, 2, 3].map((line) => (
          <div key={line} className="h-px w-full bg-border" />
        ))}
      </div>
      <div
        className="absolute inset-x-2 bottom-2 top-4 flex items-end justify-between gap-2 px-1 md:gap-3"
        aria-hidden="true"
      >
        {BAR_HEIGHTS.map((height, index) => (
          <div
            key={index}
            className="skeleton-pulse flex-1 rounded-t-[2px] bg-bg-muted"
            style={{ height: `${height}%` }}
          />
        ))}
      </div>
    </div>
  );
}
