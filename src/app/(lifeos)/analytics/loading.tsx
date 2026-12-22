import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";

export default function AnalyticsLoading() {
  return (
    <Page wide>
      <div className="mb-8 md:mb-10">
        <Skeleton className="mb-3 h-5 w-5" />
        <Skeleton className="h-8 w-36 max-w-full" />
        <Skeleton className="mt-2 h-4 w-full max-w-[560px]" />
      </div>
      <div className="mb-8 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Skeleton className="h-10 w-[300px] max-w-full rounded-lg" />
          <Skeleton className="h-4 w-44" />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-2 border-b border-border pb-2">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <Skeleton key={item} className="h-4 w-16 shrink-0" />
          ))}
        </div>
      </div>
      <div className="mb-8 space-y-3">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3.5 w-44" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Skeleton className="h-1.5 w-full rounded-[2px]" />
          <Skeleton className="h-1.5 w-full rounded-[2px]" />
        </div>
        <Skeleton className="h-4 w-full max-w-[520px]" />
      </div>
      <div className="mb-10 grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 xl:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-8 w-full" />
          </div>
        ))}
      </div>
      <div className="space-y-8">
        {[0, 1].map((row) => (
          <div key={row} className="space-y-3 border-t border-border pt-8 first:border-t-0 first:pt-0">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3.5 w-72 max-w-full" />
            <Skeleton className="h-[220px] w-full" />
          </div>
        ))}
      </div>
    </Page>
  );
}
