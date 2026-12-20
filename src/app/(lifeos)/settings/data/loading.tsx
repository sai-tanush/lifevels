import { Page } from "@/components/lifeos/page";
import { Skeleton } from "@/components/ui/skeleton";
import { HeaderSkeleton, SectionSkeleton } from "@/components/lifeos/loading-skeleton";

export default function DataSettingsLoading() {
  return (
    <Page width="reading">
      <HeaderSkeleton titleClass="w-44" actions />

      <SectionSkeleton titleClass="w-16">
        <div className="flex flex-wrap items-center gap-2">
          <Skeleton className="h-9 w-36 rounded-md md:h-8" />
          <Skeleton className="h-9 w-40 rounded-md md:h-8" />
        </div>
        <Skeleton className="mt-3 h-3 w-full max-w-[600px]" />
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-36" action>
        <div className="divide-y divide-border border-y border-border">
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3">
              <div className="min-w-0 space-y-1.5">
                <Skeleton className="h-3.5 w-56 max-w-full" />
                <Skeleton className="h-3 w-32" />
              </div>
              <Skeleton className="h-9 w-28 rounded-md md:h-8" />
            </div>
          ))}
        </div>
        <Skeleton className="mt-3 h-3 w-full max-w-[600px]" />
      </SectionSkeleton>

      <SectionSkeleton titleClass="w-28">
        <div className="divide-y divide-border border-y border-border">
          {[0, 1, 2].map((row) => (
            <div key={row} className="space-y-1.5 py-3">
              <div className="flex items-baseline justify-between gap-4">
                <Skeleton className="h-3.5 w-40" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-3 w-2/3 max-w-[420px]" />
            </div>
          ))}
        </div>
      </SectionSkeleton>
    </Page>
  );
}
