import { Page } from "@/components/lifeos/page";
import {
  HeaderSkeleton,
  SectionSkeleton,
} from "@/components/lifeos/loading-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function FinanceAccountsLoading() {
  return (
    <Page>
      <HeaderSkeleton titleClass="w-32" />
      <div className="mb-8 flex gap-4 border-b border-border pb-2">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-4 w-16" />
        ))}
      </div>
      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-28" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
      <SectionSkeleton titleClass="w-24" description={false} action>
        <div className="space-y-4">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center gap-3 border-b border-border py-3">
              <Skeleton className="h-2.5 w-2.5 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
