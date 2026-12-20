import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function ReviewsLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton titleClass="w-28" />

      <SectionSkeleton titleClass="w-28">
        <div className="divide-y divide-border/70">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 space-y-1.5">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-56 max-w-full" />
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-9 w-24 rounded-md md:h-8" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-6 border-t border-border pt-5">
          <Skeleton className="mb-3 h-3 w-32" />
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-10" />
              <Skeleton className="h-11 w-[150px] rounded-md md:h-9" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-11 w-[170px] rounded-md md:h-9" />
            </div>
            <Skeleton className="h-11 w-24 rounded-md md:h-9" />
          </div>
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-16">
        <div className="divide-y divide-border/70">
          {[0, 1].map((row) => (
            <div key={row} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-44 max-w-full" />
                <Skeleton className="h-3 w-full max-w-[400px]" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-9 w-24 shrink-0 rounded-md md:h-8" />
            </div>
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
