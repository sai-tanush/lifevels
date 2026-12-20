import { Skeleton } from "@/components/ui/skeleton";
import { ChartSkeleton } from "@/components/charts/chart-skeleton";

/** Loading skeleton for a tab panel: stat tiles followed by chart frames. */
export function AnalyticsTabSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading analytics tab">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
        {[0, 1].map((item) => (
          <div key={item} className="min-w-0 space-y-3">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
            <ChartSkeleton className="h-[220px]" />
          </div>
        ))}
      </div>
      <div className="min-w-0 space-y-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-3.5 w-64 max-w-full" />
        <ChartSkeleton className="h-[220px]" />
      </div>
    </div>
  );
}
