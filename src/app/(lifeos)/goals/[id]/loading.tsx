import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function GoalDetailLoading() {
  return (
    <Page>
      <Skeleton className="mb-4 h-4 w-20" />
      <HeaderSkeleton titleClass="w-64" actions />

      <div className="mb-6 space-y-2 md:mb-8">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1">
            <Skeleton className="h-4 w-24 shrink-0" />
            <Skeleton className="h-4 w-40 max-w-full" />
          </div>
        ))}
        <div className="flex items-start gap-x-3">
          <Skeleton className="h-4 w-24 shrink-0" />
          <div className="w-full max-w-[340px] space-y-2">
            <Skeleton className="h-1.5 w-full rounded-[2px]" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      </div>

      <div className="mb-8">
        <Skeleton className="h-9 w-24 rounded-md md:h-8" />
      </div>

      <SectionSkeleton>
        <div className="space-y-3">
          <Skeleton className="h-4 w-56 max-w-full" />
          <Skeleton className="mt-2 h-1 w-full rounded-[2px]" />
        </div>
      </SectionSkeleton>

      <SectionSkeleton>
        <div className="space-y-4">
          <Skeleton className="h-11 w-full rounded-md md:h-9" />
          <div className="divide-y divide-border/70">
            {[0, 1].map((row) => (
              <div key={row} className="flex items-start gap-3 py-3">
                <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-full max-w-[360px]" />
                  <Skeleton className="h-3 w-28" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </SectionSkeleton>

      <SectionSkeleton>
        <Skeleton className="h-20 w-full rounded-md" />
      </SectionSkeleton>
    </Page>
  );
}
