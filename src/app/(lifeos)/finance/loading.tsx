import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";

export default function FinanceLoading() {
  return (
    <Page>
      <div className="mb-8 md:mb-10">
        <Skeleton className="mb-4 h-5 w-5" />
        <Skeleton className="h-8 w-40 max-w-full" />
        <Skeleton className="mt-2 h-4 w-72 max-w-full" />
      </div>
      <div className="mb-8 flex gap-4 border-b border-border pb-2">
        {[0, 1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-4 w-16" />
        ))}
      </div>
      <div className="mb-10 grid grid-cols-2 gap-x-6 gap-y-7 md:grid-cols-4">
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="space-y-2">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-7 w-24" />
            <Skeleton className="h-3 w-28" />
          </div>
        ))}
      </div>
      <div className="space-y-8">
        <div className="space-y-3 border-t border-border pt-8 first:border-t-0 first:pt-0">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
          <Skeleton className="h-[220px] w-full" />
        </div>
        <div className="space-y-3 border-t border-border pt-8">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
          {[0, 1, 2].map((row) => (
            <div key={row} className="space-y-1.5">
              <Skeleton className="h-3.5 w-full max-w-[420px]" />
              <Skeleton className="h-1.5 w-full rounded-[2px]" />
            </div>
          ))}
        </div>
      </div>
    </Page>
  );
}
