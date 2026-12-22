import { Page } from "@/components/lifeos/page";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function FinanceSpendingLoading() {
  return (
    <Page className="@container">
      <HeaderSkeleton titleClass="w-40" />
      <div className="mb-8 flex gap-4 border-b border-border pb-2">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-4 w-16" />
        ))}
      </div>
      <div className="mb-8 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <Skeleton className="h-11 w-52 rounded-md lg:h-9" />
          <Skeleton className="h-8 w-14" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-11 w-11 shrink-0 rounded-md lg:h-8 lg:w-8" />
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-11 w-11 shrink-0 rounded-md lg:h-8 lg:w-8" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-11 w-24 rounded-md lg:h-9" />
          ))}
        </div>
      </div>
      <div className="mb-8 grid grid-cols-1 gap-x-6 gap-y-6 @min-[480px]:grid-cols-2">
        {[0, 1].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-28" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
      <SectionSkeleton titleClass="w-28">
        <Skeleton className="h-[172px] w-full" />
      </SectionSkeleton>
      <SectionSkeleton titleClass="w-24">
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-10 w-full" />
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
