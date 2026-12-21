import { Page } from "@/components/lifeos/page";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function InvestmentDetailLoading() {
  return (
    <Page>
      <HeaderSkeleton titleClass="w-56" />
      <div className="mb-8 flex gap-4 border-b border-border pb-2">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-4 w-16" />
        ))}
      </div>
      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[560px]:grid-cols-3">
        {[0, 1, 2].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-28 max-w-full" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="mb-8 flex flex-wrap gap-2">
        {[0, 1, 2, 3].map((item) => (
          <Skeleton key={item} className="h-9 w-24 rounded-md" />
        ))}
      </div>
      <SectionSkeleton titleClass="w-28" description>
        <Skeleton className="h-[220px] w-full" />
      </SectionSkeleton>
      <SectionSkeleton titleClass="w-28" description>
        <div className="space-y-3">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex justify-between gap-4 border-t border-border pt-3">
              <div className="space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
