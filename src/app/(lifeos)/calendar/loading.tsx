import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton } from "@/components/lifeos/loading-skeleton";

export default function CalendarLoading() {
  return (
    <Page>
      <HeaderSkeleton titleClass="w-36" actions />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-72 max-w-full" />
        <div className="flex items-center gap-1">
          <Skeleton className="h-3 w-8" />
          {[0, 1, 2, 3, 4].map((level) => (
            <Skeleton key={level} className="h-2 w-2 rounded-[2px]" />
          ))}
          <Skeleton className="h-3 w-8" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 12 }, (_, index) => (
          <div key={index} className="min-w-0">
            <div className="mb-2.5 flex items-baseline justify-between gap-2 md:max-w-[248px]">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-3 w-12" />
            </div>
            <Skeleton className="h-[188px] w-full rounded-md md:max-w-[248px]" />
          </div>
        ))}
      </div>
    </Page>
  );
}
