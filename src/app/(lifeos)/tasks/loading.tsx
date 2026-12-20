import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function TasksLoading() {
  return (
    <Page>
      <HeaderSkeleton titleClass="w-24" />

      <div className="mb-5 flex items-center gap-1 overflow-hidden">
        {[0, 1, 2, 3].map((tab) => (
          <Skeleton key={tab} className="h-8 w-20 shrink-0 rounded-md" />
        ))}
      </div>

      <div className="mb-6">
        <Skeleton className="h-9 w-28 rounded-md md:h-8" />
      </div>

      <SectionSkeleton titleClass="w-28" action>
        <div className="space-y-4">
          <Skeleton className="h-11 w-full rounded-md md:h-9" />
          <div className="divide-y divide-border/70">
            {[0, 1, 2, 3].map((row) => (
              <div key={row} className="flex items-start gap-3 py-3">
                <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-full max-w-[400px]" />
                  <Skeleton className="h-3 w-36 max-w-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </SectionSkeleton>
    </Page>
  );
}
