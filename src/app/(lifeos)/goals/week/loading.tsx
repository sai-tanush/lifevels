import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function WeeklyPlanningLoading() {
  return (
    <Page>
      <Skeleton className="mb-4 h-4 w-20" />
      <HeaderSkeleton titleClass="w-48" actions="two" />

      <SectionSkeleton titleClass="w-20">
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {[0, 1, 2].map((tile) => (
            <div key={tile} className="rounded-md bg-bg-subtle px-3 py-2.5">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="mt-2 h-5 w-12" />
              <Skeleton className="mt-1.5 h-3 w-24 max-w-full" />
            </div>
          ))}
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-32">
        <div className="space-y-5">
          <Skeleton className="h-9 w-32 rounded-md md:h-8" />
          <div className="space-y-4">
            {[0, 1, 2].map((row) => (
              <div key={row} className="space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-48 max-w-full" />
                    <Skeleton className="h-3 w-32" />
                  </div>
                  <Skeleton className="h-3 w-14 shrink-0" />
                </div>
                <Skeleton className="h-1 w-full rounded-[2px]" />
              </div>
            ))}
          </div>
        </div>
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-36">
        <div className="space-y-5">
          <Skeleton className="h-11 w-full rounded-md md:h-9" />
          <div className="divide-y divide-border/70">
            {[0, 1, 2].map((row) => (
              <div key={row} className="flex items-start gap-3 py-3">
                <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-full max-w-[380px]" />
                  <Skeleton className="h-3 w-28" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </SectionSkeleton>
    </Page>
  );
}
