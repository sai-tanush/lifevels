import { Page } from "@/components/lifeos/page";
import {
  HeaderSkeleton,
  SectionSkeleton,
} from "@/components/lifeos/loading-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function FinanceAccountDetailLoading() {
  return (
    <Page>
      <Skeleton className="mb-4 h-4 w-20" />
      <HeaderSkeleton titleClass="w-44" actions="two" />
      <div className="mb-8 flex gap-4 border-b border-border pb-2">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-4 w-16" />
        ))}
      </div>
      <div className="mb-8 space-y-2">
        <Skeleton className="h-3 w-14" />
        <Skeleton className="h-8 w-48" />
        <div className="mt-5 flex gap-8">
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-12" />
            <Skeleton className="h-5 w-24" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-5 w-24" />
          </div>
        </div>
      </div>
      <SectionSkeleton titleClass="w-32" action>
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center gap-3 border-b border-border py-3">
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-36 max-w-full" />
                <Skeleton className="h-3 w-24 max-w-full" />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
        </div>
      </SectionSkeleton>
      <SectionSkeleton titleClass="w-20" action>
        <div className="space-y-3">
          {[0, 1, 2].map((item) => (
            <div key={item} className="flex items-center gap-3 border-b border-border py-2.5">
              <Skeleton className="h-8 w-8 rounded-md" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
