import { Page } from "@/components/lifeos/page";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function InvestmentsLoading() {
  return (
    <Page>
      <HeaderSkeleton actions titleClass="w-44" />
      <div className="mb-8 flex gap-4 border-b border-border pb-2">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-4 w-16" />
        ))}
      </div>
      <div className="mb-10 grid grid-cols-2 gap-x-6 gap-y-7 @min-[640px]:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>
      <SectionSkeleton titleClass="w-24" description>
        <Skeleton className="mb-4 h-2 w-full rounded-[4px]" />
        <div className="grid gap-x-8 gap-y-2 @min-[520px]:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-4 w-full max-w-[240px]" />
          ))}
        </div>
      </SectionSkeleton>
      <SectionSkeleton titleClass="w-20" description>
        <div className="space-y-4">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex items-start justify-between gap-4 border-t border-border pt-4">
              <div className="space-y-2">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="space-y-2 text-right">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-3 w-24" />
              </div>
            </div>
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
