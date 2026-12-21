import { Page } from "@/components/lifeos/page";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function FinanceAlertsLoading() {
  return (
    <Page>
      <HeaderSkeleton titleClass="w-56" actions="two" />
      <div className="mb-8 flex gap-4 border-b border-border pb-2">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-4 w-16" />
        ))}
      </div>
      <SectionSkeleton titleClass="w-28">
        <div className="divide-y divide-border border-y border-border">
          {[0, 1, 2].map((row) => (
            <div key={row} className="space-y-3 py-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-20 rounded-[4px]" />
                  <Skeleton className="h-4 w-64 max-w-full" />
                  <Skeleton className="h-3 w-48 max-w-full" />
                </div>
                <Skeleton className="h-5 w-20 shrink-0" />
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Skeleton className="h-11 w-full rounded-md md:h-9" />
                <Skeleton className="h-11 w-full rounded-md md:h-9" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-11 w-20 rounded-md md:h-9" />
                <Skeleton className="h-11 w-20 rounded-md md:h-9" />
                <Skeleton className="h-11 w-20 rounded-md md:h-9" />
              </div>
            </div>
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
